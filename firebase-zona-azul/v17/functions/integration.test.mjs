// Executar somente via emulators:exec, projeto demo.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
const projectId='demo-zona-azul-v17';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9199'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180'||process.env.GCLOUD_PROJECT!==projectId)throw Error('Somente emulador isolado.');
const app=initializeApp({projectId}),admin=getAuth(app),db=getFirestore(app);
const url='http://127.0.0.1:5101/'+projectId+'/us-central1/zonaAzul17';
const identity='http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:';
async function json(url,body,token){
 const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 return {status:res.status,body:await res.json()};
}
async function staff(role){
 const email=role+'-'+randomUUID()+'@example.test',password='Test-'+randomUUID();
 const u=await admin.createUser({email,password,emailVerified:true});
 await admin.setCustomUserClaims(u.uid,{za17Role:role});
 await db.doc('za17_agentes/'+u.uid).set({ativo:true,perfil:role});
 const a=await json(identity+'signInWithPassword?key=demo-key-za17',{email,password,returnSecureToken:true});
 assert.equal(a.status,200,JSON.stringify(a.body));return {uid:u.uid,token:a.body.idToken};
}
async function driver(){
 const a=await json(identity+'signUp?key=demo-key-za17',{returnSecureToken:true});
 assert.equal(a.status,200,JSON.stringify(a.body));return a.body.idToken;
}
const call=(token,acao,dados={})=>json(url,{data:{acao,dados}},token);
const ok=async(...args)=>{const r=await call(...args);assert.equal(r.status,200,JSON.stringify(r.body));return r.body.result};
const bad=async(code,...args)=>{const r=await call(...args);assert.equal(r.body.error?.status,code,JSON.stringify(r.body))};
const placa='TST0A02',d={placa,quadra:'A',confirmada:true};
const m=await driver(),m2=await driver(),f=await staff('fiscal'),g=await staff('gestor');
await bad('UNAUTHENTICATED',null,'estado');
await bad('PERMISSION_DENIED',m,'gestao');
await ok(g.token,'ativar');
const arrival=(await ok(m,'registrar',d)).registro;
assert.equal(arrival.restante,900000);
assert.equal((await ok(m2,'recuperar',{placa})).indisponivel,true);
await bad('PERMISSION_DENIED',m,'consultar',{placa});
await bad('INVALID_ARGUMENT',m,'registrar',{...d,placa:'ABC1234'});
const looked=await ok(f.token,'consultar',{placa});assert.equal(looked.registro.ciclo,arrival.ciclo);
assert.equal((await ok(f.token,'confirmar-saida',{placa,ciclo:arrival.ciclo,observada:true})).indisponivel,true);
await ok(m,'encerrar',{placa,ciclo:arrival.ciclo});
assert.equal((await ok(m,'registrar',{...d,novo:true,ciclo:arrival.ciclo})).indisponivel,true);
await ok(f.token,'confirmar-saida',{placa,ciclo:arrival.ciclo,observada:true});
const n=await ok(m,'registrar',{...d,quadra:'B',novo:true,ciclo:arrival.ciclo});
assert.notEqual(n.registro.ciclo,arrival.ciclo);assert.equal(n.registro.quadra,'B');
assert.equal((await ok(m,'encerrar',{placa,ciclo:arrival.ciclo})).indisponivel,true);
const audit=await db.collection('za17_auditoria').get();assert.equal(audit.size,2);
await db.doc('za17_agentes/'+f.uid).update({ativo:false});
await bad('PERMISSION_DENIED',f.token,'consultar',{placa});
const direct=await fetch('http://127.0.0.1:8180/v1/projects/'+projectId+'/databases/(default)/documents/za17_config/operacao',{headers:{Authorization:'Bearer '+g.token}});
assert.equal(direct.status,403,'Acesso direto Firestore deve ser negado até para gestor');
await ok(g.token,'suspender');await bad('FAILED_PRECONDITION',m,'recuperar',{placa});
console.log('PASS: Auth real no emulador, Functions, Firestore, auditoria, revogação, reentrada e regras bloqueadas.');
await deleteApp(app);
