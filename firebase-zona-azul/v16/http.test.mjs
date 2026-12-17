import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
test('servidor isolado: páginas, autenticação simulada, origem, fluxo e auditoria',async()=>{
 const port=18160,origin='http://127.0.0.1:'+port;
 const proc=spawn(process.execPath,['servidor-local.mjs'],{cwd:new URL('./',import.meta.url),env:{...process.env,ZA16_PORT:String(port)},stdio:['ignore','pipe','pipe']});
 let logs='';proc.stdout.on('data',c=>logs+=c);proc.stderr.on('data',c=>logs+=c);
 try{
  let ready=false;
  for(let i=0;i<40;i++){try{const r=await fetch(origin);if(r.ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}
  assert.ok(ready,logs);
  const ui=await (await fetch(origin)).text();assert.match(ui,/HOMOLOGAÇÃO/);assert.match(ui,/Encerrar registro/);
  const post=async(path,data,token='',o=origin)=>{const res=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json','Origin':o,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});return {status:res.status,data:await res.json()}};
  const session=async role=>(await post('/api/sessao',{role})).data.token;
  const call=(token,acao,dados={})=>post('/api/operacao',{acao,dados},token);
  assert.equal((await post('/api/sessao',{role:'motorista'},'','https://externo.invalid')).status,403);
  assert.equal((await call('', 'estado')).status,400);
  const m=await session('motorista'),f=await session('fiscal'),g=await session('gestor');
  const d={placa:'TST0001',quadra:'A',confirmada:true};
  const arrival=await call(m,'registrar',d);assert.equal(arrival.status,200);assert.equal(arrival.data.registro.restante,900000);
  assert.equal((await call(f,'consultar',{placa:d.placa})).data.registro.inicio,arrival.data.registro.inicio);
  assert.equal((await call(g,'gestao')).data.consultas,1);
  assert.equal((await call(m,'encerrar',{placa:d.placa})).data.registro.situacao,'encerrado');
  assert.equal((await call(m,'registrar',d)).data.registro.situacao,'encerrado');
  assert.equal((await call(g,'suspender')).data.ativa,false);
  assert.equal((await call(f,'consultar',{placa:d.placa})).data.code,'failed-precondition');
  assert.equal((await fetch(origin+'/../../core.mjs')).status,404);
 }finally{proc.kill();await once(proc,'exit')}
});
