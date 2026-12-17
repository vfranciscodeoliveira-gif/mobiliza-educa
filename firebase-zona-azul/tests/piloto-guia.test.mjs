// Simula o script de treinamento do guia sem acesso à rede, Firestore ou dados reais.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const html=await readFile(new URL('../../zona-azul/index.html',import.meta.url),'utf8');
const script=html.match(/<script>(\(function\(\)\{const params=new URLSearchParams\(location\.search\)[\s\S]*?)<\/script>/)?.[1];
assert(script,'script do guia não localizado');
function element(){return {style:{},dataset:{},children:[],hidden:true,textContent:'',classList:{add(){},remove(){}},append(...xs){this.children.push(...xs)},prepend(x){this.children.unshift(x)},setAttribute(){},remove(){this.removed=true}}}
function simulate(search,initial){let clock=50000,storage=initial;const body=element(),main=element(),link=element(),ticks=[],context={URLSearchParams,location:{search},performance:{timeOrigin:1000000,now:()=>clock},sessionStorage:{getItem:()=>storage},document:{body,querySelector:()=>main,getElementById:()=>link,createElement:element},window:{addEventListener(){}},setInterval:f=>ticks.push(f)};vm.runInNewContext(script,context);return {body,link,main,ticks,advance(ms){clock+=ms;ticks[0]?.()},forget(){storage=null;ticks[0]?.()}}}
let source=JSON.stringify({created:1050000,end:1050000+900000});let a=simulate('',source);assert(a.link.hidden);assert.equal(a.body.children.length,0);
a=simulate('?piloto=1',source);assert(!a.link.hidden);const bar=a.body.children[0];assert.equal(bar.children[0].children[0].textContent,'15:00');assert.equal(bar.dataset.state,'good');a.advance(600000);assert.equal(bar.dataset.state,'warn');a.advance(180000);assert.equal(bar.dataset.state,'urgent');a.advance(120000);assert.equal(bar.dataset.state,'expired');a.forget();assert(bar.removed);
a=simulate('?piloto=1&placa=ZA-001',null);assert.match(a.link.href,/placa=ZA-001/);assert.equal(a.body.children.length,0);
a=simulate('?piloto=1',JSON.stringify({created:1050000,end:1050000+900001}));assert.equal(a.body.children.length,0);
console.log('PASS: guia público sem timer, faixa restrita ao modo teste, contagem local, alertas visuais e limpeza da sessão.');
