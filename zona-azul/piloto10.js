import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut,setPersistence,browserSessionPersistence} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,setDoc,updateDoc,serverTimestamp,writeBatch,query,orderBy,limit,runTransaction} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {ADMIN,LIMIT_MS,normalizePlate,testPlate,permission,timeState,mmss,dateTime,zoneStats,localDay,filterRecords,hourCounts,qrBlocks,makeWorkbook} from './piloto10-core.mjs?v=11';

const config={apiKey:"AIzaSyDVvDxwl_JepiMgm_AqdC0ZQuO5a_uwMHg",authDomain:"zona-azul-digital.firebaseapp.com",projectId:"zona-azul-digital",storageBucket:"zona-azul-digital.firebasestorage.app",messagingSenderId:"393499153",appId:"1:393499153:web:3211efaa822f5a138d17b0"};
const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app);
const $=id=>document.getElementById(id),mode=document.body.dataset.mode;
const ref=(name,id)=>doc(db,'za10_'+name,id),col=name=>collection(db,'za10_'+name);
const configRef=ref('config','piloto');
let role=null, enabled=false, busy=false, epoch=0, record=null, anchor=null, fiscalChecked=null, lastStatus=null, currentUser=null;
let audio=null,adminRows=[],adminAudits=[],adminNames=new Map(),reportRows=[],reportAt=0,adminRefreshAt=0;
const TIMER_KEY='za11-pilot-local-timer';
function clearGuideTimer(){try{sessionStorage.removeItem(TIMER_KEY)}catch{}}
function shareGuideTimer(){try{const remaining=timeState(record.start,now()).remaining,stamp=performance.timeOrigin+performance.now();if(Number.isFinite(stamp))sessionStorage.setItem(TIMER_KEY,JSON.stringify({end:stamp+remaining,created:stamp}));else clearGuideTimer()}catch{}}
function notice(msg,type=''){ $('notice').textContent=msg;$('notice').className='notice '+type }
function message(e){const code=e?.code||'';if(code==='permission-denied')return 'Permissão negada: confirme se o piloto está ativo, sua conta autorizada e as regras v10 publicadas. Uma placa já registrada não pode ser renovada.';if(code==='auth/invalid-credential'||code==='auth/wrong-password'||code==='auth/user-not-found'||code==='auth/invalid-login-credentials')return 'E-mail ou senha inválidos.';if(code==='auth/network-request-failed'||code==='unavailable')return 'Sem conexão com o servidor. Nenhum novo registro ou consulta foi confirmado.';if(code==='auth/unauthorized-domain')return 'Este domínio ainda não foi autorizado no Firebase Authentication.';return e?.message||'Operação não concluída. Tente novamente.'}
function online(){if(!navigator.onLine)throw Error('Conecte-se à internet. Registro e fiscalização exigem servidor.')}
function requireSession(){online();if(!currentUser||auth.currentUser?.uid!==currentUser.uid||!permission(role,mode))throw Error('Sessão não autorizada. Entre novamente.');return currentUser.uid}
function clearResult(){record=null;anchor=null;fiscalChecked=null;lastStatus=null;if($('receipt'))$('receipt').hidden=true;if($('lookupResult'))$('lookupResult').hidden=true;if($('arrivalPanel'))$('arrivalPanel').hidden=false;if($('lookupPanel'))$('lookupPanel').hidden=false;if(mode==='driver')clearGuideTimer()}
function reset(){role=null;enabled=false;clearResult();$('app').hidden=true;if($('roleForm'))$('roleForm').reset();if($('roles'))$('roles').replaceChildren();if($('audit'))$('audit').replaceChildren();if($('plate'))$('plate').value='';adminRows=[];adminAudits=[];adminNames=new Map();reportRows=[];reportAt=0;if($('recordsBody'))$('recordsBody').replaceChildren();if($('agentStats'))$('agentStats').replaceChildren();if($('autoRefresh'))$('autoRefresh').checked=false}
function controls(disabled){for(const el of document.querySelectorAll('#app button, #app input, #app select, #enter'))el.disabled=disabled;if(!disabled&&$('declare'))$('declare').disabled=!record||record.declared!==null||!navigator.onLine;if(!disabled&&$('togglePilot'))$('togglePilot').disabled=role!=='admin'}
async function action(fn){if(busy)return;busy=true;controls(true);const generation=epoch;try{await fn(generation)}catch(e){if(generation===epoch)notice(message(e),'error');console.warn('Zona Azul piloto:',e?.code||e?.message)}finally{busy=false;controls(false)}}
function guard(g){if(g!==epoch||auth.currentUser?.uid!==currentUser?.uid)throw Error('Sessão alterada.')}
function inputPlate(){const p=normalizePlate($('plate').value);$('plate').value=p;if(!testPlate(p))throw Error('Use somente placa de teste: TST0001 ou TST0A01. Não utilize placas reais.');return p}
function asRecord(snap){const d=snap.data();if(!snap.exists()||!d?.inicio?.toMillis)throw Error('Registro não confirmado pelo servidor.');return {plate:d.placa,block:d.quadra,start:d.inicio.toMillis(),declared:d.declaradoEm?.toMillis?.()??null}}
function clockAt(ms){if(!Number.isFinite(ms))throw Error('Horário do servidor indisponível.');anchor={server:ms,mono:performance.now()}}
function now(){return anchor?anchor.server+Math.max(0,performance.now()-anchor.mono):NaN}
async function syncClock(uid,g){
 const r=ref('relogio',uid);
 await setDoc(r,{quando:serverTimestamp()});
 const s=await getDocFromServer(r);guard(g);clockAt(s.data()?.quando?.toMillis());return now();
}
function storageKey(uid){return 'za10-teste-ultima-'+uid}
function remember(uid,plate){try{localStorage.setItem(storageKey(uid),plate)}catch{}}
function remembered(uid){try{const p=localStorage.getItem(storageKey(uid));return testPlate(p)?p:''}catch{return ''}}
function audioEnable(){try{const AC=window.AudioContext||window.webkitAudioContext;if(AC&&!audio)audio=new AC();if(audio?.state==='suspended')audio.resume().catch(()=>{})}catch{}}
function beep(){try{if(audio?.state==='running'){const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=720;g.gain.setValueAtTime(.08,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.28);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+.3)}}catch{}}
function styleStatus(el,label,type){el.textContent=label;el.className='badge '+type}
function fillDetails(r){
 $('arrivalTime').textContent=dateTime(r.start);$('deadline').textContent=dateTime(r.start+LIMIT_MS);$('receiptBlock').textContent=r.block;
 $('declaration').textContent=r.declared!==null?dateTime(r.declared)+' • não verificado':'Não informada';
}
function tick(){
 if(!anchor||$('app').hidden)return;
 const n=now(),fiscal=mode==='fiscal';
 if(!record){if(fiscal&&fiscalChecked!==null&&n-fiscalChecked>=120000)styleStatus($('resultStatus'),'Consulta desatualizada','warn');return}
 const t=timeState(record.start,n);
 if(fiscal&&(!navigator.onLine||fiscalChecked===null||n-fiscalChecked>=120000)){
  $('remaining').textContent='--:--';$('timer').className='timer warn';$('timer').style.setProperty?.('--progress','0');styleStatus($('resultStatus'),'Consulta desatualizada','warn');$('timerHint').textContent='Faça uma nova consulta online; o resultado anterior não é atual.';return
 }
 const kind=t.status==='urgent'?'warn':t.status;const labels={good:'Dentro do prazo de referência',warn:'Menos de 5 minutos',urgent:'Menos de 2 minutos',expired:'Prazo de referência encerrado'};
 $('remaining').textContent=mmss(t.remaining);$('timer').className='timer '+kind;$('timer').style.setProperty?.('--progress',String(t.remaining/LIMIT_MS));
 styleStatus($(fiscal?'resultStatus':'receiptStatus'),labels[t.status],kind);
 $('timerHint').textContent=fiscal?'Estimativa desde a consulta ao servidor; não significa regularidade ou infração.':(!navigator.onLine?'Estimativa offline a partir do registro já confirmado. ': '')+(t.remaining===0?'Prazo de referência encerrado.':'Contagem de treinamento — não substitui cartão.');
 if(!fiscal&&lastStatus!==null&&lastStatus!==t.status)beep();
 lastStatus=t.status;
}
function showDriver(r,uid){record=r;lastStatus=null;remember(uid,r.plate);$('arrivalPanel').hidden=true;$('plate').value=r.plate;$('block').value=r.block;$('receiptPlate').textContent=r.plate;fillDetails(r);$('receipt').hidden=false;$('declare').disabled=busy||r.declared!==null||!navigator.onLine;tick();shareGuideTimer();const params=new URLSearchParams(location.search);$('nearbyLink').href='./?piloto=1'+(params.get('placa')&&/^ZA-[0-9]{3,6}$/.test(params.get('placa'))?'&placa='+encodeURIComponent(params.get('placa')):'&quadra='+encodeURIComponent(r.block));$('receipt').scrollIntoView({block:'start',behavior:'auto'})}
async function recover(uid,p,g,quiet=false){
 const snap=await getDocFromServer(ref('registros',p));guard(g);const r=asRecord(snap);
 if(snap.data().uid!==uid)throw Error('Este registro não pertence à sua conta.');
 await syncClock(uid,g);showDriver(r,uid);if(!quiet)notice('Registro de teste recuperado.','ok')
}
async function activeConfig(){const s=await getDocFromServer(configRef);return s.exists()&&s.data().ativo===true}
async function authorize(user,g){
 currentUser=user;reset();$('logout').hidden=!user;$('login').hidden=!!user;
 if(!user){notice('Entre com a conta autorizada.');return}
 try{
  online();
  if(user.uid===ADMIN)role='admin';else{const s=await getDocFromServer(ref('usuarios',user.uid));guard(g);role=s.exists()&&s.data().ativo===true?s.data().perfil:null}
  guard(g);
  if(!permission(role,mode)){notice('Esta conta não tem permissão para esta área do piloto.','error');return}
  enabled=await activeConfig();guard(g);
  if(mode!=='admin'&&!enabled){notice('Treinamento desativado pela gestão. Solicite ativação à SEMOB.','error');return}
  $('app').hidden=false;notice('Conta autorizada • treinamento restrito.','ok');controls(busy);
  if(mode==='admin'){await loadAdmin(g);return}
  if(mode==='driver'){suggestBlock(g);const p=remembered(user.uid);if(p){$('plate').value=p;try{await recover(user.uid,p,g,true)}catch{/* apenas novo registro manual ou recuperação explícita */}}}
 }catch(e){if(g===epoch){$('app').hidden=true;notice(message(e),'error')}}
}
$('loginForm').onsubmit=e=>{e.preventDefault();action(async()=>{online();await signInWithEmailAndPassword(auth,$('email').value.trim(),$('password').value);$('password').value=''})};
$('logout').onclick=async()=>{try{await signOut(auth)}catch(e){notice(message(e),'error')}};
async function suggestBlock(g){const id=new URLSearchParams(location.search).get('placa');if(!/^ZA-[0-9]{3,6}$/.test(id||''))return;try{const snap=await getDocFromServer(doc(db,'za360_placas','catalogo'));guard(g);const blocks=qrBlocks(JSON.parse(snap.data()?.payload||'null'),id);if(!blocks.length)return;$('quadraHint').hidden=false;$('quadraHint').textContent='Placa '+id+' • '+(blocks.length===1?'sugestão: Quadra '+blocks[0]:'quadras de referência: '+blocks.join(', '))+'. Confirme a quadra em que estacionou.';if(blocks.length===1&&!$('block').value)$('block').value=blocks[0]}catch{}}
if(mode==='driver'){
 for(const x of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'){const op=document.createElement('option');op.value=x;op.textContent='Quadra '+x;$('block').append(op)}
 const refPlate=new URLSearchParams(location.search).get('placa');if(refPlate&&/^ZA-[0-9]{3,6}$/.test(refPlate))$('nearbyLink').href='./?piloto=1&placa='+encodeURIComponent(refPlate);
 $('nearbyLink').onclick=()=>{if(record&&anchor)shareGuideTimer();};
 $('otherRecord').onclick=()=>{if(busy)return;clearResult();notice('Informe outra placa fictícia ou recupere o registro anterior.');$('arrivalPanel').scrollIntoView({block:'start'});$('plate').focus?.()};
 $('sound').onclick=()=>{audioEnable();beep();notice('Avisos sonoros solicitados. Dependem do navegador e da página aberta.','ok')};
 $('arrivalForm').onsubmit=e=>{e.preventDefault();audioEnable();action(async g=>{
  const uid=requireSession(),p=inputPlate(),quadra=$('block').value;if(!/^[A-Z]$/.test(quadra))throw Error('Selecione a quadra declarada.');
  clearResult();notice('Registrando no servidor…');
  // O set sem merge só pode criar. As regras negam qualquer reinício ou alteração do horário.
  await setDoc(ref('registros',p),{placa:p,uid,quadra,inicio:serverTimestamp(),declaradoEm:null});
  guard(g);remember(uid,p);
  try{await recover(uid,p,g,true);notice('Chegada de teste confirmada pelo servidor.','ok')}
  catch(e){if(g===epoch)notice('Registro enviado; não foi possível confirmar a leitura. Use Recuperar meu registro. Não crie outra chegada.','error')}
 })};
 $('recover').onclick=()=>{audioEnable();action(async g=>{const uid=requireSession(),p=inputPlate();clearResult();await recover(uid,p,g)})};
 $('declare').onclick=()=>action(async g=>{const uid=requireSession();if(!record||record.declared!==null)throw Error('Não há registro disponível para declarar.');const p=record.plate;
  await updateDoc(ref('registros',p),{declaradoEm:serverTimestamp()});guard(g);
  await recover(uid,p,g,true);notice('Declaração de teste registrada. Não constitui comprovante de compra.','ok')
 });
}
if(mode==='fiscal'){
 $('newLookup').onclick=()=>{if(busy)return;clearResult();$('plate').value='';notice('Informe a próxima placa fictícia.');$('lookupPanel').scrollIntoView({block:'start'});$('plate').focus?.()};
 $('repeatLookup').onclick=()=>{if(!busy)$('lookupForm').onsubmit({preventDefault(){}})};
 $('lookupForm').onsubmit=e=>{e.preventDefault();action(async g=>{
  const uid=requireSession(),p=inputPlate();clearResult();notice('Registrando auditoria e consultando…');
  const auditRef=doc(col('auditoria')),grantRef=ref('consultas',uid),batch=writeBatch(db);
  batch.set(auditRef,{uid,placa:p,quando:serverTimestamp()});
  batch.set(grantRef,{placa:p,quando:serverTimestamp(),auditoriaId:auditRef.id});
  await batch.commit();guard(g);
  // A leitura por transação evita reutilizar o timestamp anterior do listener do SDK.
  // A autorização e o registro são lidos na mesma transação, sem nenhuma gravação.
  const {grant,s}=await runTransaction(db,async tx=>{
   const grant=(await tx.get(grantRef)).data();
   if(grant?.auditoriaId!==auditRef.id||grant?.placa!==p)throw Error('Outra consulta foi realizada com esta conta. Consulte novamente.');
   const s=await tx.get(ref('registros',p));
   return {grant,s};
  });guard(g);online();
  fiscalChecked=grant.quando?.toMillis();clockAt(fiscalChecked);
  $('resultPlate').textContent=p;$('checkedAt').textContent='Consulta auditada em '+dateTime(fiscalChecked)+' • horário do servidor.';
  $('resultDetails').hidden=!s.exists();$('lookupResult').hidden=false;$('lookupPanel').hidden=true;
  if(s.exists()){record=asRecord(s);fillDetails(record);$('elapsed').textContent=mmss(Math.max(0,fiscalChecked-record.start),false);tick()}
  else styleStatus($('resultStatus'),'Nenhum registro de teste localizado','');
  notice('Consulta registrada na auditoria.','ok');$('lookupResult').scrollIntoView({block:'start',behavior:'auto'});
 })};
}
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function profileName(r){return r==='fiscal'?'Fiscal':'Motorista de teste'}
function showConfig(on){enabled=on;styleStatus($('pilotState'),on?'Treinamento ativo • restrito':'Treinamento desativado',on?'good':'warn');$('togglePilot').textContent=on?'Desativar treinamento':'Ativar treinamento'}
async function loadAdmin(g){
 const uid=requireSession();if(role!=='admin')throw Error('Acesso administrativo necessário.');
 const [on,users,records,audits]=await Promise.all([activeConfig(),getDocsFromServer(col('usuarios')),getDocsFromServer(query(col('registros'),limit(2000))),getDocsFromServer(query(col('auditoria'),orderBy('quando','desc'),limit(50)))]);guard(g);
 await syncClock(uid,g);showConfig(on);
 adminRows=records.docs.map(asRecord);adminNames=new Map([[ADMIN,'Gestor SEMOB']]);for(const item of users.docs){const u=item.data();adminNames.set(item.id,u.nome||item.id)}
 adminAudits=audits.docs.map(item=>item.data());adminRefreshAt=now();renderDashboard();renderAudit();
 $('roles').replaceChildren();
 for(const s of users.docs){const u=s.data(),r=node('article'),head=node('div',undefined,'row between'),info=node('div'),btn=node('button','Editar','secondary'),active=node('button',u.ativo?'Revogar acesso':'Reativar','secondary');btn.type=active.type='button';info.append(node('strong',u.nome),node('p',profileName(u.perfil)+' • '+(u.ativo?'Ativo':'Inativo'),'muted tiny'),node('small','UID: '+s.id));btn.onclick=()=>{$('roleUid').value=s.id;$('roleName').value=u.nome;$('roleType').value=u.perfil;$('roleForm').scrollIntoView({block:'start'})};
 active.onclick=()=>action(async g=>{requireSession();await setDoc(ref('usuarios',s.id),{nome:u.nome,perfil:u.perfil,ativo:!u.ativo,atualizadoEm:serverTimestamp(),atualizadoPor:uid});guard(g);await loadAdmin(g);notice(u.ativo?'Acesso revogado.':'Acesso reativado.','ok')});head.append(info,btn,active);r.append(head);$('roles').append(r)}
 if(!users.size)$('roles').append(node('p','Nenhuma conta adicional cadastrada. A conta gestora pode testar as duas áreas.','muted'));

}
function bars(id,counts,label,empty){const el=$(id);el.replaceChildren();const max=Math.max(1,...Object.values(counts));for(const [key,n] of Object.entries(counts).sort(([a],[b])=>a.localeCompare(b))){const row=node('div',undefined,'bar-row'),bar=node('span');bar.style.width=Math.round(n/max*100)+'%';row.append(node('span',label(key)),bar,node('strong',String(n)));el.append(row)}if(!el.children.length)el.append(node('p',empty,'muted'))}
function renderDashboard(){if(mode!=='admin'||role!=='admin'||!anchor||$('app').hidden)return;const time=now(),st=zoneStats(adminRows,time);for(const [id,n] of [['countAll',st.total],['countActive',st.active],['countExpired',st.expired],['countDeclared',st.declared]])$(id).textContent=String(n);$('statsAsOf').textContent='Dados consultados em '+dateTime(adminRefreshAt)+(st.total===2000?' • amostra limitada a 2.000 registros':' • treinamento')+(!navigator.onLine?' • offline: sem atualização':'');bars('blockStats',st.blocks,q=>'Quadra '+q,'Nenhum registro de treinamento ainda.');bars('hourStats',hourCounts(adminRows),h=>h+'h','Nenhuma chegada registrada.');renderReport()}
function agentName(uid){return adminNames.get(uid)||'Conta '+uid}
function renderAudit(){const counts=new Map();$('audit').replaceChildren();for(const r of adminAudits){counts.set(r.uid,(counts.get(r.uid)||0)+1);const el=node('article');el.append(node('strong',r.placa),node('p','Consulta em '+dateTime(r.quando.toMillis())+' • '+agentName(r.uid),'muted tiny'),node('small','UID: '+r.uid));$('audit').append(el)}if(!adminAudits.length)$('audit').append(node('p','Nenhuma consulta auditada.','muted'));$('agentStats').replaceChildren();for(const [uid,n] of [...counts].sort((a,b)=>b[1]-a[1]))$('agentStats').append(node('article',agentName(uid)+' • '+n+' consulta(s)'));if(!counts.size)$('agentStats').append(node('p','Nenhuma consulta no histórico recente.','muted'))}
const filterIds=['filterFrom','filterTo','filterPlate','filterBlock','filterStatus'];
function filterValues(){return Object.fromEntries(['from','to','plate','block','status'].map((k,i)=>[k,$(filterIds[i]).value]))}
function reportCells(r,at){return [r.plate,r.block,dateTime(r.start),dateTime(r.start+LIMIT_MS),timeState(r.start,at).remaining>0?'No prazo':'Prazo encerrado',r.declared===null?'Não informada':dateTime(r.declared)+' (não verificada)']}
function renderReport(){if(role!=='admin'||!anchor)return;reportAt=now();const f=filterValues();reportRows=filterRecords(adminRows,f,reportAt);$('reportMeta').textContent='SEMOB • Zona Azul 360 • TREINAMENTO — '+dateTime(reportAt)+' | Base consultada em '+dateTime(adminRefreshAt)+' | Até 2.000 registros carregados; relatório limitado à seleção atual.';$('recordCount').textContent=reportRows.length+' de '+adminRows.length+' registros • '+(f.from||'Início')+' a '+(f.to||'fim')+' • '+(f.block?'Quadra '+f.block:'Todas as quadras')+(f.plate?' • placa: '+f.plate:'')+(f.status?' • situação: '+f.status:'');$('recordsBody').replaceChildren();for(const r of reportRows){const tr=node('tr');for(const v of reportCells(r,reportAt))tr.append(node('td',v));$('recordsBody').append(tr)}$('noRecords').hidden=reportRows.length!==0}
function exportBook(){if(role!=='admin'||!anchor)return;renderReport();const headers=['Placa de teste','Quadra','Chegada','Prazo de referência','Situação','Cartão declarado'];const bytes=makeWorkbook([{name:'Registros',rows:[['SEMOB - Zona Azul 360 - TREINAMENTO'],[$('reportMeta').textContent],[$('recordCount').textContent],headers,...reportRows.map(r=>reportCells(r,reportAt))]},{name:'Auditoria recente',rows:[['Últimas 50 consultas, independente dos filtros de registros'],['Placa de teste','Horário','Agente','UID'],...adminAudits.map(r=>[r.placa,dateTime(r.quando.toMillis()),agentName(r.uid),r.uid])]}]);const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=node('a');a.href=url;a.download='ZonaAzul360-treinamento-'+localDay(reportAt)+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
if(mode==='admin'){
 for(const q of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'){const op=node('option','Quadra '+q);op.value=q;$('filterBlock').append(op)}
 for(const id of filterIds)$(id).oninput=renderReport;
 $('clearFilters').onclick=()=>{for(const id of filterIds)$(id).value='';renderReport()};
 $('exportExcel').onclick=()=>{if(!busy&&role==='admin')exportBook()};
 $('exportPdf').onclick=()=>{if(!busy&&role==='admin'){renderReport();window.print()}};
 setInterval(()=>{if(role==='admin'&&anchor&&document.visibilityState==='visible'&&!busy&&!$('app').hidden){renderDashboard();if($('autoRefresh').checked&&navigator.onLine&&now()-adminRefreshAt>=60000)action(async g=>{await loadAdmin(g);notice('Painel atualizado automaticamente.','ok')})}},10000);
 $('refresh').onclick=()=>action(async g=>{await loadAdmin(g);notice('Painel atualizado.','ok')});
 $('togglePilot').onclick=()=>action(async g=>{const uid=requireSession();if(role!=='admin')throw Error('Acesso administrativo necessário.');const next=!(await activeConfig());if(next&&!window.confirm('Ativar somente o treinamento restrito às contas autorizadas e placas fictícias TST?'))return;
  await setDoc(configRef,{ativo:next,atualizadoEm:serverTimestamp(),atualizadoPor:uid});guard(g);await loadAdmin(g);notice(next?'Treinamento restrito ativado.':'Treinamento desativado.','ok')
 });
 $('roleForm').onsubmit=e=>{e.preventDefault();action(async g=>{const uid=requireSession(),u=$('roleUid').value.trim(),nome=$('roleName').value.trim(),perfil=$('roleType').value;
  if(role!=='admin'||u===ADMIN||!/^[A-Za-z0-9_-]{1,128}$/.test(u)||!nome||nome.length>100||!['fiscal','motorista-teste'].includes(perfil))throw Error('Confira o UID, nome e perfil. Não altere a conta gestora.');
  await setDoc(ref('usuarios',u),{nome,perfil,ativo:true,atualizadoEm:serverTimestamp(),atualizadoPor:uid});guard(g);$('roleForm').reset();await loadAdmin(g);notice('Permissão salva. O UID deve corresponder à conta criada em Authentication.','ok')
 })};
 $('clearRole').onclick=()=>$('roleForm').reset();
}
window.addEventListener('offline',()=>{if(mode==='fiscal'){clearResult();notice('Sem conexão: a fiscalização exige nova consulta ao servidor.','error')}else if(mode==='driver'){notice('Sem conexão: somente a contagem do registro já confirmado pode continuar.','error');if($('declare'))$('declare').disabled=true;tick()}else notice('Sem conexão. Não execute alterações até reconectar.','error')});
window.addEventListener('online',()=>{if(mode==='driver'&&record&&!busy&&currentUser)action(async g=>{await recover(requireSession(),record.plate,g,true);notice('Registro atualizado no servidor.','ok')});else notice('Conexão restabelecida. Atualize ou faça uma nova consulta.')});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;tick();if(mode==='driver'&&record&&!busy&&navigator.onLine)action(async g=>{await recover(requireSession(),record.plate,g,true)})});
setInterval(tick,500);
try{await setPersistence(auth,browserSessionPersistence);onAuthStateChanged(auth,u=>{const g=++epoch;authorize(u,g)})}catch(e){notice(message(e),'error');$('login').hidden=true}

