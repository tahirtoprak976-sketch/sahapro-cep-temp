const cacheName='solo-field-528dac4e9695a000';
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./ekip.svg'].map(path=>new Request(path,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('solo-field-')&&k!==cacheName)await caches.delete(k);
 await self.clients.claim();
})()));
// Only the static assets above. Sessions, reports and API responses are never cached.
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 e.respondWith(caches.open(cacheName).then(async c=>await c.match(e.request)||fetch(e.request)));
});
