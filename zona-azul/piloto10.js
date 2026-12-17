import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut,setPersistence,browserSessionPersistence} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,setDoc,updateDoc,serverTimestamp,writeBatch,query,orderBy,limit,runTransaction} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {ADMIN,LIMIT_MS,normalizePlate,testPlate,permission,timeState,mmss,dateTime,zoneStats,localDay,filterRecords,hourCounts,qrBlocks,makeWorkbook,ocrTestPlate,brDate,displayDay,nearestSign,filterAccounts,fiscalSnapshot,fiscalSessionStats,filterAudits,auditStats} from './piloto10-core.mjs?v=15';

const config={apiKey:"AIzaSyDVvDxwl_JepiMgm_AqdC0ZQuO5a_uwMHg",authDomain:"zona-azul-digital.firebaseapp.com",projectId:"zona-azul-digital",storageBucket:"zona-azul-digital.firebasestorage.app",messagingSenderId:"393499153",appId:"1:393499153:web:3211efaa822f5a138d17b0"};
const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app);
const $=id=>document.getElementById(id),mode=document.body.dataset.mode;
const ref=(name,id)=>doc(db,'za10_'+name,id),col=name=>collection(db,'za10_'+name);
const configRef=ref('config','piloto');
let role=null, enabled=false, busy=false, epoch=0, record=null, anchor=null, fiscalChecked=null, lastStatus=null, currentUser=null;
let driverView=0,driverRefresh=null;
let fiscalHistory=[],filteredAudits=[];
let audio=null,adminAccounts=[],adminRows=[],adminAudits=[],adminNames=new Map(),reportRows=[],reportAt=0,adminRefreshAt=0;
const TIMER_KEY='za11-pilot-local-timer';
function clearGuideTimer(){try{sessionStorage.removeItem(TIMER_KEY)}catch{}}
function shareGuideTimer(){try{const remaining=timeState(record.start,now()).remaining,stamp=performance.timeOrigin+performance.now();if(Number.isFinite(stamp))sessionStorage.setItem(TIMER_KEY,JSON.stringify({end:stamp+remaining,created:stamp}));else clearGuideTimer()}catch{}}
function notice(msg,type=''){ $('notice').textContent=msg;$('notice').className='notice '+type }
function message(e){const code=e?.code||'';if(code==='permission-denied'&&mode==='fiscal')return 'Permissão negada: confirme a conta autorizada, o treinamento ativo e a autorização de consulta.';if(code==='permission-denied')return 'Permissão negada: confirme se o piloto está ativo, sua conta autorizada e as regras v10 publicadas. Uma placa já registrada não pode ser renovada.';if(code==='auth/invalid-credential'||code==='auth/wrong-password'||code==='auth/user-not-found'||code==='auth/invalid-login-credentials')return 'E-mail ou senha inválidos.';if(code==='auth/network-request-failed'||code==='unavailable')return 'Sem conexão com o servidor. Nenhum novo registro ou consulta foi confirmado.';if(code==='auth/unauthorized-domain')return 'Este domínio ainda não foi autorizado no Firebase Authentication.';return e?.message||'Operação não concluída. Tente novamente.'}
function online(){if(!navigator.onLine)throw Error('Conecte-se à internet. Registro e fiscalização exigem servidor.')}
function requireSession(){online();if(!currentUser||auth.currentUser?.uid!==currentUser.uid||!permission(role,mode))throw Error('Sessão não autorizada. Entre novamente.');return currentUser.uid}
function clearResult(){driverView++;cancelOcr();record=null;anchor=null;fiscalChecked=null;lastStatus=null;if($('receipt'))$('receipt').hidden=true;if($('lookupResult'))$('lookupResult').hidden=true;if($('arrivalPanel'))$('arrivalPanel').hidden=false;if($('lookupPanel'))$('lookupPanel').hidden=false;if($('fiscalReview'))$('fiscalReview').hidden=true;if($('fiscalFreshness'))$('fiscalFreshness').hidden=true;if(mode==='driver')clearGuideTimer()}
function reset(){role=null;enabled=false;clearResult();$('app').hidden=true;if($('roleForm'))$('roleForm').reset();if($('roles'))$('roles').replaceChildren();if($('audit'))$('audit').replaceChildren();if($('plate'))$('plate').value='';adminAccounts=[];adminRows=[];adminAudits=[];adminNames=new Map();reportRows=[];reportAt=0;if($('recordsBody'))$('recordsBody').replaceChildren();if($('agentStats'))$('agentStats').replaceChildren();if($('autoRefresh'))$('autoRefresh').checked=false;filteredAudits=[];if(mode==='fiscal'){fiscalHistory=[];$('historyFilter').value='';renderFiscalHistory()}}
function controls(disabled){for(const el of document.querySelectorAll('#app button, #app input, #app select, #enter'))el.disabled=disabled;if(!disabled&&$('declare'))$('declare').disabled=!record||record.declared!==null||!navigator.onLine;if(!disabled&&$('togglePilot'))$('togglePilot').disabled=role!=='admin';if(!disabled&&mode==='admin'&&$('filterError')&&!$('filterError').hidden){$('exportExcel').disabled=$('exportPdf').disabled=true}if(!disabled&&mode==='admin'&&$('auditFilterError'))$('exportAudit').disabled=!$('auditFilterError').hidden||filteredAudits.length===0}
async function action(fn){if(busy)return;if(mode==='driver')driverView++;busy=true;controls(true);const generation=epoch;try{await fn(generation)}catch(e){if(generation===epoch){if(mode==='fiscal'&&e?.code==='permission-denied'){clearResult();fiscalHistory=[];renderFiscalHistory()}notice(message(e),'error')}console.warn('Zona Azul piloto:',e?.code||e?.message)}finally{busy=false;controls(false)}}
function guard(g){if(g!==epoch||auth.currentUser?.uid!==currentUser?.uid)throw Error('Sessão alterada.')}
function inputPlate(){const p=normalizePlate($('plate').value);$('plate').value=p;if(!testPlate(p))throw Error('Use somente placa de teste: TST0001 ou TST0A01. Não utilize placas reais.');return p}
function asRecord(snap){const d=snap.data();if(!snap.exists()||!d?.inicio?.toMillis)throw Error('Registro não confirmado pelo servidor.');return {plate:d.placa,block:d.quadra,start:d.inicio.toMillis(),declared:d.declaradoEm?.toMillis?.()??null}}
function clockAt(ms){if(!Number.isFinite(ms))throw Error('Horário do servidor indisponível.');anchor={server:ms,mono:performance.now()}}
function now(){return anchor?anchor.server+Math.max(0,performance.now()-anchor.mono):NaN}
async function syncClock(uid,g,stillCurrent=()=>true){
 const r=ref('relogio',uid);
 await setDoc(r,{quando:serverTimestamp()});
 const s=await getDocFromServer(r);guard(g);if(!stillCurrent())return NaN;clockAt(s.data()?.quando?.toMillis());return now();
}
function storageKey(uid){return 'za10-teste-ultima-'+uid}
function remember(uid,plate){try{localStorage.setItem(storageKey(uid),plate)}catch{}}
function remembered(uid){try{const p=localStorage.getItem(storageKey(uid));return testPlate(p)?p:''}catch{return ''}}
function formKey(uid){return 'za14-teste-formulario-'+uid}
function preferForm(uid,on){try{if(on)sessionStorage.setItem(formKey(uid),'1');else sessionStorage.removeItem(formKey(uid))}catch{}}
function wantsForm(uid){try{return sessionStorage.getItem(formKey(uid))==='1'}catch{return false}}
function refreshLastButton(uid){const p=remembered(uid),b=$('lastRecord');if(b){b.hidden=!p;b.textContent=p?'Ver último registro ('+p+')':'Ver último registro'}}
function openArrival(uid,scroll=true){
 clearResult();preferForm(uid,true);$('plate').value='';$('block').value='';
 const q=new URLSearchParams(location.search);const block=q.get('quadra');
 $('quadraHint').hidden=true;
 if(!q.has('placa')&&/^[A-Z]$/.test(block||'')){$('block').value=block;$('quadraHint').hidden=false;$('quadraHint').textContent='Quadra indicada no guia: '+block+'. Confirme antes de registrar.'}
 $('ocrStatus').textContent='Pronto para ler outro cartão fictício TST.';suggestBlock(epoch);refreshLastButton(uid);
 $('arrivalPanel').scrollIntoView({block:'start',behavior:'auto'});if(scroll)$('plate').focus?.({preventScroll:true})
}
function updateSound(){if(!$('sound'))return;const on=audio?.state==='running';$('sound').textContent=on?'Desativar avisos sonoros':'Ativar avisos sonoros';$('sound').setAttribute?.('aria-pressed',String(on))}
async function toggleSound(){try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Som não disponível');if(!audio){audio=new AC();audio.onstatechange=updateSound}if(audio.state==='running'){await audio.suspend();notice('Avisos sonoros desativados.')}else{await audio.resume();if(audio.state!=='running')throw Error('Som não disponível');beep();notice('Avisos ativos enquanto esta página estiver aberta.','ok')}}catch{notice('Som indisponível neste navegador. A contagem visual continua.','error')}finally{updateSound()}}
function beep(){try{if(audio?.state==='running'){const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=720;g.gain.setValueAtTime(.08,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.28);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+.3)}}catch{}}
function styleStatus(el,label,type){el.textContent=label;el.className='badge '+type}
function fillDetails(r){
 $('arrivalTime').textContent=dateTime(r.start);$('deadline').textContent=dateTime(r.start+LIMIT_MS);$('receiptBlock').textContent=r.block;
 $('declaration').textContent=r.declared!==null?dateTime(r.declared)+' • não verificado':'Não informada';
}
function tick(){
 if(!anchor||$('app').hidden)return;
 const n=now(),fiscal=mode==='fiscal';
 if(fiscal&&fiscalChecked!==null&&n-fiscalChecked>=120000){
  styleStatus($('resultStatus'),'Consulta desatualizada','warn');$('fiscalFreshness').hidden=false;
  $('fiscalFreshness').textContent='Resultado histórico. Atualize esta consulta para verificar novamente no servidor.';
  if(record){$('remaining').textContent='--:--';$('timer').className='timer warn';$('timer').style.setProperty?.('--progress','0');$('timerHint').textContent='Faça nova consulta online; o resultado anterior não é atual.'}
  return
 }
 if(!record)return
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
function showDriver(r,uid){const first=$('receipt').hidden;record=r;lastStatus=null;remember(uid,r.plate);preferForm(uid,false);refreshLastButton(uid);
 const urlParams=new URLSearchParams(location.search);if(urlParams.has('novo')){urlParams.delete('novo');try{window.history?.replaceState(null,'','./estacionar.html'+(urlParams.size?'?'+urlParams.toString():''))}catch{}}
 cancelOcr();$('arrivalPanel').hidden=true;$('plate').value=r.plate;$('block').value=r.block;$('receiptPlate').textContent=r.plate;fillDetails(r);$('receipt').hidden=false;$('declare').disabled=busy||r.declared!==null||!navigator.onLine;tick();shareGuideTimer();const params=new URLSearchParams(location.search);$('nearbyLink').href='./?piloto=1'+(params.get('placa')&&/^ZA-[0-9]{3,6}$/.test(params.get('placa'))?'&placa='+encodeURIComponent(params.get('placa')):'&quadra='+encodeURIComponent(r.block));if(first)$('receipt').scrollIntoView({block:'start',behavior:'auto'})}
async function recover(uid,p,g,quiet=false,kind='manual'){
 const view=driverView,initial=$('plate').value;
 const stillCurrent=()=>g===epoch&&view===driverView&&(kind!=='auto'||(!busy&&!ocrJob&&$('plate').value===initial));
 const snap=await getDocFromServer(ref('registros',p));guard(g);if(!stillCurrent())return false;const r=asRecord(snap);
 if(snap.data().uid!==uid)throw Error('Este registro não pertence à sua conta.');
 await syncClock(uid,g,stillCurrent);if(!stillCurrent())return false;
 if(kind==='auto'&&timeState(r.start,now()).remaining===0){
  openArrival(uid,false);notice('Último registro '+p+' com prazo encerrado. Informe outra placa fictícia ou consulte o último registro.');return false
 }
 showDriver(r,uid);if(!quiet)notice('Registro de teste recuperado.','ok');return true
}
function refreshDriver(){
 if(mode!=='driver'||!record||!anchor||busy||!navigator.onLine||!currentUser||timeState(record.start,now()).remaining===0)return;
 if(driverRefresh?.view===driverView)return;
 const job={view:driverView,g:epoch};driverRefresh=job;
 recover(currentUser.uid,record.plate,epoch,true,'refresh').catch(e=>{if(job.view===driverView&&job.g===epoch)notice(message(e),'error')}).finally(()=>{if(driverRefresh===job)driverRefresh=null});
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
  if(mode==='fiscal'){renderFiscalHistory();return}
  if(mode==='driver'){
   const p=remembered(user.uid);refreshLastButton(user.uid);
   if(new URLSearchParams(location.search).get('novo')==='1'||wantsForm(user.uid)){openArrival(user.uid,false);notice('Informe uma placa fictícia para o novo teste.');return}
   suggestBlock(g);if(p){try{await recover(user.uid,p,g,true,'auto')}catch{/* formulário permanece aberto; recuperação manual disponível */}}
  }
 }catch(e){if(g===epoch){$('app').hidden=true;notice(message(e),'error')}}
}
$('loginForm').onsubmit=e=>{e.preventDefault();action(async()=>{online();await signInWithEmailAndPassword(auth,$('email').value.trim(),$('password').value);$('password').value=''})};
$('logout').onclick=async()=>{try{await signOut(auth)}catch(e){notice(message(e),'error')}};
async function suggestBlock(g){const id=new URLSearchParams(location.search).get('placa');if(!/^ZA-[0-9]{3,6}$/.test(id||''))return;try{const snap=await getDocFromServer(doc(db,'za360_placas','catalogo'));guard(g);const blocks=qrBlocks(JSON.parse(snap.data()?.payload||'null'),id);if(!blocks.length)return;$('quadraHint').hidden=false;$('quadraHint').textContent='Placa '+id+' • '+(blocks.length===1?'sugestão: Quadra '+blocks[0]:'quadras de referência: '+blocks.join(', '))+'. Confirme a quadra em que estacionou.';if(blocks.length===1&&!$('block').value)$('block').value=blocks[0]}catch{}}
// OCR opcional: a foto permanece em uma janela isolada; apenas um TST válido retorna.
let ocrJob=null;
function cancelOcr(msg=''){if(ocrJob){const job=ocrJob;ocrJob=null;clearTimeout(job.timer);window.removeEventListener?.('message',job.handler);job.frame.remove?.();if($('ocrCancel'))$('ocrCancel').hidden=true;if($('ocrOpen'))$('ocrOpen').disabled=false;if($('ocrExample'))$('ocrExample').disabled=false}if(msg&&$('ocrStatus'))$('ocrStatus').textContent=msg}
function startOcr(file,example=false){
 if(!file||!file.type?.startsWith('image/')||file.size>12*1024*1024){$('ocrStatus').textContent='Escolha uma imagem de até 12 MB.';return}
 if(!$('app')||$('app').hidden||busy||!currentUser||!permission(role,mode)||(mode==='driver'&&$('arrivalPanel').hidden)||(mode==='fiscal'&&$('lookupPanel').hidden))return;
 if(mode==='driver')driverView++;
 cancelOcr();const initial=$('plate').value,g=epoch,frame=document.createElement('iframe');frame.hidden=true;frame.referrerPolicy='no-referrer';frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('title','Motor OCR isolado');frame.src='./piloto-ocr.html?v=13';
 $('ocrStatus').textContent='Preparando leitura local…';$('ocrCancel').hidden=false;$('ocrOpen').disabled=true;if($('ocrExample'))$('ocrExample').disabled=true;
 const handler=e=>{
  if(!ocrJob||e.source!==frame.contentWindow||e.origin!=='null'||e.data?.type!=='za12-ocr'||g!==epoch)return;
  const {kind,plate,adjusted}=e.data;
  if(kind==='loading'){$('ocrStatus').textContent='Carregando motor OCR pela internet…';return}
  if(kind==='preparing'){$('ocrStatus').textContent='Preparando e melhorando o contraste da imagem…';return}
  if(/^reading[1-3]$/.test(kind)){$('ocrStatus').textContent='Lendo cartão fictício • tentativa '+kind.slice(-1)+' de 3…';return}
  if(example&&kind==='done'){cancelOcr(plate==='TST0A03'?'Teste digital aprovado: TST0A03. Agora fotografe o cartão na tela do computador. Nenhum registro foi criado.':'Teste digital: leitura divergente; tente novamente ou digite manualmente.');return}
  if(kind==='done'&&typeof plate==='string'&&ocrTestPlate(plate)===plate&&$('plate').value===initial){$('plate').value=plate;cancelOcr(adjusted===true?'Sugestão com ajuste de caracteres semelhantes. Confira letra por letra antes de confirmar.':'Leitura sugerida. Confira os caracteres e confirme manualmente.');if(mode==='fiscal'){$('fiscalReview').hidden=false;$('lookup').scrollIntoView({block:'nearest'});$('lookup').focus?.({preventScroll:true})}else $('plate').focus?.()}
  else cancelOcr(kind==='done'?'O campo foi alterado. Confira ou digite manualmente.':kind==='empty'?'Não reconheceu o cartão. Aproxime a câmera, centralize os caracteres e tente novamente ou digite manualmente.':kind==='multiple'?'Mais de um código TST possível. Fotografe somente um cartão ou digite manualmente.':kind==='image-error'?'Não foi possível abrir a imagem. Tente outra foto ou digite manualmente.':'Leitura indisponível. Confira a internet ou digite manualmente.');
 };
 const timer=setTimeout(()=>cancelOcr('Tempo de leitura excedido. Digite manualmente ou tente novamente.'),90000);
 ocrJob={frame,handler,timer};window.addEventListener('message',handler);
 frame.onload=()=>{frame.onload=null;if(ocrJob?.frame===frame&&g===epoch)frame.contentWindow?.postMessage({type:'za12-ocr-file',file},'*')};
 document.body.append(frame);
}
if(mode==='driver'||mode==='fiscal'){
 $('ocrOpen').onclick=()=>{if(!busy){if(mode==='driver')driverView++;$('ocrFile').click()}};
 $('ocrFile').onchange=()=>{const file=$('ocrFile').files?.[0];$('ocrFile').value='';if(file)startOcr(file)};
 $('ocrExample').onclick=async()=>{
  if(busy||ocrJob||!currentUser||$('app').hidden||!permission(role,mode)||(mode==='driver'&&$('arrivalPanel').hidden)||(mode==='fiscal'&&$('lookupPanel').hidden))return;
  if(mode==='driver')driverView++;
  const g=epoch,view=driverView,button=$('ocrExample');button.disabled=true;$('ocrStatus').textContent='Abrindo cartão fictício de referência…';
  try{const r=await fetch('./piloto-cartao-teste.png?v=13',{cache:'no-store',credentials:'omit'});if(!r.ok)throw Error('imagem');const file=await r.blob();if(g===epoch&&view===driverView&&!ocrJob&&!busy)startOcr(file,true)}
  catch{if(g===epoch&&view===driverView&&!ocrJob)$('ocrStatus').textContent='Não foi possível abrir o cartão digital. Confira a internet.'}
  finally{if(!ocrJob)button.disabled=false}
 };
 $('ocrCancel').onclick=()=>cancelOcr('Leitura cancelada. Digite a placa de teste manualmente.');
}
async function gpsSuggestion(g){
 requireSession();const out=$('quadraHint');out.hidden=false;
 if(!navigator.geolocation){out.textContent='Localização indisponível. Selecione a quadra manualmente.';return}
 out.textContent='Buscando localização e placas instaladas…';
 try{
  const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:10000,maximumAge:0}));
  guard(g);const snap=await getDocFromServer(doc(db,'za360_placas','catalogo'));guard(g);
  const s=nearestSign(JSON.parse(snap.data()?.payload||'null'),position.coords);
  out.textContent=s?'Referência '+s.id+' a cerca de '+s.distance+' m (precisão ±'+s.accuracy+' m). '+(s.ambiguous?'Há referências próximas. ':'')+'Quadra(s): '+s.blocks.join(', ')+'. Confirme e selecione manualmente.':'Sem referência instalada suficientemente próxima ou GPS impreciso. Selecione a quadra manualmente.';
 }catch(e){if(g===epoch)out.textContent='Localização ou catálogo indisponível. Selecione a quadra manualmente.'}
}
if(mode==='driver'){
 $('gpsSuggest').onclick=()=>action(gpsSuggestion);
 for(const x of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'){const op=document.createElement('option');op.value=x;op.textContent='Quadra '+x;$('block').append(op)}
 const prefill=new URLSearchParams(location.search);const q=prefill.get('quadra');if(!prefill.has('placa')&&q&&/^[A-Z]$/.test(q)){$('block').value=q;$('quadraHint').hidden=false;$('quadraHint').textContent='Quadra indicada no guia: '+q+'. Confirme antes de registrar.'}
 const refPlate=new URLSearchParams(location.search).get('placa');if(refPlate&&/^ZA-[0-9]{3,6}$/.test(refPlate))$('nearbyLink').href='./?piloto=1&placa='+encodeURIComponent(refPlate);
 $('nearbyLink').onclick=()=>{if(record&&anchor)shareGuideTimer();};
 $('otherRecord').onclick=()=>{if(busy||!currentUser)return;openArrival(currentUser.uid);notice('Informe outra placa fictícia. O horário do registro anterior foi preservado.')};
 $('lastRecord').onclick=()=>action(async g=>{const uid=requireSession(),p=remembered(uid);if(!p)throw Error('Nenhum registro anterior neste navegador.');clearResult();$('plate').value=p;await recover(uid,p,g)});
 $('plate').oninput=()=>{if(!record)driverView++};
 $('block').onchange=()=>{if(!record)driverView++};
 $('sound').onclick=toggleSound;
 $('arrivalForm').onsubmit=e=>{e.preventDefault();action(async g=>{
  const uid=requireSession(),p=inputPlate(),quadra=$('block').value;if(!/^[A-Z]$/.test(quadra))throw Error('Selecione a quadra declarada.');
  clearResult();notice('Registrando no servidor…');
  // O set sem merge só pode criar. As regras negam qualquer reinício ou alteração do horário.
  await setDoc(ref('registros',p),{placa:p,uid,quadra,inicio:serverTimestamp(),declaradoEm:null});
  guard(g);remember(uid,p);
  try{await recover(uid,p,g,true);notice('Chegada de teste confirmada pelo servidor.','ok')}
  catch(e){if(g===epoch)notice('Registro enviado; não foi possível confirmar a leitura. Use Recuperar meu registro. Não crie outra chegada.','error')}
 })};
 $('recover').onclick=()=>{action(async g=>{const uid=requireSession(),p=inputPlate();clearResult();await recover(uid,p,g)})};
 $('declare').onclick=()=>action(async g=>{const uid=requireSession();if(!record||record.declared!==null)throw Error('Não há registro disponível para declarar.');const p=record.plate;
  await updateDoc(ref('registros',p),{declaradoEm:serverTimestamp()});guard(g);
  await recover(uid,p,g,true);notice('Declaração de teste registrada. Não constitui comprovante de compra.','ok')
 });
}
const fiscalLabels={active:'No prazo na consulta',expired:'Prazo encerrado na consulta',missing:'Sem registro na consulta'};
function openFiscalLookup(plate='',camera=false){
 if(busy||!currentUser||!permission(role,'fiscal')||$('app').hidden)return;
 clearResult();$('plate').value=testPlate(plate)?normalizePlate(plate):'';
 $('ocrStatus').textContent='Fotografe somente um cartão fictício TST ou digite a placa.';
 notice(camera?'Fotografe somente o próximo cartão fictício.':'Confira e informe a placa fictícia para uma nova consulta.');
 $('lookupPanel').scrollIntoView({block:'start',behavior:'auto'});
 if(camera){if(!navigator.onLine){notice('Conecte-se à internet antes de consultar.','error');return}$('ocrFile').click()}
 else $('plate').focus?.({preventScroll:true});
}
function renderFiscalHistory(){
 if(mode!=='fiscal')return;
 const st=fiscalSessionStats(fiscalHistory);
 for(const [id,n] of [['sessionCount',st.total],['sessionActive',st.active],['sessionExpired',st.expired],['sessionMissing',st.missing]])$(id).textContent=String(n);
 const filter=$('historyFilter').value,rows=fiscalHistory.filter(r=>!filter||r.state===filter);
 $('historyCount').textContent=rows.length+' de '+st.total+' consultas concluídas nesta página';
 $('fiscalHistoryRows').replaceChildren();
 for(const item of rows){
  const el=node('article'),info=node('div'),badge=node('span',fiscalLabels[item.state],'badge '+(item.state==='active'?'good':item.state==='expired'?'expired':''));
  info.append(node('strong',item.plate),node('p',dateTime(item.at)+' • horário da auditoria','muted tiny'),badge);if(item.declared)info.append(node('p','Cartão declarado • não verificado','muted tiny'));
  const btn=node('button','Preparar nova consulta','secondary');btn.type='button';btn.onclick=()=>openFiscalLookup(item.plate);
  el.append(info,btn);$('fiscalHistoryRows').append(el)
 }
 if(!rows.length)$('fiscalHistoryRows').append(node('p',st.total?'Nenhuma consulta com este filtro.':'Nenhuma consulta concluída nesta página.','muted'));
}
if(mode==='fiscal'){
 $('newLookup').onclick=()=>openFiscalLookup();
 $('newScan').onclick=()=>openFiscalLookup('',true);
 $('historyToLookup').onclick=()=>openFiscalLookup();
 $('historyFilter').onchange=renderFiscalHistory;
 $('plate').oninput=()=>{$('fiscalReview').hidden=true};
 $('repeatLookup').onclick=()=>{if(!busy)$('lookupForm').onsubmit({preventDefault(){}})};
 $('lookupForm').onsubmit=e=>{e.preventDefault();action(async g=>{
  const uid=requireSession(),p=inputPlate();clearResult();notice('Registrando auditoria e consultando…');
  const auditRef=doc(col('auditoria')),grantRef=ref('consultas',uid),batch=writeBatch(db),sentAt=performance.now();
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
  fiscalChecked=grant.quando?.toMillis();if(!Number.isFinite(fiscalChecked))throw Error('Horário da auditoria indisponível.');
  // A margem do percurso completo é conservadora; não prolonga a janela de referência por latência.
  clockAt(fiscalChecked+Math.max(0,performance.now()-sentAt));
  record=s.exists()?asRecord(s):null;
  $('resultPlate').textContent=p;$('checkedAt').textContent='Consulta auditada em '+dateTime(fiscalChecked)+' • horário do servidor.';
  $('resultDetails').hidden=!record;$('lookupResult').hidden=false;$('lookupPanel').hidden=true;
  $('fiscalOutcome').textContent=record?'Registro de teste localizado. Cartão e quadra são declarações, não comprovantes.':'Nenhum registro de teste foi localizado na consulta. Isso não caracteriza infração.';
  if(record){fillDetails(record);$('elapsed').textContent=mmss(Math.max(0,fiscalChecked-record.start),false)}
  else styleStatus($('resultStatus'),'Nenhum registro de teste localizado','');
  tick();fiscalHistory=[{id:auditRef.id,plate:p,at:fiscalChecked,...fiscalSnapshot(record,fiscalChecked)},...fiscalHistory].slice(0,50);renderFiscalHistory();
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
 adminAudits=audits.docs.map(item=>{const r=item.data();return {uid:r.uid,plate:r.placa,at:r.quando?.toMillis?.()}}).filter(r=>typeof r.uid==='string'&&testPlate(r.plate)&&Number.isFinite(r.at));adminRefreshAt=now();
 adminAccounts=users.docs.map(s=>({id:s.id,...s.data()}));renderDashboard();updateAuditAgents();renderAudit();renderAccounts();
}
function renderAccounts(){
 const rows=filterAccounts(adminAccounts,$('roleSearch').value,$('roleFilter').value,$('roleState').value);
 $('roleCount').textContent=rows.length+' de '+adminAccounts.length+' contas adicionais • '+adminAccounts.filter(u=>u.ativo===true).length+' ativas';
 $('roles').replaceChildren();
 for(const u of rows){const r=node('article'),head=node('div',undefined,'row between'),info=node('div'),btn=node('button','Editar','secondary'),active=node('button',u.ativo?'Revogar acesso':'Reativar','secondary'),status=node('span',u.ativo?'Ativo':'Revogado','badge '+(u.ativo?'good':'expired'));btn.type=active.type='button';info.append(node('strong',u.nome),node('p',profileName(u.perfil),'muted tiny'),status,node('p','UID: '+u.id,'muted tiny'));btn.onclick=()=>{$('roleUid').value=u.id;$('roleName').value=u.nome;$('roleType').value=u.perfil;$('roleForm').scrollIntoView({block:'start'})};
 active.onclick=()=>action(async g=>{const uid=requireSession();if(!window.confirm((u.ativo?'Revogar':'Reativar')+' o acesso de '+u.nome+'?'))return;await setDoc(ref('usuarios',u.id),{nome:u.nome,perfil:u.perfil,ativo:!u.ativo,atualizadoEm:serverTimestamp(),atualizadoPor:uid});guard(g);await loadAdmin(g);notice(u.ativo?'Acesso revogado.':'Acesso reativado.','ok')});head.append(info,btn,active);r.append(head);$('roles').append(r)}
 if(!rows.length)$('roles').append(node('p',adminAccounts.length?'Nenhuma conta corresponde aos filtros.':'Nenhuma conta adicional cadastrada. A conta gestora pode testar as duas áreas.','muted'));
}

function bars(id,counts,label,empty){const el=$(id);el.replaceChildren();const max=Math.max(1,...Object.values(counts));for(const [key,n] of Object.entries(counts).sort(([a],[b])=>a.localeCompare(b))){const row=node('div',undefined,'bar-row'),bar=node('span');bar.style.width=Math.round(n/max*100)+'%';row.append(node('span',label(key)),bar,node('strong',String(n)));el.append(row)}if(!el.children.length)el.append(node('p',empty,'muted'))}
function renderDashboard(){if(mode!=='admin'||role!=='admin'||!anchor||$('app').hidden)return;const time=now(),st=zoneStats(adminRows,time);for(const [id,n] of [['countAll',st.total],['countActive',st.active],['countExpired',st.expired],['countDeclared',st.declared]])$(id).textContent=String(n);$('statsAsOf').textContent='Dados consultados em '+dateTime(adminRefreshAt)+(st.total===2000?' • amostra limitada a 2.000 registros':' • treinamento')+(!navigator.onLine?' • offline: sem atualização':'');bars('blockStats',st.blocks,q=>'Quadra '+q,'Nenhum registro de treinamento ainda.');bars('hourStats',hourCounts(adminRows),h=>h+'h','Nenhuma chegada registrada.');renderReport()}
function agentName(uid){return adminNames.get(uid)||'Conta '+uid}
const auditFilterIds=['auditAgent','auditPlate','auditFrom','auditTo'];
function updateAuditAgents(){
 const el=$('auditAgent'),selected=el.value,ids=new Set([ADMIN,...adminAccounts.filter(a=>a.perfil==='fiscal').map(a=>a.id),...adminAudits.map(a=>a.uid)]);if(selected)ids.add(selected);
 el.replaceChildren();const all=node('option','Todos');all.value='';el.append(all);
 for(const uid of [...ids].sort((a,b)=>agentName(a).localeCompare(agentName(b),'pt-BR'))){const op=node('option',agentName(uid));op.value=uid;el.append(op)}
 el.value=selected;
}
function auditFilters(){return {agent:$('auditAgent').value,plate:$('auditPlate').value,from:brDate($('auditFrom').value),to:brDate($('auditTo').value)}}
function renderAudit(){
 if(role!=='admin'||mode!=='admin'||!anchor)return false;
 const f=auditFilters(),invalid=f.from===null||f.to===null||!!(f.from&&f.to&&f.from>f.to);
 $('auditFilterError').hidden=!invalid;$('auditFilterError').textContent=invalid?'Informe um período válido (DD/MM/AAAA).':'';
 filteredAudits=invalid?[]:filterAudits(adminAudits,f);const st=auditStats(filteredAudits);
 $('auditAsOf').textContent='Base consultada em '+dateTime(adminRefreshAt)+' • '+adminAudits.length+' de até 50 tentativas recentes'+(!navigator.onLine?' • offline: sem atualização':'');
 $('auditScope').textContent=invalid?'Corrija o período para consultar.':st.total+' de '+adminAudits.length+' tentativas • '+(f.agent?agentName(f.agent):'Todas as contas')+' • '+(displayDay(f.from)||'Início')+' a '+(displayDay(f.to)||'fim')+(f.plate?' • placa: '+normalizePlate(f.plate):'');
 for(const [id,n] of [['auditCount',st.total],['auditAgents',st.agents.size],['auditPlates',st.plates],['auditRepeats',st.repeated]])$(id).textContent=String(n);
 $('audit').replaceChildren();$('agentStats').replaceChildren();
 for(const r of filteredAudits){const el=node('article');el.append(node('strong',r.plate),node('p','Tentativa auditada em '+dateTime(r.at)+' • '+agentName(r.uid),'muted tiny'),node('small','UID: '+r.uid));$('audit').append(el)}
 if(!filteredAudits.length)$('audit').append(node('p',invalid?'Período inválido.':'Nenhuma tentativa na seleção.','muted'));
 for(const [uid,n] of [...st.agents].sort((a,b)=>agentName(a[0]).localeCompare(agentName(b[0]),'pt-BR'))){const el=node('article'),btn=node('button','Ver consultas','secondary');btn.type='button';btn.onclick=()=>{$('auditAgent').value=uid;renderAudit()};el.append(node('strong',agentName(uid)+' • '+n+' consulta(s)'),node('p','UID: '+uid,'muted tiny'),btn);$('agentStats').append(el)}
 if(!st.agents.size)$('agentStats').append(node('p','Nenhuma conta na seleção.','muted'));
 bars('auditHours',st.hours,h=>h+'h','Nenhuma tentativa na seleção.');
 $('exportAudit').disabled=busy||invalid||!filteredAudits.length;
 return !invalid
}
const filterIds=['filterFrom','filterTo','filterPlate','filterBlock','filterStatus'];
function filterValues(){const f=Object.fromEntries(['from','to','plate','block','status'].map((k,i)=>[k,$(filterIds[i]).value]));f.from=brDate(f.from);f.to=brDate(f.to);return f}
function dateMask(el){const digits=el.value.replace(/\D/g,'').slice(0,8);el.value=digits.slice(0,2)+(digits.length>2?'/'+digits.slice(2,4):'')+(digits.length>4?'/'+digits.slice(4):'')}
const statusLabels={active:'No prazo',expired:'Prazo encerrado',declared:'Cartão declarado',undeclared:'Cartão não declarado'};
function reportCells(r,at){return [r.plate,r.block,dateTime(r.start),dateTime(r.start+LIMIT_MS),timeState(r.start,at).remaining>0?'No prazo':'Prazo encerrado',r.declared===null?'Não informada':dateTime(r.declared)+' (não verificada)']}
function renderReport(){
 if(role!=='admin'||!anchor)return false;
 reportAt=now();const f=filterValues(),invalid=f.from===null||f.to===null||!!(f.from&&f.to&&f.from>f.to);
 $('filterError').hidden=!invalid;$('filterError').textContent=invalid?'Informe datas válidas (DD/MM/AAAA), com início igual ou anterior ao fim.':'';
 $('exportExcel').disabled=$('exportPdf').disabled=invalid||busy;
 reportRows=invalid?[]:filterRecords(adminRows,f,reportAt);
 $('reportMeta').textContent='SEMOB • Zona Azul 360 • TREINAMENTO — '+dateTime(reportAt)+' | Base consultada em '+dateTime(adminRefreshAt)+' | Até 2.000 registros carregados; relatório limitado à seleção atual.';
 $('recordCount').textContent=invalid?'Corrija o período para consultar.':reportRows.length+' de '+adminRows.length+' registros • '+(displayDay(f.from)||'Início')+' a '+(displayDay(f.to)||'fim')+' • '+(f.block?'Quadra '+f.block:'Todas as quadras')+(f.plate?' • placa: '+f.plate:'')+(f.status?' • situação: '+statusLabels[f.status]:'');
 const st=zoneStats(reportRows,reportAt);$('filteredActive').textContent=String(st.active);$('filteredExpired').textContent=String(st.expired);$('filteredDeclared').textContent=String(st.declared);
 $('recordsBody').replaceChildren();for(const r of reportRows){const tr=node('tr');for(const [i,v] of reportCells(r,reportAt).entries()){const td=node('td');if(i===4){td.className='status-cell';td.append(node('span',v,'badge '+(v==='No prazo'?'good':'expired')))}else td.textContent=v;tr.append(td)}$('recordsBody').append(tr)}$('noRecords').hidden=invalid||reportRows.length!==0;
 return !invalid;
}
function downloadBook(sheets,filename){
 const bytes=makeWorkbook(sheets),url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=node('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function exportBook(){if(role!=='admin'||!anchor||!renderReport())return;downloadBook([{name:'Registros',rows:[['SEMOB - Zona Azul 360 - TREINAMENTO'],[$('reportMeta').textContent],[$('recordCount').textContent],['Placa de teste','Quadra','Chegada','Prazo de referência','Situação','Cartão declarado'],...reportRows.map(r=>reportCells(r,reportAt))]},{name:'Auditoria recente',rows:[['Últimas 50 tentativas, independente dos filtros de registros'],['Placa de teste','Horário','Agente','UID'],...adminAudits.map(r=>[r.plate,dateTime(r.at),agentName(r.uid),r.uid])]}],'ZonaAzul360-treinamento-'+localDay(reportAt)+'.xlsx')}
function exportAuditBook(){if(role!=='admin'||!anchor||!renderAudit()||!filteredAudits.length)return;
 const st=auditStats(filteredAudits);
 downloadBook([{name:'Auditoria filtrada',rows:[['SEMOB - Zona Azul 360 - TREINAMENTO'],[$('auditAsOf').textContent],[$('auditScope').textContent],['Tentativas autorizadas; o resultado da leitura não consta na trilha.'],['Total',st.total,'Contas',st.agents.size,'Placas',st.plates,'Consultas adicionais',st.repeated],['Placa de teste','Horário do servidor','Agente','UID'],...filteredAudits.map(r=>[r.plate,dateTime(r.at),agentName(r.uid),r.uid])]}],'ZonaAzul360-auditoria-treinamento-'+localDay(now())+'.xlsx')
}
if(mode==='admin'){
 for(const q of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'){const op=node('option','Quadra '+q);op.value=q;$('filterBlock').append(op)}
 for(const id of filterIds)$(id).oninput=()=>{if(id==='filterFrom'||id==='filterTo')dateMask($(id));renderReport()};
 for(const id of ['roleSearch','roleFilter','roleState'])$(id).oninput=renderAccounts;
 for(const id of auditFilterIds){$(id).oninput=()=>{if(id==='auditFrom'||id==='auditTo')dateMask($(id));renderAudit()};$(id).onchange=$(id).oninput}
 $('clearAuditFilters').onclick=()=>{for(const id of auditFilterIds)$(id).value='';renderAudit()};
 $('exportAudit').onclick=()=>{if(!busy)exportAuditBook()};
 $('refreshAudit').onclick=()=>action(async g=>{await loadAdmin(g);notice('Auditoria e painel atualizados.','ok')});
 $('clearFilters').onclick=()=>{for(const id of filterIds)$(id).value='';renderReport()};
 $('exportExcel').onclick=()=>{if(!busy&&role==='admin')exportBook()};
 $('exportPdf').onclick=()=>{if(!busy&&role==='admin'&&renderReport())window.print()};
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
window.addEventListener('offline',()=>{if(mode==='fiscal'){clearResult();fiscalHistory=[];renderFiscalHistory();notice('Sem conexão: a fiscalização exige nova consulta ao servidor.','error')}else if(mode==='driver'){notice('Sem conexão: somente a contagem do registro já confirmado pode continuar.','error');if($('declare'))$('declare').disabled=true;tick()}else {notice('Sem conexão. Não execute alterações até reconectar.','error');if(role==='admin')renderAudit()}});
window.addEventListener('online',()=>{if(mode==='driver'&&record){controls(busy);refreshDriver();tick()}else {notice('Conexão restabelecida. Atualize ou faça uma nova consulta.');if(mode==='admin'&&role==='admin')renderAudit()}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;tick();refreshDriver()});
setInterval(tick,500);
try{await setPersistence(auth,browserSessionPersistence);onAuthStateChanged(auth,u=>{const g=++epoch;authorize(u,g)})}catch(e){notice(message(e),'error');$('login').hidden=true}


