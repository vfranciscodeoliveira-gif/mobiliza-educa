// V16: lógica independente de Firebase; relógio e transações são do servidor.
import { createHmac, randomUUID } from 'node:crypto';

export const TOLERANCIA = 15 * 60_000;
export const AMOSTRAS = Object.freeze(['TST0001','TST0A02','TST0B03','TST0C04']);
const QUADRAS = /^[A-Z]$/;
export function placaNormalizada(raw) {
  if (typeof raw !== 'string' || raw.length > 16) return null;
  const p = raw.trim().toUpperCase().replace(/[- ]/g, '');
  return /^[A-Z]{3}[0-9]{4}$|^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(p) ? p : null;
}
export class Erro extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const erro = (code, message) => { throw new Erro(code,message); };
const ref = (r, now) => !r ? null : ({
  inicio:r.inicio, limite:r.inicio+TOLERANCIA, encerrado:r.encerrado,
  cartao:r.cartao, quadra:r.quadra, servidor:now,
  restante:r.encerrado!==null ? 0 : Math.max(0,r.inicio+TOLERANCIA-now),
  situacao:r.encerrado!==null ? 'encerrado' : now>=r.inicio+TOLERANCIA ? 'prazo-encerrado' : 'no-prazo',
});
const PUBLIC = new Set(['estado','registrar','recuperar','encerrar','declarar','consultar','gestao','suspender','ativar']);
export function criarServico({ store, segredo, clock=Date.now, simulacao=true, liberacaoOficial=false }) {
  if (typeof segredo !== 'string' || Buffer.byteLength(segredo)<32) throw Error('Segredo insuficiente');
  const hash=(tipo,valor)=>createHmac('sha256',segredo).update(tipo+'\0'+valor).digest('hex');
  const key=p=>'registros/'+hash('placa',p);
  const owner=u=>hash('usuario',u);
  const placa=d=>{
    const p=placaNormalizada(d.placa);
    if(!p || (simulacao&&!AMOSTRAS.includes(p))) erro('invalid-argument','Informe uma placa de demonstração válida.');
    return p;
  };
  return async function executar(acao,d,auth) {
    if(!PUBLIC.has(acao) || !d || typeof d!=='object' || Array.isArray(d)) erro('invalid-argument','Operação inválida.');
    if(!auth?.uid || typeof auth.uid!=='string' || auth.uid.length>128) erro('unauthenticated','Identificação necessária.');
    const now=clock(), uid=owner(auth.uid);
    if (!Number.isSafeInteger(now)||now<0) throw Error('Relógio inválido');
    return store.transaction(async tx=>{
      const cfg=await tx.get('config/operacao')||{ativa:false};
      const role=simulacao?auth.role:(auth.role==='gestor'||auth.role==='fiscal') ? (await tx.get('agentes/'+uid))?.ativo===true && (await tx.get('agentes/'+uid))?.perfil===auth.role ? auth.role : 'nenhum' : 'motorista';
      const habilitada=cfg.ativa && (simulacao || liberacaoOficial);
      if(acao==='estado') return {ativa:!!habilitada,simulacao,servidor:now,perfil:role};
      if(['gestao','ativar','suspender'].includes(acao)){
        if(role!=='gestor') erro('permission-denied','Área reservada à gestão.');
        if(acao==='gestao'){
          const m=await tx.get('indicadores/resumo')||{registros:0,encerrados:0,cartoes:0,consultas:0};
          return {ativa:!!habilitada,simulacao,servidor:now,...m};
        }
        if(acao==='ativar'&&!simulacao&&!liberacaoOficial) erro('failed-precondition','Operação oficial não homologada.');
        tx.set('config/operacao',{ativa:acao==='ativar',alteradoEm:now,por:uid});
        return {ativa:acao==='ativar',simulacao,servidor:now};
      }
      if(!habilitada) erro('failed-precondition','Registro temporariamente indisponível. Consulte o guia público.');
      if(acao==='consultar' ? role!=='fiscal' : role!=='motorista') erro('permission-denied','Perfil não autorizado.');
      const p=placa(d);
      // Limites por identidade; produção exige ainda controles antifraude e de posse.
      const limitKey='limites/'+uid;
      const prev=await tx.get(limitKey);
      const periodo=Math.floor(now/60_000), max=role==='fiscal'?30:12;
      const count=prev?.periodo===periodo?prev.contagem:0;
      if(count>=max) erro('resource-exhausted','Muitas solicitações. Aguarde um minuto.');
      const k=key(p),r=await tx.get(k);
      const metrics=await tx.get('indicadores/resumo')||{registros:0,encerrados:0,cartoes:0,consultas:0};
      const putLimit=()=>tx.set(limitKey,{periodo,contagem:count+1});
      if(acao==='consultar'){
        // A leitura e o registro de auditoria pertencem à mesma transação.
        tx.set('auditoria/'+randomUUID(),{agente:uid,placaRef:k.slice(10),quando:now,resultado:ref(r,now)?.situacao||'sem-registro',finalidade:'consulta-fiscal'});
        metrics.consultas++;tx.set('indicadores/resumo',metrics);putLimit();
        return {placa:p,registro:ref(r,now),servidor:now};
      }
      // Nunca revelar registro de outra identidade nem substituir o proprietário.
      // A marca por placa fica bloqueada mesmo após prazo ou encerramento.
      if(r && r.uid!==uid){putLimit();return {indisponivel:true,servidor:now};}
      if(acao==='registrar'){
        if(!r && !QUADRAS.test(d.quadra||'')) erro('invalid-argument','Selecione a quadra.');
        if(!r && d.confirmada!==true) erro('invalid-argument','Confira e confirme a placa antes de registrar.');
        if(r){putLimit();return {placa:p,registro:ref(r,now),existente:true};}
        const next={uid,quadra:d.quadra,inicio:now,encerrado:null,cartao:null};
        metrics.registros++;tx.set(k,next);tx.set('indicadores/resumo',metrics);putLimit();
        return {placa:p,registro:ref(next,now),existente:false};
      }
      if(!r){putLimit();return {indisponivel:true,servidor:now};}
      const next={...r};
      if(acao==='encerrar'&&next.encerrado===null){next.encerrado=now;metrics.encerrados++;}
      if(acao==='declarar'&&next.cartao===null&&next.encerrado===null&&now<next.inicio+TOLERANCIA){next.cartao=now;metrics.cartoes++;}
      if(acao!=='recuperar'){tx.set(k,next);tx.set('indicadores/resumo',metrics);}
      putLimit();
      return {placa:p,registro:ref(next,now)};
    });
  };
}
// Memory store: commits atômicos, exclusive lock, rollback; somente homologação.
export function memoria(inicial={}) {
  let data=new Map(Object.entries(structuredClone(inicial))),queue=Promise.resolve();
  return { transaction(fn){
    const task=queue.then(async()=>{
      const writes=new Map();
      const out=await fn({get:async path=>structuredClone(writes.has(path)?writes.get(path):data.get(path)),set:(path,value)=>writes.set(path,structuredClone(value))});
      for(const [k,v] of writes)data.set(k,v);
      return out;
    });
    queue=task.catch(()=>{});
    return task;
  }, snapshot:()=>Object.fromEntries(structuredClone(data)) };
}
