// Exercício das rotinas reais do cliente usando DOM e Firebase simulados.
// Não substitui navegador real ou emulador das regras.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as core from '../../zona-azul/piloto10-core.mjs';
const root=new URL('../../zona-azul/',import.meta.url),source=(await readFile(new URL('piloto10.js',root),'utf8')).replace(/^import .*;\r?\n/gm,'');
const store=new Map(),storage=new Map(),session=new Map();let serial=0,seconds=Date.now(),holdDriverRead=null;
const timestamp=t=>({toMillis:()=>t});
const stamp=d=>Object.fromEntries(Object.entries(d).map(([k,v])=>[k,v==='timestamp'?timestamp(seconds):v]));
const wait=()=>new Promise(r=>setTimeout(r,5));
function snap(id,d){return {id,exists:()=>d!==undefined,data:()=>d}}
function storeSet(r,d,merge=false){if(!merge&&r.key.startsWith('za10_registros/')&&store.has(r.key))throw Object.assign(Error('duplicate'),{code:'permission-denied'});store.set(r.key,{...(merge?store.get(r.key):{}),...stamp(d)})}
function element(id){return {id,hidden:false,value:'',textContent:'',className:'',children:[],style:{},disabled:false,append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},scrollIntoView(){this.scrolled=true},reset(){},setAttribute(){},remove(){this.removed=true},click(){this.clicked=(this.clicked||0)+1},focus(){this.focused=true}}}
async function setup(mode,uid,search=''){
 const html=await readFile(new URL(mode==='driver'?'estacionar.html':mode==='fiscal'?'fiscalizacao.html':'piloto.html',root),'utf8'),els={};
 for(const m of html.matchAll(/id="([^"]+)"/g))els[m[1]]=element(m[1]);
 els.app.hidden=true;els.receipt&&(els.receipt.hidden=true);els.lookupResult&&(els.lookupResult.hidden=true);
 let iframe;const user=uid?{uid}:null,auth={currentUser:user},handlers={},timers=[],ctx={...core,console:{warn(){}},navigator:{onLine:true},Blob,fetch:async()=>({ok:true,blob:async()=>new Blob(['test card'],{type:'image/png'})}),performance:{now:()=>seconds,timeOrigin:1000},location:{search},URLSearchParams,Intl,Date,Math,Number,Error,JSON,Map,Set,setInterval:fn=>{timers.push(fn);return timers.length},setTimeout,clearTimeout,window:{addEventListener:(n,f)=>handlers[n]=f,confirm:()=>true},document:{visibilityState:'visible',body:{dataset:{mode},append(el){iframe=el;el.onload?.()}},getElementById:id=>els[id]||null,querySelectorAll:()=>[],createElement:tag=>{const el=element('');if(tag==='iframe')el.contentWindow={postMessage(){}};return el},addEventListener:(n,f)=>handlers[n]=f},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},sessionStorage:{getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},initializeApp:()=>({}),getAuth:()=>auth,getFirestore:()=>({}),browserSessionPersistence:{},setPersistence:async()=>{},onAuthStateChanged:(a,f)=>{handlers.auth=f;f(user)},signInWithEmailAndPassword:async()=>{},signOut:async()=>{},doc:(db,k,id)=>db.key?{id:String(++serial).padStart(20,'0'),get key(){return db.key+'/'+this.id}}:{key:k+'/'+id},collection:(db,k)=>({key:k}),getDocFromServer:async r=>{if(mode==='fiscal'&&r.key.startsWith('za10_registros/'))throw Error('Fiscal deve consultar via transação, não por listener');if(mode==='driver'&&r.key.startsWith('za10_registros/')&&holdDriverRead){const hold=holdDriverRead;holdDriverRead=null;await hold}return snap(r.key.split('/').pop(),store.get(r.key))},runTransaction:async(db,callback)=>callback({get:async r=>snap(r.key.split('/').pop(),store.get(r.key))}),getDocsFromServer:async r=>{const docs=[...store.entries()].filter(([k])=>k.startsWith(r.key+'/')).map(([k,v])=>snap(k.split('/').pop(),v));return {docs,size:docs.length}},query:r=>r,limit:()=>{},orderBy:()=>{},serverTimestamp:()=>'timestamp',setDoc:async(r,d)=>storeSet(r,d),updateDoc:async(r,d)=>storeSet(r,d,true),writeBatch:()=>{const writes=[];return {set:(r,d)=>writes.push([r,d]),commit:async()=>writes.forEach(([r,d])=>storeSet(r,d))}}};
 vm.createContext(ctx);await vm.runInContext('(async()=>{'+source+'})()',ctx);await wait();
 return {els,ctx,handlers,timers,get iframe(){return iframe},async click(id){els[id].onclick();await wait()},async submit(id){els[id].onsubmit({preventDefault(){}});await wait()}};
}
const admin=core.ADMIN,driver='driver-test',fiscal='fiscal-test';
let t=await setup('admin',admin);assert.equal(t.els.pilotState.textContent,'Treinamento desativado');await t.click('togglePilot');assert.equal(t.els.pilotState.textContent,'Treinamento ativo • restrito');
t.els.roleUid.value=driver;t.els.roleName.value='Motorista teste';t.els.roleType.value='motorista-teste';await t.submit('roleForm');
t.els.roleUid.value=fiscal;t.els.roleName.value='Agente teste';t.els.roleType.value='fiscal';await t.submit('roleForm');assert.equal(store.get('za10_usuarios/'+fiscal).perfil,'fiscal');
let denied=await setup('driver',fiscal);assert(denied.els.app.hidden);
store.set('za360_placas/catalogo',{payload:JSON.stringify({placas:[{id:'ZA-001',status:'instalada',lat:-22.12,lng:-51.38,quadras:['A']}]})});
let d=await setup('driver',driver,'?placa=ZA-001');assert(!d.els.app.hidden);assert.equal(d.els.block.value,'A');assert.match(d.els.quadraHint.textContent,/sugestão: Quadra A/);await d.click('ocrExample');assert(d.iframe);const before=d.els.plate.value;d.handlers.message({source:d.iframe.contentWindow,origin:'https://untrusted.invalid',data:{type:'za12-ocr',kind:'done',plate:'TST0A03'}});assert(!d.iframe.removed);d.handlers.message({source:d.iframe.contentWindow,origin:'null',data:{type:'za12-ocr',kind:'done',plate:'TST0A03'}});assert.match(d.els.ocrStatus.textContent,/Teste digital aprovado/);assert.equal(d.els.plate.value,before);assert(!store.has('za10_registros/TST0A03'));d.els.block.value='B';d.ctx.navigator.geolocation={getCurrentPosition:resolve=>resolve({coords:{latitude:-22.12,longitude:-51.38,accuracy:10}})};await d.click('gpsSuggest');assert.match(d.els.quadraHint.textContent,/Quadra\(s\): A/);assert.equal(d.els.block.value,'B');assert(![...store.keys()].some(k=>k.includes('gps')));d.els.plate.value='ABC1D23';d.els.block.value='A';await d.submit('arrivalForm');assert.match(d.els.notice.textContent,/Use somente placa de teste/);
d.els.plate.value='TST0A01';await d.submit('arrivalForm');assert(!d.els.receipt.hidden);assert.equal(d.els.remaining.textContent,'15:00');assert(d.els.arrivalPanel.hidden);assert.equal(JSON.parse(session.get('za11-pilot-local-timer')).end,1000+seconds+900000);assert(!session.get('za11-pilot-local-timer').includes('TST'));const start=store.get('za10_registros/TST0A01').inicio.toMillis();
seconds+=3*60*1000;d=await setup('driver',driver);assert(!d.els.receipt.hidden);assert.equal(d.els.remaining.textContent,'12:00');await d.click('declare');assert.match(d.els.declaration.textContent,/não verificado/);assert.equal(store.get('za10_registros/TST0A01').inicio.toMillis(),start);
// A escolha de novo registro encerra apenas a apresentação, nunca o registro anterior.
let release;holdDriverRead=new Promise(r=>release=r);
d.handlers.visibilitychange();await wait();
await d.click('otherRecord');assert(!d.els.arrivalPanel.hidden);assert(d.els.receipt.hidden);assert(!session.has('za11-pilot-local-timer'));assert.equal(d.els.plate.value,'');assert.equal(d.els.block.value,'');assert.match(d.els.lastRecord.textContent,/TST0A01/);
release();await wait();assert(d.els.receipt.hidden,'resposta de atualização atrasada não pode reabrir recibo');
d=await setup('driver',driver);assert(d.els.receipt.hidden,'recarregar mantém a escolha do formulário');assert.equal(d.els.plate.value,'');
await d.click('lastRecord');assert(!d.els.receipt.hidden);assert.equal(d.els.remaining.textContent,'12:00');assert.equal(store.get('za10_registros/TST0A01').inicio.toMillis(),start);
await d.click('otherRecord');d.els.plate.value='TST0A01';d.els.block.value='A';await d.submit('arrivalForm');assert.match(d.els.notice.textContent,/Permissão negada/);assert.equal(store.get('za10_registros/TST0A01').inicio.toMillis(),start);
let f=await setup('fiscal',fiscal);
const auditSize=()=>[...store.keys()].filter(k=>k.startsWith('za10_auditoria/')).length;
assert.equal(f.els.sessionCount.textContent,'0');f.els.plate.value='ABC1D23';await f.submit('lookupForm');assert.equal(auditSize(),0);
f.els.plate.value='TST0A01';await f.submit('lookupForm');assert(!f.els.lookupResult.hidden);assert.equal(f.els.remaining.textContent,'12:00');assert.equal(f.els.resultPlate.textContent,'TST0A01');assert(f.els.lookupPanel.hidden);assert.equal(f.els.sessionActive.textContent,'1');
await f.click('newScan');assert(!f.els.lookupPanel.hidden&&f.els.lookupResult.hidden);assert.equal(f.els.plate.value,'');assert.equal(f.els.ocrFile.clicked,1);
f.els.ocrFile.files=[new Blob(['cartao ficticio'],{type:'image/png'})];f.els.ocrFile.onchange();assert(f.iframe);f.handlers.message({source:f.iframe.contentWindow,origin:'null',data:{type:'za12-ocr',kind:'done',plate:'TST0A02'}});assert.equal(f.els.plate.value,'TST0A02');assert.equal(f.els.fiscalReview.hidden,false);assert.equal(auditSize(),1,'OCR não consulta automaticamente');
await f.submit('lookupForm');assert.equal(f.els.resultStatus.textContent,'Nenhum registro de teste localizado');assert.equal(auditSize(),2);assert.equal(f.els.sessionCount.textContent,'2');assert.equal(f.els.sessionMissing.textContent,'1');
f.els.historyFilter.value='active';f.els.historyFilter.onchange();assert.equal(f.els.fiscalHistoryRows.children.length,1);
const prior=f.els.fiscalHistoryRows.children[0].children[1];prior.onclick();assert(!f.els.lookupPanel.hidden&&f.els.lookupResult.hidden);assert.equal(f.els.plate.value,'TST0A01');assert.equal(auditSize(),2,'histórico só prepara nova consulta');
f.els.historyFilter.value='';f.els.historyFilter.onchange();assert.equal(f.els.fiscalHistoryRows.children.length,2);
f.handlers.offline();assert(f.els.lookupResult.hidden);assert.equal(f.els.sessionCount.textContent,'0');

