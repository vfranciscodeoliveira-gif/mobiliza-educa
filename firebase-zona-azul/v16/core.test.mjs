import test from 'node:test';
import assert from 'node:assert/strict';
import { criarServico,memoria,placaNormalizada,TOLERANCIA } from './core.mjs';
const motor={uid:'m1',role:'motorista'},other={uid:'m2',role:'motorista'},fiscal={uid:'f1',role:'fiscal'},gestor={uid:'g1',role:'gestor'};
function fixture(){
 let now=1_800_000_000_000;
 const store=memoria({'config/operacao':{ativa:true}});
 const svc=criarServico({store,segredo:'x'.repeat(64),clock:()=>now});
 return {store,svc,set:t=>now=t,now:()=>now};
}
const p='TST0A02',data={placa:p,quadra:'A',confirmada:true};
test('formatos antigo e Mercosul; rejeita ambíguos e entradas inválidas',()=>{
 for(const [x,out] of [[' tst-0001 ','TST0001'],['tst0a02','TST0A02'],['TST0001','TST0001'],['TS10001',null],['TSTOOO1',null],['TST00001',null],['TST0AA2',null],[null,null]])assert.equal(placaNormalizada(x),out);
});
test('rejeita placas fora da lista, confirmação ausente, quadra inválida e não autenticado',async()=>{
 const {svc}=fixture();
 await assert.rejects(svc('registrar',{...data,placa:'XYZ1234'},motor),{code:'invalid-argument'});
 await assert.rejects(svc('registrar',{...data,confirmada:false},motor),{code:'invalid-argument'});
 await assert.rejects(svc('registrar',{...data,quadra:'AA'},motor),{code:'invalid-argument'});
 await assert.rejects(svc('registrar',data,null),{code:'unauthenticated'});
});
test('servidor controla relógio e início; concorrência de duas identidades; registro imutável',async()=>{
 const {svc,now,set,store}=fixture();
 const ts=now();const [a,b]=await Promise.all([svc('registrar',{...data,inicio:0},motor),svc('registrar',data,other)]);
 assert.equal(a.registro.inicio,ts);assert.equal(a.registro.restante,TOLERANCIA);assert.equal(b.indisponivel,true);
 set(ts+60_000);
 const again=await svc('registrar',{...data,quadra:'B'},motor);assert.equal(again.registro.inicio,ts);assert.equal(again.registro.quadra,'A');assert.equal(again.registro.restante,840000);
 const end=await svc('encerrar',{placa:p},motor);assert.equal(end.registro.encerrado,ts+60000);
 assert.equal((await svc('registrar',data,motor)).registro.situacao,'encerrado');
 assert.equal((await svc('recuperar',{placa:p},other)).indisponivel,true);
 assert.equal((await svc('registrar',data,other)).indisponivel,true);
 const snap=store.snapshot();assert.ok(!JSON.stringify(snap).includes(p));assert.equal(snap['indicadores/resumo'].registros,1);assert.equal(snap['indicadores/resumo'].encerrados,1);
});
test('prazo de 15 min exato; declaração no prazo e nenhum reinício após expiração',async()=>{
 const {svc,now,set}=fixture();const t=now();
 await svc('registrar',data,motor);
 set(t+TOLERANCIA-1);assert.equal((await svc('recuperar',{placa:p},motor)).registro.restante,1);
 await svc('declarar',{placa:p},motor);
 set(t+TOLERANCIA);assert.equal((await svc('registrar',data,motor)).registro.situacao,'prazo-encerrado');
 assert.equal((await svc('declarar',{placa:p},motor)).registro.cartao,t+TOLERANCIA-1);
});
test('perfis, auditoria inclusive sem resultado, suspensão, gestão agregada e retomada',async()=>{
 const {svc,store}=fixture();
 await assert.rejects(svc('consultar',{placa:p},motor),{code:'permission-denied'});
 await assert.rejects(svc('gestao',{},fiscal),{code:'permission-denied'});
 await assert.rejects(svc('registrar',data,fiscal),{code:'permission-denied'});
 await svc('registrar',data,motor);
 assert.equal((await svc('consultar',{placa:p},fiscal)).registro.quadra,'A');
 assert.equal((await svc('consultar',{placa:'TST0B03'},fiscal)).registro,null);
 assert.equal(Object.keys(store.snapshot()).filter(k=>k.startsWith('auditoria/')).length,2);
 assert.equal((await svc('gestao',{},gestor)).consultas,2);
 await svc('suspender',{},gestor);
 await assert.rejects(svc('consultar',{placa:p},fiscal),{code:'failed-precondition'});
 await assert.rejects(svc('registrar',data,motor),{code:'failed-precondition'});
 await svc('ativar',{},gestor);assert.equal((await svc('recuperar',{placa:p},motor)).registro.quadra,'A');
});
test('limite por identidade inclusive tentativas sem resultado',async()=>{
 const {svc}=fixture();
 for(let i=0;i<12;i++)await svc('recuperar',{placa:p},motor);
 await assert.rejects(svc('recuperar',{placa:p},motor),{code:'resource-exhausted'});
});
test('trava oficial: banco ativo não libera dados; gestor não pode ativar sem homologação',async()=>{
 const store=memoria({'config/operacao':{ativa:true}});
 const svc=criarServico({store,segredo:'q'.repeat(64),simulacao:false});
 assert.equal((await svc('estado',{},motor)).ativa,false);
 await assert.rejects(svc('registrar',data,motor),{code:'failed-precondition'});
 await assert.rejects(svc('consultar',{placa:p},fiscal),{code:'failed-precondition'});
});
