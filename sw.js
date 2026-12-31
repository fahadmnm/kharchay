// Keeps the app's own files on the phone so it opens offline. Never stores Google data.
const CACHE = 'kharchay-2';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'core.js', 'banks.js', 'icons.js', 'defaults.js', 'figtree.woff2', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kharchay-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && !new URL(e.request.url).search) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    net.catch(() => {});
    // newest version if it comes quickly, else the copy on the phone
    return Promise.race([net.then(r => r.ok ? r : hit, () => hit), new Promise(k => setTimeout(k, 2500, hit))]);
  })());
});
