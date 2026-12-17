import test from 'node:test';
import assert from 'node:assert/strict';
import {criarServico,memoria,placaNormalizada,TOLERANCIA} from './core.mjs';
const motorista={uid:'m1',provider:'anonymous'},other={uid:'m2',provider:'anonymous'};
const fiscal={uid:'f1',provider:'password',role:'fiscal'},gestor={uid:'g1',provider:'password',role:'gestor'};
const placa='TST0A02',dados={placa,quadra:'A',confirmada:true};
function fix(){
 let now=1800000000000;
 const store=memoria({'config/operacao':{ativa:true},'agentes/f1':{ativo:true,perfil:'fiscal'},'agentes/g1':{ativo:true,perfil:'gestor'}});
 return {store,svc:criarServico({store,segredo:'a'.repeat(64),clock:()=>now}),now:()=>now,advance:n=>now+=n};
}
test('formatos e rejeição de placa não autorizada',async()=>{
 assert.equal(placaNormalizada('tst-0001'),'TST0001');assert.equal(placaNormalizada('TST0A02'),'TST0A02');
 assert.equal(placaNormalizada('ABC123X'),null);
 const {svc}=fix();await assert.rejects(svc('registrar',{...dados,placa:'ABC1234'},motorista),{code:'invalid-argument'});
 await assert.rejects(svc('registrar',{...dados,quadra:['A']},motorista),{code:'invalid-argument'});
 await assert.rejects(svc('registrar',{...dados,confirmada:false},motorista),{code:'invalid-argument'});
});
test('não aceita perfil autodeclarado, claim sem autorização ou conta comum',async()=>{
 const {svc}=fix();
 for(const auth of [{uid:'f1',provider:'anonymous',role:'fiscal'},{uid:'missing',provider:'password',role:'fiscal'},{uid:'f1',provider:'password',role:'gestor'},{uid:'x',provider:'password'}])
  await assert.rejects(svc('consultar',{placa},auth),{code:'permission-denied'});
 await assert.rejects(svc('gestao',{},fiscal),{code:'permission-denied'});
 await assert.rejects(svc('registrar',dados,null),{code:'unauthenticated'});
});
test('tempo de servidor, concorrência, prazo e recuperação privada',async()=>{
 const {svc,advance,now}=fix();const t=now();
 const [r,s]=await Promise.all([svc('registrar',{...dados,inicio:0},motorista),svc('registrar',dados,other)]);
 assert.equal(r.registro.inicio,t);assert.equal(s.indisponivel,true);assert.equal(r.registro.restante,TOLERANCIA);
 advance(TOLERANCIA);const recover=await svc('registrar',dados,motorista);
 assert.equal(recover.registro.situacao,'prazo-encerrado');assert.equal(recover.registro.ciclo,r.registro.ciclo);
 assert.equal((await svc('recuperar',{placa},other)).indisponivel,true);
});
test('encerramento, confirmação presencial fiscal, novo ciclo exclusivo e prevenção de replay',async()=>{
 const {svc,advance,store}=fix();
 const r=(await svc('registrar',dados,motorista)).registro;
 assert.equal((await svc('confirmar-saida',{placa,ciclo:r.ciclo,observada:true},fiscal)).indisponivel,true);
 await svc('encerrar',{placa,ciclo:r.ciclo},motorista);
 assert.equal((await svc('registrar',{...dados,novo:true,ciclo:r.ciclo},motorista)).indisponivel,true);
 await assert.rejects(svc('confirmar-saida',{placa,ciclo:r.ciclo,observada:true},motorista),{code:'permission-denied'});
 assert.equal((await svc('confirmar-saida',{placa,ciclo:r.ciclo,observada:false},fiscal)).indisponivel,true);
 advance(5000);const x=await svc('confirmar-saida',{placa,ciclo:r.ciclo,observada:true},fiscal);assert.equal(x.registro.saidaConfirmada,r.inicio+5000);
 await svc('confirmar-saida',{placa,ciclo:r.ciclo,observada:true},fiscal);
 assert.equal((await svc('registrar',{...dados,novo:true,ciclo:r.ciclo},other)).indisponivel,true);
 const n={...dados,quadra:'B',novo:true,ciclo:r.ciclo};
 advance(5000);const [a,b]=await Promise.all([svc('registrar',n,motorista),svc('registrar',n,motorista)]);
 assert.equal(a.registro.quadra,'B');assert.equal(a.registro.inicio,r.inicio+10000);assert.notEqual(a.registro.ciclo,r.ciclo);assert.equal(b.indisponivel,true);
 assert.equal((await svc('encerrar',{placa,ciclo:r.ciclo},motorista)).indisponivel,true);
 const snap=store.snapshot();assert.equal(Object.keys(snap).filter(k=>k.startsWith('historico/')).length,1);
 assert.equal(snap['indicadores/resumo'].saidasConfirmadas,1);assert.equal(snap['indicadores/resumo'].registros,2);
 assert.ok(!JSON.stringify(snap).includes(placa));
});
test('auditoria de toda consulta, revogação imediata e suspensão',async()=>{
 const {svc,store}=fix();
 await svc('registrar',dados,motorista);
 await svc('consultar',{placa},fiscal);await svc('consultar',{placa:'TST0B03'},fiscal);
 assert.equal(Object.keys(store.snapshot()).filter(k=>k.startsWith('auditoria/')).length,2);
 await store.transaction(tx=>tx.set('agentes/f1',{ativo:false,perfil:'fiscal'}));
 await assert.rejects(svc('consultar',{placa},fiscal),{code:'permission-denied'});
 await svc('suspender',{},gestor);await assert.rejects(svc('recuperar',{placa},motorista),{code:'failed-precondition'});
 await svc('ativar',{},gestor);assert.equal((await svc('gestao',{},gestor)).registros,1);
});
test('limite de tentativas por identidade',async()=>{
 const {svc}=fix();for(let i=0;i<12;i++)await svc('recuperar',{placa},motorista);
 await assert.rejects(svc('recuperar',{placa},motorista),{code:'resource-exhausted'});
});
