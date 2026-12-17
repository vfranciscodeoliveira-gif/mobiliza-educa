// Funções puras compartilhadas pela interface e pelos testes.
export const ADMIN='7q5Yr7bR2Fdsrq2NrDVOO0yL0eo1';
export const LIMIT_MS=15*60*1000;
export function normalizePlate(value){return String(value??'').toUpperCase().replace(/[-\s]/g,'')}
export function testPlate(value){return /^TST[0-9](?:[0-9]|[A-Z])[0-9]{2}$/.test(normalizePlate(value))}
export function permission(role,mode){return role==='admin'||(role==='motorista-teste'&&mode==='driver')||(role==='fiscal'&&mode==='fiscal')}
export function timeState(start,now){const elapsed=Math.max(0,now-start),remaining=Math.max(0,LIMIT_MS-elapsed);return {elapsed,remaining,status:remaining===0?'expired':remaining<=120000?'urgent':remaining<=300000?'warn':'good',deadline:start+LIMIT_MS}}
export function mmss(ms,roundUp=true){const sec=Math.max(0,(roundUp?Math.ceil:Math.floor)(ms/1000));return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')}
export function dateTime(ms){return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'medium'}).format(new Date(ms))}
export function zoneStats(rows,now){const blocks={};let active=0,expired=0,declared=0;for(const r of rows){if(timeState(r.start,now).remaining>0)active++;else expired++;if(r.declared!==null)declared++;blocks[r.block]=(blocks[r.block]||0)+1}return {active,expired,declared,total:rows.length,blocks}}