t=await setup('admin',admin);assert.equal(t.els.countAll.textContent,'1');assert.equal(t.els.countDeclared.textContent,'1');assert.equal(t.els.recordsBody.children.length,1);assert.match(t.els.agentStats.children[0].children[0].textContent,/Agente teste/);t.els.filterPlate.value='TST9999';t.els.filterPlate.oninput();assert(t.els.noRecords.hidden===false);await t.click('clearFilters');assert.equal(t.els.recordsBody.children.length,1);t.els.filterFrom.value='31022026';t.els.filterFrom.oninput();assert.equal(t.els.filterFrom.value,'31/02/2026');assert.equal(t.els.filterError.hidden,false);assert(t.els.exportExcel.disabled);await t.click('clearFilters');assert(t.els.filterError.hidden);assert(!t.els.exportExcel.disabled);t.els.roleSearch.value='Agente';t.els.roleSearch.oninput();assert.match(t.els.roleCount.textContent,/1 de 2/);t.els.roleFilter.value='motorista-teste';t.els.roleFilter.oninput();assert.match(t.els.roleCount.textContent,/0 de 2/);assert.equal(t.els.auditCount.textContent,'2');assert.equal(t.els.auditPlates.textContent,'2');assert.equal(t.els.auditRepeats.textContent,'0');
t.els.auditAgent.value=fiscal;t.els.auditAgent.onchange();assert.equal(t.els.auditCount.textContent,'2');
t.els.auditPlate.value='TST0A02';t.els.auditPlate.oninput();assert.equal(t.els.auditCount.textContent,'1');
t.els.auditFrom.value='31022026';t.els.auditFrom.oninput();assert.equal(t.els.auditFilterError.hidden,false);assert(t.els.exportAudit.disabled);
await t.click('clearAuditFilters');assert.equal(t.els.auditCount.textContent,'2');assert(!t.els.exportAudit.disabled);
// Prazo encerrado deve abrir o formulário, inclusive em uma sessão sem preferência anterior.
seconds+=15*60*1000;session.delete('za14-teste-formulario-'+driver);
d=await setup('driver',driver);assert(d.els.receipt.hidden);assert(!d.els.arrivalPanel.hidden);assert.match(d.els.notice.textContent,/prazo encerrado/);assert.equal(d.els.plate.value,'');
await d.click('lastRecord');assert(!d.els.receipt.hidden);assert.equal(d.els.remaining.textContent,'00:00');
d.handlers.visibilitychange();await wait();assert(!d.els.receipt.hidden);
await d.click('otherRecord');assert(d.els.receipt.hidden);assert(!d.els.arrivalPanel.hidden);
await d.click('ocrExample');assert(d.iframe);d.handlers.message({source:d.iframe.contentWindow,origin:'null',data:{type:'za12-ocr',kind:'done',plate:'TST0A03'}});assert.match(d.els.ocrStatus.textContent,/Teste digital aprovado/);
d.els.plate.value='TST0A03';d.els.block.value='B';await d.submit('arrivalForm');assert(!d.els.receipt.hidden);assert.equal(d.els.remaining.textContent,'15:00');assert.equal(store.get('za10_registros/TST0A01').inicio.toMillis(),start);
d=await setup('driver',driver,'?novo=1');assert(d.els.receipt.hidden);assert(!d.els.arrivalPanel.hidden);assert.equal(d.els.plate.value,'');await d.click('lastRecord');assert.equal(d.els.receiptPlate.textContent,'TST0A03');
// Outra sessão fiscal não recebe histórico da primeira; consulta encerrada e reconsulta são auditadas separadamente.
f=await setup('fiscal',fiscal);assert.equal(f.els.sessionCount.textContent,'0');f.els.plate.value='TST0A01';await f.submit('lookupForm');assert.equal(f.els.sessionExpired.textContent,'1');assert.equal(f.els.remaining.textContent,'00:00');await f.click('repeatLookup');assert.equal(f.els.sessionExpired.textContent,'2');assert.equal(auditSize(),4);
seconds+=121000;f.timers[0]();assert.equal(f.els.resultStatus.textContent,'Consulta desatualizada');assert.equal(f.els.fiscalFreshness.hidden,false);assert.equal(f.els.remaining.textContent,'--:--');
f.ctx.getAuth().currentUser=null;f.handlers.auth(null);await wait();assert.equal(f.els.sessionCount.textContent,'0');assert(f.els.app.hidden);
const g=await setup('fiscal',admin);g.els.plate.value='TST0A03';await g.submit('lookupForm');assert.equal(g.els.sessionCount.textContent,'1');assert.equal(auditSize(),5);
await t.click('refreshAudit');assert.equal(t.els.auditCount.textContent,'5');assert.equal(t.els.auditAgents.textContent,'2');assert.equal(t.els.auditPlates.textContent,'3');assert.equal(t.els.auditRepeats.textContent,'2');
t.els.auditAgent.value=admin;t.els.auditAgent.onchange();assert.equal(t.els.auditCount.textContent,'1');assert.equal(t.els.auditRepeats.textContent,'0');
t.els.auditAgent.value=fiscal;t.els.auditAgent.onchange();assert.equal(t.els.auditCount.textContent,'4');assert.equal(t.els.auditRepeats.textContent,'2');
await t.click('togglePilot');assert.equal(t.els.pilotState.textContent,'Treinamento desativado');d=await setup('driver',driver);assert(d.els.app.hidden);
console.log('PASS: rotinas reais do cliente com DOM e Firebase simulados: ativação, perfis, placa inválida, registro, recuperação, declaração, anti-reinício, retorno ao formulário, registro encerrado, resposta atrasada, OCR, consultas consecutivas, histórico temporário, auditoria filtrada, expiração da consulta, offline, indicadores, desativação.');


