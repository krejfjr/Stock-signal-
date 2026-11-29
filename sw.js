// Offline support: the app opens instantly from its saved copy, then refreshes in the background.
const C='signal-v1';
const base=self.location.pathname.replace(/sw\.js$/,'');
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll([base+'index.html',base+'score.js',base+'manifest.json',base+'icon-192.png']).catch(()=>{})))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;const u=new URL(req.url);
  const data=u.hostname==='raw.githubusercontent.com'||(u.origin===self.location.origin&&u.pathname.startsWith(base+'data/'));
  const shell=u.origin===self.location.origin&&!data;
  if(!data&&!shell)return; // live prices, charts and fonts always come from the network
  if(shell&&u.search.includes('v='))return; // version checks skip the cache
  let path=u.pathname;if(path.endsWith('/'))path+='index.html';
  const key=new Request(u.origin+path);
  e.respondWith((async()=>{
    const c=await caches.open(C),cached=await c.match(key);
    const net=fetch(req).then(r=>{if(r&&r.ok)c.put(key,r.clone());return r});
    if(shell){if(cached){e.waitUntil(net.catch(()=>{}));return cached}return net.catch(()=>Response.error())}
    // data: wait briefly for fresh data, otherwise use the saved copy
    if(cached){e.waitUntil(net.catch(()=>{}));return Promise.race([net.catch(()=>cached),new Promise(r=>setTimeout(()=>r(cached),2500))])}
    return net})())});