// V11: datas civis no fuso do município e filtros de relatórios.
export function localDay(ms){const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ms));const get=k=>p.find(x=>x.type===k)?.value;return get('year')+'-'+get('month')+'-'+get('day')}
export function localHour(ms){return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(new Date(ms))}
export function filterRecords(rows,filter,now){const q=normalizePlate(filter.plate||'');return rows.filter(r=>{const day=localDay(r.start),active=timeState(r.start,now).remaining>0;return (!filter.from||day>=filter.from)&&(!filter.to||day<=filter.to)&&(!q||r.plate.includes(q))&&(!filter.block||r.block===filter.block)&&(!filter.status||(filter.status==='active'&&active)||(filter.status==='expired'&&!active)||(filter.status==='declared'&&r.declared!==null)||(filter.status==='undeclared'&&r.declared===null))}).sort((a,b)=>b.start-a.start)}
export function hourCounts(rows){const hours={};for(const r of rows){const h=localHour(r.start);hours[h]=(hours[h]||0)+1}return hours}
export function qrBlocks(plateCatalog,id){const p=plateCatalog?.placas?.find(x=>x.id===id&&x.status==='instalada'&&Number.isFinite(x.lat)&&Number.isFinite(x.lng));return p&&Array.isArray(p.quadras)?[...new Set(p.quadras.filter(q=>typeof q==='string'&&/^[A-Z]$/.test(q)))].sort():[]}
/* Small dependency-free OOXML workbook. Every value is an inline string, never a formula. */
const escXml=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function zipStore(files){
 const encoder=new TextEncoder(),parts=[],central=[];let offset=0,centralSize=0;
 const crc=b=>{let c=0xffffffff;for(const v of b){c^=v;for(let i=0;i<8;i++)c=(c>>>1)^(0xedb88320&-(c&1))}return (c^0xffffffff)>>>0};
 const hdr=(n,fn)=>{const b=new Uint8Array(n),d=new DataView(b.buffer);fn((i,x)=>d.setUint16(i,x,true),(i,x)=>d.setUint32(i,x,true));return b};
 for(const [name,contents] of Object.entries(files)){const n=encoder.encode(name),b=encoder.encode(contents),sum=crc(b);
  const local=hdr(30,(u,w)=>{w(0,0x04034b50);u(4,20);u(6,0x800);u(12,33);w(14,sum);w(18,b.length);w(22,b.length);u(26,n.length)});
  const c=hdr(46,(u,w)=>{w(0,0x02014b50);u(4,20);u(6,20);u(8,0x800);u(14,33);w(16,sum);w(20,b.length);w(24,b.length);u(28,n.length);w(42,offset)});
  parts.push(local,n,b);central.push(c,n);offset+=local.length+n.length+b.length;centralSize+=c.length+n.length;
 }
 const end=hdr(22,(u,w)=>{w(0,0x06054b50);u(8,Object.keys(files).length);u(10,Object.keys(files).length);w(12,centralSize);w(16,offset)});
 const all=[...parts,...central,end],out=new Uint8Array(all.reduce((s,x)=>s+x.length,0));let at=0;for(const x of all){out.set(x,at);at+=x.length}return out;
}
export function makeWorkbook(sheets){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pr='http://schemas.openxmlformats.org/package/2006/relationships',ct='http://schemas.openxmlformats.org/package/2006/content-types';
 const files={'[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="'+ct+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>',
 '_rels/.rels':'<Relationships xmlns="'+pr+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+escXml(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+pr+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>'};
 sheets.forEach((s,i)=>{const col=j=>{let k=j+1,a='';while(k){k--;a=String.fromCharCode(65+k%26)+a;k=Math.floor(k/26)}return a};files['xl/worksheets/sheet'+(i+1)+'.xml']='<worksheet xmlns="'+ns+'"><sheetData>'+s.rows.map((r,n)=>'<row r="'+(n+1)+'">'+r.map((v,j)=>'<c r="'+col(j)+(n+1)+'" t="inlineStr"><is><t xml:space="preserve">'+escXml(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>'});
 return zipStore(files);
}


// V12: leitura conservadora de cartões fictícios, sem corrigir letras ou dígitos.
export function ocrTestPlate(text){
 const matches=new Set();
 for(const m of String(text??'').toUpperCase().matchAll(/(?:^|[^A-Z0-9])(TST[ \t-]*[0-9][ \t-]*[A-Z0-9][ \t-]*[0-9][ \t-]*[0-9])(?=$|[^A-Z0-9])/g)){
  const p=normalizePlate(m[1]);if(testPlate(p))matches.add(p);
 }
 return matches.size===1?[...matches][0]:'';
}
export function brDate(value){
 const s=String(value??'').trim();if(!s)return '';
 const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);if(!m)return null;
 const [,d,mon,y]=m,iso=y+'-'+mon+'-'+d,dt=new Date(iso+'T00:00:00Z');
 return y>='1900'&&Number.isFinite(dt.getTime())&&dt.toISOString().slice(0,10)===iso?iso:null;
}
export function displayDay(iso){return iso?iso.split('-').reverse().join('/'):''}
export function nearestSign(catalog,coords){
 const {latitude:lat,longitude:lng,accuracy}=coords||{};
 if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180||!Number.isFinite(accuracy)||accuracy<0||accuracy>50)return null;
 const rad=Math.PI/180;
 const candidates=(Array.isArray(catalog?.placas)?catalog.placas:[]).filter(p=>p&&/^ZA-[0-9]{3,6}$/.test(p.id)&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180&&qrBlocks(catalog,p.id).length).map(p=>{
  const a=Math.sin((p.lat-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(p.lat*rad)*Math.sin((p.lng-lng)*rad/2)**2;
  return {id:p.id,distance:6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a)))),blocks:qrBlocks(catalog,p.id)};
 }).sort((a,b)=>a.distance-b.distance);
 const first=candidates[0];if(!first||first.distance+accuracy>100)return null;
 // Não escolha automaticamente entre referências indistinguíveis pela precisão do GPS.
 const ambiguous=candidates.filter(p=>p.distance<=first.distance+2*accuracy);
 const blocks=[...new Set(ambiguous.flatMap(p=>p.blocks))].sort();
 return {id:first.id,distance:Math.round(first.distance),accuracy:Math.round(accuracy),blocks,ambiguous:ambiguous.length>1};
}
export function filterAccounts(rows,search,profile,state){
 const q=String(search??'').trim().toLocaleLowerCase('pt-BR');
 return rows.filter(r=>(!q||[r.nome,r.id].some(v=>String(v??'').toLocaleLowerCase('pt-BR').includes(q)))&&(!profile||r.perfil===profile)&&(!state||(state==='active'?r.ativo===true:r.ativo!==true)));
}

// V15: indicadores limitados à amostra carregada; nunca inferem infração.
export function fiscalSnapshot(record,at){
 if(!record)return {state:'missing',declared:false};
 return {state:timeState(record.start,at).remaining>0?'active':'expired',declared:record.declared!==null&&record.declared<=at};
}
export function fiscalSessionStats(rows){
 const count={total:rows.length,active:0,expired:0,missing:0};
 for(const row of rows)if(['active','expired','missing'].includes(row.state))count[row.state]++;
 return count;
}
export function filterAudits(rows,filter){
 const plate=normalizePlate(filter.plate||'');
 return rows.filter(r=>{
  const day=localDay(r.at);
  return (!filter.agent||r.uid===filter.agent)&&(!plate||r.plate.includes(plate))&&(!filter.from||day>=filter.from)&&(!filter.to||day<=filter.to)
 }).sort((a,b)=>b.at-a.at);
}
export function auditStats(rows){
 const agents=new Map(),plates=new Set(),hours={};
 for(const r of rows){agents.set(r.uid,(agents.get(r.uid)||0)+1);plates.add(r.plate);const hour=localHour(r.at);hours[hour]=(hours[hour]||0)+1}
 return {total:rows.length,agents,plates:plates.size,repeated:rows.length-plates.size,hours};
}
