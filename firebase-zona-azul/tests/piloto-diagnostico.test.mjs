// Diagnóstico somente no emulador local. Não modifica as regras do projeto real.
import {readFile,writeFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,setDoc,getDocFromServer,serverTimestamp,writeBatch,runTransaction} from 'firebase/firestore';
const PROJECT='demo-zona-azul-v10',host=process.env.FIRESTORE_EMULATOR_HOST;
if(!host||!/^((127\.0\.0\.1)|(localhost)):\d+$/.test(host)) throw Error('Execute somente no emulador local.');
// Git no Windows pode converter LF para CRLF; o diagnóstico compara texto normalizado.
const base=(await readFile(new URL('../firestore.rules',import.meta.url),'utf8')).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
const oldRule=`      return consulta != null && consulta.data.placa == placa
        && consulta.data.quando is timestamp
        && consulta.data.quando <= request.time
        && (request.time - consulta.data.quando) < duration.value(120, 's');`;
const debugRule=`      return debug("ZA10_DIAG_CONSULTA") == "ZA10_DIAG_CONSULTA"
        && debug(consulta != null)
        && debug(debug(consulta.data.placa) == debug(placa))
        && debug(consulta.data.quando is timestamp)
        && debug(debug(consulta.data.quando) <= debug(request.time))
        && debug(debug(request.time - consulta.data.quando) < duration.value(120, 's'));`;
if(!base.includes(oldRule))throw Error('Regras diferentes da versão esperada. Atualize o diagnóstico.');
const rules=base.replace(oldRule,debugRule).replace(
  'allow get: if za10Ativo() && za10Fiscal() && za10ConsultaValida(placa);',
  'allow get: if debug("ZA10_DIAG_FISCAL") == "ZA10_DIAG_FISCAL" && debug(za10Ativo()) && debug(za10Fiscal()) && za10ConsultaValida(placa);'
);
const env=await initializeTestEnvironment({projectId:PROJECT,firestore:{rules}});
const ADMIN='7q5Yr7bR2Fdsrq2NrDVOO0yL0eo1',driver='driver-test',agent='agent-test',plate='TST0A01';
const ctx=u=>env.authenticatedContext(u).firestore();
const a=ctx(ADMIN),d=ctx(driver),f=ctx(agent);
const r=(db,k,id)=>doc(db,'za10_'+k,id);
const role=(uid,perfil)=>setDoc(r(a,'usuarios',uid),{nome:uid,perfil,ativo:true,atualizadoEm:serverTimestamp(),atualizadoPor:ADMIN});
async function attempt(label,fn){
 try{const val=await fn();console.log(label,'=>',val);return val}
 catch(e){console.log(label,'=> ERRO:',e.code||'',e.message);return null}
}
try{
 await env.clearFirestore();
 await assertSucceeds(role(driver,'motorista-teste'));
 await assertSucceeds(role(agent,'fiscal'));
 await assertSucceeds(setDoc(r(a,'config','piloto'),{ativo:true,atualizadoEm:serverTimestamp(),atualizadoPor:ADMIN}));
 await assertSucceeds(setDoc(r(d,'registros',plate),{placa:plate,uid:driver,quadra:'A',inicio:serverTimestamp(),declaradoEm:null}));
 console.log('PASS: registro de teste criado.');
 await assertFails(getDocFromServer(r(f,'registros',plate)));
 console.log('PASS: fiscal sem autorização teve acesso negado.');
 const log=doc(collection(f,'za10_auditoria')),batch=writeBatch(f);
 batch.set(log,{uid:agent,placa:plate,quando:serverTimestamp()});
 batch.set(r(f,'consultas',agent),{placa:plate,quando:serverTimestamp(),auditoriaId:log.id});
 await assertSucceeds(batch.commit());
 const grant=(await assertSucceeds(getDocFromServer(r(f,'consultas',agent)))).data();
 console.log('AUTORIZAÇÃO:',JSON.stringify({placa:grant.placa,quando:grant.quando.toDate().toISOString(),agora:new Date().toISOString(),diferenca_ms:Date.now()-grant.quando.toMillis(),auditoriaId:grant.auditoriaId}));
 const sdk=await attempt('SDK mesma sessão',async()=> (await getDocFromServer(r(f,'registros',plate))).exists());
 const fresh=await attempt('SDK nova sessão mesmo UID',async()=> (await getDocFromServer(r(ctx(agent),'registros',plate))).exists());
 await attempt('SDK nova sessão sem autorização para outra placa',async()=> (await getDocFromServer(r(ctx(agent),'registros','TST0A02'))).exists());
 await attempt('SDK transação somente leitura',async()=> runTransaction(f,async tx=>(await tx.get(r(f,'registros',plate))).exists()));
 await attempt('REST GET autenticado, apenas emulador',async()=>{
   const {createMockUserToken}=await import('@firebase/util');
   const token=createMockUserToken({sub:agent,user_id:agent},PROJECT);
   const resp=await fetch('http://'+host+'/v1/projects/'+PROJECT+'/databases/(default)/documents/za10_registros/'+plate,{headers:{Authorization:'Bearer '+token}});
   return {status:resp.status,body:(await resp.text()).slice(0,1500)};
 });
 console.log('RESULTADO SDK:',{mesmaSessao:sdk,novaSessao:fresh});
}finally{
 try{
  const endpoint='http://'+host+'/emulator/v1/projects/'+PROJECT+':ruleCoverage';
  const report=await fetch(endpoint);
  if(report.ok){await writeFile('za10-diagnostico-cobertura.json',await report.text());console.log('RELATÓRIO SALVO: za10-diagnostico-cobertura.json')}
  else console.log('Cobertura HTTP:',report.status);
 }catch(e){console.log('Falha ao salvar relatório:',e.message)}
 try{
  const log=await readFile('firestore-debug.log','utf8');
  const lines=log.split(/\r?\n/),filtered=lines.filter(x=>/ZA10_DIAG|bool_value|timestamp_value|duration_value|string_value|int_value/.test(x));
  console.log('--- AVALIAÇÃO DAS CONDIÇÕES NO EMULADOR ---');
  console.log(filtered.slice(-100).join('\n')||'Sem linhas debug; anexe o relatório JSON.');
  console.log('--- FIM ---');
 }catch(e){console.log('Log não disponível:',e.message)}
 await env.cleanup();
}
