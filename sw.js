const VERSION='mc-v41-period-detail-records-debts-accounts';;
const LIB='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
const XLSX_LIB='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
const FILES=['./','index.html','assistant.js','offline.js','manifest.webmanifest','icon-192.png','icon-512.png',LIB,XLSX_LIB];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('mc-')&&n!==VERSION).map(n=>caches.delete(n))))));
// Solo archivos de la app; las peticiones a Supabase nunca se guardan
self.addEventListener('fetch',e=>{
  const {request}=e,url=request.url.split(/[?#]/)[0];
  const mine=FILES.map(f=>new URL(f,self.registration.scope).href);
  if(request.method!=='GET'||!mine.includes(url))return;
  e.respondWith(caches.open(VERSION).then(async c=>(await c.match(url))||fetch(request)));
});
