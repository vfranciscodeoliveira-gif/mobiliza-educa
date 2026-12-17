const $=id=>document.getElementById(id);
const AMOSTRAS=new Set(['TST0001','TST0A02','TST0B03','TST0C04']);
const local=location.protocol==='http:'&&location.hostname==='127.0.0.1';
const normalizar=s=>s.trim().toUpperCase().replace(/[- ]/g,'');
const show=(id,on)=>{$(id).hidden=!on};
let role='motorista',token='',current=null,timer,epoch=0,requesting=false,ocrCancel=null;
function notice(msg,error=false){$('notice').textContent=msg;$('notice').classList.toggle('error',error);show('notice',true)}
async function post(path,payload,tkn=''){
 const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...(tkn?{'Authorization':'Bearer '+tkn}:{})},body:JSON.stringify(payload),cache:'no-store'});
 const data=await res.json();
 if(!res.ok)throw Error(data.message||'Solicitação não concluída.');
 return data;
}
const api=(acao,dados={})=>post('/api/operacao',{acao,dados},token);
function reset(){clearInterval(timer);current=null;show('result',false);show('driver',role==='motorista');show('fiscal',role==='fiscal');show('gestor',role==='gestor')}
async function switchRole(next){
 if(requesting)return;requesting=true;const turn=++epoch;ocrCancel?.();role=next;reset();show('notice',false);
 document.querySelectorAll('[data-role]').forEach(x=>{x.setAttribute('aria-pressed',String(x.dataset.role===role));x.disabled=true});
 try{
  const k='za16-local-'+next;let saved;try{saved=sessionStorage.getItem(k)}catch{}
  const result=await post('/api/sessao',{role:next,token:saved||''});
  if(turn!==epoch)return;
  token=result.token;try{sessionStorage.setItem(k,token)}catch{}
  const state=await api('estado');
  if(!state.ativa&&next!=='gestor')notice('Homologação suspensa.',true);
  if(next==='gestor')await refresh();
 }catch(e){token='';notice(e.message,true)}
 finally{requesting=false;document.querySelectorAll('[data-role]').forEach(x=>x.disabled=false)}
}
const date=t=>t===null||t===undefined?'Não informado':new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
function render(payload){
 if(payload.indisponivel||!payload.registro){notice('Registro não disponível para esta consulta.');return}
 const r=payload.registro;current=payload;clearInterval(timer);
 show('driver',false);show('fiscal',false);show('result',true);show('driverActions',role==='motorista');
 $('resultPlate').textContent=payload.placa;$('start').textContent=date(r.inicio);$('deadline').textContent=date(r.limite);
 $('block').textContent=r.quadra;$('cardTime').textContent=r.cartao===null?'Não informado':date(r.cartao)+' · não verificado';
 $('end').textContent=date(r.encerrado);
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
 $('result').focus({preventScroll:true});$('result').scrollIntoView({behavior:'smooth',block:'start'});
}
async function run(fn){
 if(requesting||!token)return;requesting=true;
 const buttons=[...document.querySelectorAll('button')].filter(b=>!b.disabled);
 buttons.forEach(b=>b.disabled=true);
 try{await fn()}catch(e){notice(e.message,true)}finally{
  buttons.forEach(b=>b.disabled=false);
  if(current){const r=current.registro;$('finish').disabled=r.encerrado!==null;$('declare').disabled=r.cartao!==null||r.encerrado!==null||$('remaining').textContent==='00:00'}
  requesting=false;
 }
}
function readPlate(id){const p=normalizar($(id).value);if(!AMOSTRAS.has(p))throw Error('Utilize exclusivamente uma das amostras indicadas.');return p}
async function refresh(){const data=await api('gestao');$('operationState').textContent=data.ativa?'Homologação ativa':'Homologação suspensa';$('toggle').textContent=data.ativa?'Suspender homologação':'Ativar homologação';$('toggle').dataset.active=String(!!data.ativa);$('countReg').textContent=data.registros;$('countEnd').textContent=data.encerrados;$('countCard').textContent=data.cartoes;$('countAudit').textContent=data.consultas}
function setupOCR(input,plate,confirmation){
 $(input).addEventListener('change',()=>{
  const file=$(input).files?.[0];$(input).value='';if(!file)return;
  if(!file.type.startsWith('image/')||file.size>12*1024*1024){notice('Foto inválida ou maior que 12 MB.',true);return}
  ocrCancel?.();$(confirmation).checked=false;
  const sourceRole=role,frame=document.createElement('iframe');frame.hidden=true;frame.sandbox='allow-scripts';frame.src='./operacao16-ocr.html';
  let timeout;
  const cleanup=()=>{clearTimeout(timeout);window.removeEventListener('message',handler);frame.remove();if(ocrCancel===cleanup)ocrCancel=null};
  const handler=e=>{
   if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.type!=='za16-ocr'||role!==sourceRole)return;
   const {kind,plate:p}=e.data;
   if(kind==='done'&&AMOSTRAS.has(p)){$(plate).value=p;$(confirmation).checked=false;notice('Leitura sugerida. Confira os caracteres e confirme manualmente.');cleanup()}
   else if(['multiple','empty','error','image-error','done'].includes(kind)){notice('Nenhuma amostra única reconhecida. Digite o cartão manualmente.',true);cleanup()}
   else notice('Lendo cartão localmente…');
  };
  ocrCancel=cleanup;window.addEventListener('message',handler);
  frame.addEventListener('load',()=>frame.contentWindow.postMessage({type:'za16-ocr-file',file},'*'),{once:true});
  document.body.append(frame);timeout=setTimeout(()=>{notice('A leitura demorou. Digite a placa manualmente.',true);cleanup()},45000);
  notice('Preparando leitura local…');
 });
}
if(!local){show('blocked',true)}else{
 show('demo',true);
 for(let i=65;i<=90;i++){const o=document.createElement('option');o.value=String.fromCharCode(i);o.textContent='Quadra '+o.value;$('quadra').append(o)}
 document.querySelectorAll('[data-role]').forEach(b=>b.addEventListener('click',()=>switchRole(b.dataset.role)));
 $('driverPlate').addEventListener('input',()=>{$('confirmed').checked=false});$('fiscalPlate').addEventListener('input',()=>{$('fiscalConfirmed').checked=false});
 $('driverForm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{const p=readPlate('driverPlate');if(!$('confirmed').checked)throw Error('Confirme a placa.');const r=await api('registrar',{placa:p,quadra:$('quadra').value,confirmada:true});render(r);if(r.registro)notice(r.existente?'Registro existente recuperado. O prazo não foi reiniciado.':'Chegada de teste confirmada pelo servidor.')})});
 $('recover').addEventListener('click',()=>run(async()=>render(await api('recuperar',{placa:readPlate('driverPlate')}))));
 $('fiscalForm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{if(!$('fiscalConfirmed').checked)throw Error('Confirme a placa.');const r=await api('consultar',{placa:readPlate('fiscalPlate')});render(r);if(r.registro)notice('Consulta auditada pelo servidor.');})});
 $('finish').addEventListener('click',()=>{if(current&&confirm('Encerrar este registro de demonstração? O prazo não poderá ser reiniciado.'))run(async()=>{render(await api('encerrar',{placa:current.placa}));notice('Registro encerrado.')})});
 $('declare').addEventListener('click',()=>{if(current)run(async()=>render(await api('declarar',{placa:current.placa})))});
 $('another').addEventListener('click',()=>{ocrCancel?.();reset();show('notice',false);const id=role==='motorista'?'driverPlate':'fiscalPlate';$(id).value='';$('confirmed').checked=false;$('fiscalConfirmed').checked=false;$(id).focus()});
 $('toggle').addEventListener('click',()=>run(async()=>{await api($('toggle').dataset.active==='true'?'suspender':'ativar');await refresh();notice('Controle atualizado.')}));
 $('refresh').addEventListener('click',()=>run(refresh));
 setupOCR('driverCamera','driverPlate','confirmed');setupOCR('fiscalCamera','fiscalPlate','fiscalConfirmed');switchRole('motorista');
}
