const CACHE='zona-azul-v12';
const CORE=['./index.html','./app.js?v=12','./pontos.json?v=6','./qr.svg','./placas.json?v=6','./manifest.webmanifest'];
function boundedFetch(request,ms){const ctrl=new AbortController();let timer;return Promise.race([(async()=>{const r=await fetch(request,{cache:'no-store',signal:ctrl.signal});await r.clone().arrayBuffer();return r})(),new Promise((_,reject)=>{timer=setTimeout(()=>{ctrl.abort();reject(Error('rede lenta'))},ms)})]).finally(()=>clearTimeout(timer))}
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 const base=new URL('./index.html',self.registration.scope),r=await boundedFetch(base.href,6000);if(!r.ok)throw Error('Guia indisponível');await c.put(base.href,r);
 // O guia é autossuficiente; ativos opcionais não impedem sua instalação.
 await Promise.allSettled(CORE.slice(1).map(async url=>{const u=new URL(url,self.registration.scope).href,r=await boundedFetch(u,3500);if(r.ok)await c.put(u,r)}));
 await self.skipWaiting()
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('zona-azul-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url),scope=new URL(self.registration.scope);
 if(e.request.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(scope.pathname))return;
 const rel=u.pathname.slice(scope.pathname.length);
 if(!['','index.html','app.js','pontos.json','placas.json','qr.svg','manifest.webmanifest'].includes(rel))return;
 const nav=e.request.mode==='navigate',fallback=nav?new URL('./index.html',scope).href:new URL('./'+rel,scope).href;
 const outcome=(async()=>{const c=await caches.open(CACHE);
  if(!nav){const hit=await c.match(e.request);if(hit)return {response:hit}}
  try{const r=await boundedFetch(e.request,nav?2800:2500);if(!r.ok)throw Error('rede');return {response:r,copy:r.clone(),key:nav?fallback:e.request,cache:c}}
  catch{return {response:await c.match(e.request)||await c.match(fallback,{ignoreSearch:!nav})||Response.error()}}
 })();
 e.respondWith(outcome.then(o=>o.response));
 e.waitUntil(outcome.then(o=>o.copy?o.cache.put(o.key,o.copy):undefined).catch(()=>{}))
});


