import assert from 'node:assert/strict';
import {normalizePlate,testPlate,permission,timeState,mmss,zoneStats,LIMIT_MS,localDay,localHour,filterRecords,hourCounts,qrBlocks,makeWorkbook} from '../../zona-azul/piloto10-core.mjs';
assert.equal(normalizePlate(' tst-0a01 '),'TST0A01');
for(const p of ['TST0001','TST0A01','tst-9z99'])assert(testPlate(p));
for(const p of ['ABC1234','TST000','TST0A011','TSTAA11','TST/1234','TST0Ä01'])assert(!testPlate(p));
assert(permission('admin','driver')&&permission('admin','fiscal')&&permission('admin','admin'));
assert(permission('fiscal','fiscal')&&!permission('fiscal','driver')&&!permission('fiscal','admin'));
assert(permission('motorista-teste','driver')&&!permission('motorista-teste','fiscal'));assert(!permission(null,'driver'));
const start=1710000000000;
assert.equal(timeState(start,start).remaining,LIMIT_MS);
assert.equal(timeState(start,start+600000).status,'warn');
assert.equal(timeState(start,start+780000).status,'urgent');
assert.equal(timeState(start,start+LIMIT_MS).status,'expired');
assert.equal(timeState(start,start+1000000).remaining,0);
assert.equal(mmss(900000),'15:00');assert.equal(mmss(1),'00:01');assert.equal(mmss(1001,false),'00:01');
assert.deepEqual(zoneStats([{block:'A',start,declared:null},{block:'A',start:start-1000000,declared:1},{block:'Z',start,declared:null}],start),{active:2,expired:1,declared:1,total:3,blocks:{A:2,Z:1}});
console.log('PASS: formatos de teste, perfis, cronômetro, limites e estatísticas.');


const at=Date.parse('2026-12-17T02:55:00Z'),row={plate:'TST0A01',block:'A',start:at,declared:null},rows=[row,{...row,plate:'TST0A02',block:'B',declared:at,start:at+600000}];
assert.equal(localDay(at),'2026-12-16');assert.equal(localHour(at),'23');
assert.deepEqual(hourCounts(rows),{'23':1,'00':1});
assert.equal(filterRecords(rows,{from:'2026-12-17'},at+1000).length,1);
assert.deepEqual(filterRecords(rows,{plate:'tst-0a01',block:'A',status:'expired'},at+900001),[row]);
assert.equal(filterRecords(rows,{status:'declared'},at).length,1);
assert.deepEqual(qrBlocks({placas:[{id:'ZA-001',status:'instalada',lat:1,lng:2,quadras:['B','A','B','BAD']}]},'ZA-001'),['A','B']);
assert.deepEqual(qrBlocks({placas:[{id:'ZA-001',status:'planejada',lat:1,lng:2,quadras:['A']}]},'ZA-001'),[]);
const wb=makeWorkbook([{name:'Registros',rows:[['Placa','Agente'],['TST0A01','=1+2 & <teste>']]}]);
assert.equal(new DataView(wb.buffer).getUint32(0,true),0x04034b50);
assert.match(new TextDecoder().decode(wb),/t="inlineStr"/);
assert.match(new TextDecoder().decode(wb),/=1\+2 &amp; &lt;teste&gt;/);
console.log('PASS: V11 filtros, datas locais, quadras QR e workbook XLSX sem fórmulas.');

// V15: contagens do histórico não confundem tentativas com resultados nem usam o fuso do aparelho.
{
 const {fiscalSnapshot,fiscalSessionStats,filterAudits,auditStats}=await import('../../zona-azul/piloto10-core.mjs');
 const at=Date.parse('2026-12-17T03:30:00Z');
 assert.deepEqual(fiscalSnapshot(null,at),{state:'missing',declared:false});
 assert.deepEqual(fiscalSnapshot({start:at-15*60000,declared:null},at),{state:'expired',declared:false});
 assert.deepEqual(fiscalSnapshot({start:at-60000,declared:at+100},at),{state:'active',declared:false});
 assert.deepEqual(fiscalSessionStats([{state:'active'},{state:'missing'},{state:'expired'},{state:'expired'}]),{total:4,active:1,expired:2,missing:1});
 const rows=[{uid:'a',plate:'TST0A01',at},{uid:'a',plate:'TST0A01',at:at+1000},{uid:'b',plate:'TST0A02',at:at-3600000}];
 assert.equal(filterAudits(rows,{from:'2026-12-17',to:'2026-12-17'}).length,2);
 assert.equal(filterAudits(rows,{agent:'b',plate:'tst-0a02'}).length,1);
 const st=auditStats(rows);assert.equal(st.total,3);assert.equal(st.agents.size,2);assert.equal(st.plates,2);assert.equal(st.repeated,1);assert.equal(st.hours['00'],2);assert.equal(st.hours['23'],1);
 assert.equal(auditStats([]).total,0);
 console.log('PASS: V15 histórico de referência, filtros de auditoria, fuso municipal e indicadores operacionais.');
}
