import { connect } from './firebase-adapter.js';
const $=id=>document.getElementById(id);
const AMOSTRAS=new Set(['TST0001','TST0A02','TST0B03','TST0C04']);
const normalizar=s=>s.trim().toUpperCase().replace(/[- ]/g,'');
const show=(id,on)=>{$(id).hidden=!on};
let role='nenhum',activeApi=null,current=null,timer,requesting=false,ocrCancel=null,adapter=null,newCycle=null;
function notice(msg,error=false){$('notice').textContent=msg;$('notice').classList.toggle('error',error);show('notice',true)}
const api=(acao,dados={})=>{if(!activeApi)throw Error('Entre primeiro.');return activeApi(acao,dados)};
function reset(){
 clearInterval(timer);current=null;newCycle=null;ocrCancel?.();show('result',false);show('login',false);$('resultPlate').textContent='';
 show('driver',role==='motorista');show('fiscal',role==='fiscal');show('gestor',role==='gestor');
 $('driverHeading').textContent='Registrar chegada';$('driverPlate').readOnly=false; $('recover').hidden=false;
 $('driverPlate').value='';$('fiscalPlate').value='';$('confirmed').checked=false;$('fiscalConfirmed').checked=false;
 $('enterDriver').setAttribute('aria-pressed',String(role==='motorista'));
 $('enterStaff').setAttribute('aria-pressed',String(role==='fiscal'||role==='gestor'));
}
async function enterDriver(){
 await adapter.leaveStaff();
 role='nenhum';activeApi=null;reset();const next=await adapter.driver();const state=await next('estado');
 if(state.perfil!=='motorista')throw Error('Perfil de motorista não autorizado.');
 activeApi=next;role='motorista';reset();
 notice(state.ativa?'Homologação ativa. Use somente amostras.':'Homologação suspensa. A gestão precisa ativá-la.',!state.ativa);
}
async function enterStaff(email,password){
 role='nenhum';activeApi=null;reset();show('login',true);
 const next=await adapter.staff(email,password);
 const state=await next('estado');
 if(!['fiscal','gestor'].includes(state.perfil)){await adapter.leaveStaff();throw Error('Conta sem autorização ativa.')}
 activeApi=next;role=state.perfil;reset();notice('Conta autorizada: '+role+'.');
 if(role==='gestor')await refresh();else if(!state.ativa)notice('Homologação suspensa.',true);
}
const date=t=>t===null||t===undefined?'Não informado':new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
function render(payload){
 if(payload.indisponivel||!payload.registro){notice('Registro não disponível para esta consulta ou ação.',true);return false}
 const r=payload.registro;current=payload;clearInterval(timer);
 show('driver',false);show('fiscal',false);show('result',true);show('driverActions',role==='motorista');
 $('resultPlate').textContent=payload.placa;$('start').textContent=date(r.inicio);$('deadline').textContent=date(r.limite);
 $('block').textContent=r.quadra;$('cardTime').textContent=r.cartao===null?'Não informado':date(r.cartao)+' · não verificado';
 $('end').textContent=date(r.encerrado);$('exitConfirmed').textContent=date(r.saidaConfirmada);
 show('newParking',role==='motorista'&&r.encerrado!==null&&r.saidaConfirmada!==null);
 show('exitHint',role==='motorista'&&r.encerrado!==null);
 $('exitHint').textContent=r.saidaConfirmada!==null?'Saída confirmada. Registre novamente somente após novo estacionamento.':'Aguarde a confirmação presencial de saída pelo fiscal. Recupere seu registro para atualizar.';
 show('fiscalActions',role==='fiscal'&&r.encerrado!==null&&r.saidaConfirmada===null);
 $('observed').checked=false;
 $('auditTime').textContent=role==='fiscal'?'Consulta auditada às '+date(payload.servidor):'';
 $('finish').disabled=r.encerrado!==null;$('declare').disabled=r.cartao!==null||r.encerrado!==null;
 const base=performance.now();
 const tick=()=>{
  const ms=r.encerrado!==null?0:Math.max(0,r.restante-(performance.now()-base)),s=Math.ceil(ms/1000),expired=ms<=0;
  $('remaining').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
  $('timer').style.setProperty('--progress',(ms/(15*60_000)*100)+'%');
  $('timer').classList.toggle('expired',expired);
  $('status').classList.toggle('expired',expired);
  $('status').textContent=r.encerrado!==null?'Registro encerrado':expired?'Prazo de referência encerrado':'Dentro do prazo de referência';
  if(expired){$('declare').disabled=true;clearInterval(timer)}
 };
 tick();if(r.restante>0&&r.encerrado===null)timer=setInterval(tick,250);
 $('result').focus({preventScroll:true});$('result').scrollIntoView({behavior:'smooth',block:'start'});return true;
}
async function run(fn){
 if(requesting)return;requesting=true;
 const buttons=[...document.querySelectorAll('button')].filter(b=>!b.disabled);
 buttons.forEach(b=>b.disabled=true);
 try{await fn()}catch(e){notice(e.message,true)}finally{
  buttons.forEach(b=>b.disabled=false);
  if(current){const r=current.registro;$('finish').disabled=r.encerrado!==null;$('declare').disabled=r.cartao!==null||r.encerrado!==null||$('remaining').textContent==='00:00'}
  requesting=false;
 }
}
function readPlate(id){const p=normalizar($(id).value);if(!AMOSTRAS.has(p))throw Error('Utilize exclusivamente uma das amostras indicadas.');return p}
async function refresh(){const data=await api('gestao');$('operationState').textContent=data.ativa?'Homologação ativa':'Homologação suspensa';$('toggle').textContent=data.ativa?'Suspender homologação':'Ativar homologação';$('toggle').dataset.active=String(!!data.ativa);$('countReg').textContent=data.registros;$('countEnd').textContent=data.encerrados;$('countCard').textContent=data.cartoes;$('countAudit').textContent=data.consultas;$('countExit').textContent=data.saidasConfirmadas}
function setupOCR(input,plate,confirmation){
 $(input).addEventListener('change',()=>{
  const file=$(input).files?.[0];$(input).value='';if(!file||$(plate).readOnly)return;
  if(!file.type.startsWith('image/')||file.size>12*1024*1024){notice('Foto inválida ou maior que 12 MB.',true);return}
  ocrCancel?.();$(confirmation).checked=false;
  const sourceRole=role,frame=document.createElement('iframe');frame.hidden=true;frame.sandbox='allow-scripts';frame.src='./ocr.html';
  let timeout;
  const cleanup=()=>{clearTimeout(timeout);window.removeEventListener('message',handler);frame.remove();if(ocrCancel===cleanup)ocrCancel=null};
  const handler=e=>{
   if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.type!=='za17-ocr'||role!==sourceRole)return;
   const {kind,plate:p}=e.data;
   if(kind==='done'&&AMOSTRAS.has(p)){$(plate).value=p;$(confirmation).checked=false;notice('Leitura sugerida. Confira os caracteres e confirme manualmente.');cleanup()}
   else if(['multiple','empty','error','image-error','done'].includes(kind)){notice('Nenhuma amostra única reconhecida. Digite o cartão manualmente.',true);cleanup()}
   else notice('Lendo cartão localmente…');
  };
  ocrCancel=cleanup;window.addEventListener('message',handler);
  frame.addEventListener('load',()=>frame.contentWindow.postMessage({type:'za17-ocr-file',file},'*'),{once:true});
  document.body.append(frame);timeout=setTimeout(()=>{notice('A leitura demorou. Digite a placa manualmente.',true);cleanup()},45000);
  notice('Preparando leitura local…');
 });
}
async function start(){
 try{adapter=await connect()}catch(e){$('bootText').textContent='Ambiente indisponível. Abra a URL indicada do emulador. Nenhuma operação foi realizada.';return}
 show('blocked',false);show('demo',true);
 for(let i=65;i<=90;i++){const o=document.createElement('option');o.value=String.fromCharCode(i);o.textContent='Quadra '+o.value;$('quadra').append(o)}
 $('enterDriver').addEventListener('click',()=>run(enterDriver));
 $('enterStaff').addEventListener('click',()=>run(async()=>{await adapter.leaveStaff();activeApi=null;role='nenhum';reset();show('login',true);show('notice',false);$('email').focus()}));
 $('logout').addEventListener('click',()=>run(async()=>{await adapter.leaveStaff();activeApi=null;role='nenhum';reset();show('notice',false)}));
 $('loginForm').addEventListener('submit',e=>{e.preventDefault();const email=$('email').value.trim(),password=$('password').value;$('password').value='';run(async()=>{try{await enterStaff(email,password)}catch(e){notice('Não foi possível entrar. Confira a conta e a autorização.',true);show('login',true)}})});
 $('driverPlate').addEventListener('input',()=>{$('confirmed').checked=false});$('fiscalPlate').addEventListener('input',()=>{$('fiscalConfirmed').checked=false});
 $('driverForm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
   const p=readPlate('driverPlate');if(!$('confirmed').checked)throw Error('Confirme a placa.');
   const payload={placa:p,quadra:$('quadra').value,confirmada:true,...(newCycle?{novo:true,ciclo:newCycle}:{})};
   const r=await api('registrar',payload);
   if(render(r)){newCycle=null;notice(r.existente?'Registro existente recuperado. O prazo não foi reiniciado.':'Chegada de teste confirmada pelo servidor.')}
 })});
 $('recover').addEventListener('click',()=>run(async()=>{render(await api('recuperar',{placa:readPlate('driverPlate')}))}));
 $('fiscalForm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{if(!$('fiscalConfirmed').checked)throw Error('Confirme a placa.');const r=await api('consultar',{placa:readPlate('fiscalPlate')});if(render(r))notice('Consulta auditada pelo servidor.');else if(!r.registro)notice('Nenhum registro encontrado. Consulta auditada.');})});
 $('finish').addEventListener('click',()=>{if(current&&confirm('Encerrar este registro de demonstração? A nova contagem depende de saída confirmada.'))run(async()=>{if(render(await api('encerrar',{placa:current.placa,ciclo:current.registro.ciclo})))notice('Registro encerrado. Aguarde a confirmação de saída.')})});
 $('declare').addEventListener('click',()=>{if(current)run(async()=>render(await api('declarar',{placa:current.placa,ciclo:current.registro.ciclo})))});
 $('confirmExit').addEventListener('click',()=>{if(!current||!$('observed').checked){notice('Confirme a observação presencial de saída.',true);return}run(async()=>{if(render(await api('confirmar-saida',{placa:current.placa,ciclo:current.registro.ciclo,observada:true})))notice('Saída confirmada e auditada. O motorista pode registrar novo estacionamento.')})});
 $('updateRecord').addEventListener('click',()=>{if(current)run(async()=>render(await api('recuperar',{placa:current.placa})))});
 $('newParking').addEventListener('click',()=>{
  if(!current||!current.registro.saidaConfirmada)return;
  const {placa,registro}=current;reset();newCycle=registro.ciclo;$('driverPlate').value=placa;$('driverPlate').readOnly=true;$('driverHeading').textContent='Novo estacionamento';$('recover').hidden=true;$('quadra').value='';$('quadra').focus();notice('Informe a nova quadra e confirme a placa. A saída anterior foi conferida.');
 });
 $('another').addEventListener('click',()=>{reset();show('notice',false);$(role==='motorista'?'driverPlate':'fiscalPlate').focus()});
 $('toggle').addEventListener('click',()=>run(async()=>{await api($('toggle').dataset.active==='true'?'suspender':'ativar');await refresh();notice('Controle atualizado.')}));
 $('refresh').addEventListener('click',()=>run(refresh));
 setupOCR('driverCamera','driverPlate','confirmed');setupOCR('fiscalCamera','fiscalPlate','fiscalConfirmed');
 notice('Selecione Motorista ou Equipe SEMOB.');
}
start();
