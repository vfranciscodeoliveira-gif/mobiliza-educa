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
