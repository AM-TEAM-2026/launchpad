const version='launchpad-pages-BUILD_HASH'
const base=new URL('./',self.location)
const files=['./','index.html','app.js','bookmarks.js','manual.js','model.js','defaults.js','edge-guide.png'].map(f=>new URL(f,base).href)
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(version)
 await cache.addAll(files.map(url=>new Request(url,{cache:'reload'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await Promise.all((await caches.keys()).filter(k=>k.startsWith('launchpad-pages-')&&k!==version).map(k=>caches.delete(k)))
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||!files.includes(event.request.url))return
 event.respondWith((async()=>await (await caches.open(version)).match(event.request)||fetch(event.request))())
})
