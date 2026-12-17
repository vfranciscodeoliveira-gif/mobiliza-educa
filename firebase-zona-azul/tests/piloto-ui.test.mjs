// Exercício das rotinas reais do cliente usando DOM e Firebase simulados.
// Não substitui navegador real ou emulador das regras.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as core from '../../zona-azul/piloto10-core.mjs';
const root=new URL('../../zona-azul/',import.meta.url),source=(await readFile(new URL('piloto10.js',root),'utf8')).replace(/^import .*;\r?\n/gm,'');
const store=new Map(),storage=new Map();let serial=0,seconds=Date.now();
const timestamp=t=>({toMillis:()=>t});
const stamp=d=>Object.fromEntries(Object.entries(d).map(([k,v])=>[k,v==='timestamp'?timestamp(seconds):v]));
const wait=()=>new Promise(r=>setTimeout(r,5));
function snap(id,d){return {id,exists:()=>d!==undefined,data:()=>d}}
function storeSet(r,d,merge=false){if(!merge&&r.key.startsWith('za10_registros/')&&store.has(r.key))throw Object.assign(Error('duplicate'),{code:'permission-denied'});store.set(r.key,{...(merge?store.get(r.key):{}),...stamp(d)})}
function element(id){return {id,hidden:false,value:'',textContent:'',className:'',children:[],style:{},disabled:false,append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},scrollIntoView(){this.scrolled=true},reset(){}}}
async function setup(mode,uid){
 const html=await readFile(new URL(mode==='driver'?'estacionar.html':mode==='fiscal'?'fiscalizacao.html':'piloto.html',root),'utf8'),els={};
 for(const m of html.matchAll(/id="([^"]+)"/g))els[m[1]]=element(m[1]);
 els.app.hidden=true;els.receipt&&(els.receipt.hidden=true);els.lookupResult&&(els.lookupResult.hidden=true);
 const user=uid?{uid}:null,auth={currentUser:user},handlers={},ctx={...core,console:{warn(){}},navigator:{onLine:true},performance:{now:()=>seconds},location:{search:''},URLSearchParams,Intl,Date,Math,Number,Error,JSON,Map,Set,setInterval:()=>0,setTimeout,clearTimeout,window:{addEventListener:(n,f)=>handlers[n]=f,confirm:()=>true},document:{body:{dataset:{mode}},getElementById:id=>els[id]||null,querySelectorAll:()=>[],createElement:()=>element(''),addEventListener:(n,f)=>handlers[n]=f},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},initializeApp:()=>({}),getAuth:()=>auth,getFirestore:()=>({}),browserSessionPersistence:{},setPersistence:async()=>{},onAuthStateChanged:(a,f)=>f(user),signInWithEmailAndPassword:async()=>{},signOut:async()=>{},doc:(db,k,id)=>db.key?{id:String(++serial).padStart(20,'0'),get key(){return db.key+'/'+this.id}}:{key:k+'/'+id},collection:(db,k)=>({key:k}),getDocFromServer:async r=>{if(mode==='fiscal'&&r.key.startsWith('za10_registros/'))throw Error('Fiscal deve consultar via transação, não por listener');return snap(r.key.split('/').pop(),store.get(r.key))},runTransaction:async(db,callback)=>callback({get:async r=>snap(r.key.split('/').pop(),store.get(r.key))}),getDocsFromServer:async r=>{const docs=[...store.entries()].filter(([k])=>k.startsWith(r.key+'/')).map(([k,v])=>snap(k.split('/').pop(),v));return {docs,size:docs.length}},query:r=>r,limit:()=>{},orderBy:()=>{},serverTimestamp:()=>'timestamp',setDoc:async(r,d)=>storeSet(r,d),updateDoc:async(r,d)=>storeSet(r,d,true),writeBatch:()=>{const writes=[];return {set:(r,d)=>writes.push([r,d]),commit:async()=>writes.forEach(([r,d])=>storeSet(r,d))}}};
 vm.createContext(ctx);await vm.runInContext('(async()=>{'+source+'})()',ctx);await wait();
 return {els,ctx,handlers,async click(id){els[id].onclick();await wait()},async submit(id){els[id].onsubmit({preventDefault(){}});await wait()}};
}
const admin=core.ADMIN,driver='driver-test',fiscal='fiscal-test';
let t=await setup('admin',admin);assert.equal(t.els.pilotState.textContent,'Treinamento desativado');await t.click('togglePilot');assert.equal(t.els.pilotState.textContent,'Treinamento ativo • restrito');
t.els.roleUid.value=driver;t.els.roleName.value='Motorista teste';t.els.roleType.value='motorista-teste';await t.submit('roleForm');
t.els.roleUid.value=fiscal;t.els.roleName.value='Agente teste';t.els.roleType.value='fiscal';await t.submit('roleForm');assert.equal(store.get('za10_usuarios/'+fiscal).perfil,'fiscal');
let denied=await setup('driver',fiscal);assert(denied.els.app.hidden);
let d=await setup('driver',driver);assert(!d.els.app.hidden);d.els.plate.value='ABC1D23';d.els.block.value='A';await d.submit('arrivalForm');assert.match(d.els.notice.textContent,/Use somente placa de teste/);
d.els.plate.value='TST0A01';await d.submit('arrivalForm');assert(!d.els.receipt.hidden);assert.equal(d.els.remaining.textContent,'15:00');const start=store.get('za10_registros/TST0A01').inicio.toMillis();
seconds+=3*60*1000;d=await setup('driver',driver);assert(!d.els.receipt.hidden);assert.equal(d.els.remaining.textContent,'12:00');await d.click('declare');assert.match(d.els.declaration.textContent,/não verificado/);assert.equal(store.get('za10_registros/TST0A01').inicio.toMillis(),start);
await d.submit('arrivalForm');assert.equal(store.get('za10_registros/TST0A01').inicio.toMillis(),start);
let f=await setup('fiscal',fiscal);f.els.plate.value='TST0A01';await f.submit('lookupForm');assert(!f.els.lookupResult.hidden);assert.equal(f.els.remaining.textContent,'12:00');assert.equal(f.els.resultPlate.textContent,'TST0A01');f.els.plate.value='TST0A02';await f.submit('lookupForm');assert.equal(f.els.resultStatus.textContent,'Nenhum registro de teste localizado');assert.equal([...store.keys()].filter(k=>k.startsWith('za10_auditoria/')).length,2);f.handlers.offline();assert(f.els.lookupResult.hidden);
t=await setup('admin',admin);assert.equal(t.els.countAll.textContent,'1');assert.equal(t.els.countDeclared.textContent,'1');await t.click('togglePilot');assert.equal(t.els.pilotState.textContent,'Treinamento desativado');d=await setup('driver',driver);assert(d.els.app.hidden);
console.log('PASS: rotinas reais do cliente com DOM e Firebase simulados: ativação, perfis, placa inválida, registro, recuperação, declaração, anti-reinício, consulta, auditoria, offline, indicadores, desativação.');
