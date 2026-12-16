const CACHE='zona-azul-v6';
const CORE=['./index.html','./app.js?v=6','./pontos.json?v=6','./qr.svg','./placas.json?v=6','./manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(CORE.map(url=>new Request(url,{cache:'reload'})));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('zona-azul-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url),scope=new URL(self.registration.scope);
if(e.request.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(scope.pathname))return;
const rel=u.pathname.slice(scope.pathname.length);
if(!['','index.html','app.js','pontos.json','placas.json','qr.svg','manifest.webmanifest'].includes(rel))return;
e.respondWith((async()=>{const c=await caches.open(CACHE);try{const r=await fetch(e.request,{cache:'no-store'});if(!r.ok)throw Error('rede');if(e.request.mode==='navigate')await c.put('./index.html',r.clone());else await c.put(e.request,r.clone());return r}catch{return await c.match(e.request)||await c.match(e.request.mode==='navigate'?'./index.html':'./'+rel,{ignoreSearch:true})||Response.error()}})())});