import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const root=new URL('../../zona-azul/',import.meta.url);
const html=await readFile(new URL('piloto-ocr.html',root),'utf8'),source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const client=await readFile(new URL('piloto10.js',root),'utf8');
assert.match(client,/ocrTestPlate\(plate\)===plate/);assert.match(client,/setAttribute\('sandbox','allow-scripts'\)/);assert.doesNotMatch(client,/allow-same-origin/);
const events=[],parent={postMessage:r=>events.push(r)},context={Blob,parent,window:{addEventListener(){}}};
vm.createContext(context);vm.runInContext(source,context);
function candidates(text){context.input=text;return JSON.parse(vm.runInContext('JSON.stringify([...trainingCandidates(input)])',context))}
for(const [raw,want] of [
 ['TST0A03',[['TST0A03',false]]],
 ['T S T – 0 A 0 3',[]], // travessão não é separador confiável
 ['T S T - 0 A\n0 3',[['TST0A03',false]]],
 ['TSTOA03',[['TST0A03',true]]],
 ['TST0AO3',[['TST0A03',true]]],
 ['T5T0A03',[['TST0A03',true]]],
 ['TST0A0S',[['TST0A05',true]]],
 ['TST0A03 TST0A04',[['TST0A03',false],['TST0A04',false]]],
 ['T5T0A03 TST0A03',[['TST0A03',false]]],
 ['TST0A030',[]],['ATST0A03',[]],['ABC1D23',[]],['7S70A03',[]],['TSTOAOQ',[]],['TSTAAA3',[]],['',[]]
])assert.deepEqual(candidates(raw),want,raw);
// Simula motor WebAssembly, rasterização e ciclo do iframe. Não substitui OCR real em Android.
async function fallback(readings){
 let invoke,terminated=false,closed=false;const posts=[],canvasList=[],params=[],p={postMessage:x=>posts.push(x)};
 const doc={head:{append:s=>s.onload()},createElement(tag){
  if(tag==='script')return {};
  const canvas={width:0,height:0,getContext(){return {fillRect(){},drawImage(){},getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4).fill(240)}},putImageData(){}}}};
  canvasList.push(canvas);return canvas;
 }};
 const c={Blob,parent:p,window:{addEventListener:(n,fn)=>invoke=fn},document:doc,createImageBitmap:async()=>({width:400,height:240,close(){closed=true}}),
 Tesseract:{createWorker:async()=>({setParameters:async x=>params.push(x.tessedit_pageseg_mode),recognize:async()=>({data:{text:readings.shift()??''}}),terminate:async()=>{terminated=true}})}};
 vm.createContext(c);vm.runInContext(source,c);
 await invoke({source:p,data:{type:'za12-ocr-file',file:new Blob(['fictitious'],{type:'image/png'})}});
 assert(terminated&&closed);assert(canvasList.every(x=>x.width===0&&x.height===0));
 return {posts:JSON.parse(JSON.stringify(posts)),params};
}
let r=await fallback(['TSTOA03','TST0A03']);assert.equal(r.posts.at(-1).plate,'TST0A03');assert.equal(r.posts.at(-1).adjusted,false);assert.deepEqual(r.params,['7','11']);
r=await fallback(['TSTOA03','','']);assert.equal(r.posts.at(-1).plate,'TST0A03');assert.equal(r.posts.at(-1).adjusted,true);assert.deepEqual(r.params,['7','11','6']);
r=await fallback(['TSTOA03','TST0A04']);assert.equal(r.posts.at(-1).kind,'multiple');assert.equal(r.posts.at(-1).plate,'');
r=await fallback(['ABC1234','','']);assert.equal(r.posts.at(-1).kind,'empty');assert(!JSON.stringify(r.posts).includes('ABC1234'));
console.log('PASS: caracteres semelhantes, espaços, três tentativas, conflito, descarte de imagem e sem transmissão do texto OCR bruto (simulados).');
