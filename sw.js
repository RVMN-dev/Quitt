/* App auch ohne Netz starten: erst Netz, sonst Zwischenspeicher */
const CACHE='quitt-v24';
const FILES=['./','index.html','manifest.webmanifest','quitt-180.png','quitt-512.png','firebase-app-compat.js','firebase-firestore-compat.js'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  const mine=u.origin===location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if(e.request.method!=='GET'||!mine)return;
  e.respondWith(fetch(e.request).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return res;}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});

/* Benachrichtigungen */
self.addEventListener('push',e=>{
  let d={};try{d=e.data.json();}catch{d={t:'Quitt',x:e.data?e.data.text():''};}
  e.waitUntil(self.registration.showNotification(d.t||'Quitt',{body:d.x||'',icon:'quitt-180.png',badge:'quitt-180.png',tag:d.k||undefined,data:d.z||{}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();const z=e.notification.data||{};
  e.waitUntil((async()=>{
    const l=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    if(l[0]){await l[0].focus().catch(()=>{});l[0].postMessage({ziel:z});return;}
    await self.clients.openWindow('./?ziel='+encodeURIComponent(JSON.stringify(z)));
  })());
});
