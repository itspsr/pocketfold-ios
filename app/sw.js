const cacheName='pocketfold-shell-v0.3.0';
const paths=['./','./index.html','./style.css','./vault.js','./manifest.webmanifest','./icon.png'];
const urls=paths.map(p=>new URL(p,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(urls))));
self.addEventListener('fetch',e=>{
  if(e.request.method==='GET' && urls.includes(e.request.url))
    e.respondWith(caches.open(cacheName).then(async c=>(await c.match(e.request)) || fetch(e.request)));
});
