const SHELL = 'shell-v3';
const TILES = 'tiles-v1';
const DATA = 'data-v1';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'map.js', 'lib/leaflet.js', 'lib/leaflet.css'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== DATA && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname.endsWith('basemaps.cartocdn.com')) { e.respondWith(tile(e.request)); return; }
  if (url.origin !== location.origin) return;
  const path = url.pathname.split('/').pop();

  if (path === 'version.json') return; // always network

  if (path === 'data.json') {
    const key = new Request(new URL('data.json', self.registration.scope));
    if (url.searchParams.has('refresh')) {
      // download fresh data and replace the stored copy
      e.respondWith(fetch(key, { cache: 'no-store' }));
      return;
    }
    e.respondWith(caches.open(DATA).then(async c => {
      const hit = await c.match(key);
      if (hit) return hit;
      const r = await fetch(key);
      if (r.ok) c.put(key, r.clone());
      return r;
    }));
    return;
  }

  // app shell: network first (so updates show at once), cache when offline or slow
  e.respondWith(caches.open(SHELL).then(async c => {
    const cached = () => c.match(e.request, { ignoreSearch: true }).then(h => h || (e.request.mode === 'navigate' ? c.match('index.html') : null));
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    const slow = new Promise(ok => setTimeout(ok, 4000)).then(cached);
    try { return await Promise.race([net, slow.then(h => h || net)]); }
    catch (err) { return (await cached()) || Response.error(); }
  }));
});

let puts = 0;
async function tile(req) {
  const c = await caches.open(TILES);
  const hit = await c.match(req.url);
  if (hit) return hit;
  try {
    const r = await fetch(req);
    if (r.ok || r.type === 'opaque') {
      await c.put(req.url, r.clone());
      if (++puts % 200 === 0) { const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 6000))) await c.delete(k); }
    }
    return r;
  } catch (err) {
    return new Response('', { status: 504 });
  }
}
