const SHELL = 'shell-v1';
const DATA = 'data-v1';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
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

  // app shell: answer from cache at once, refresh in the background
  e.respondWith(caches.open(SHELL).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? await c.match('index.html') : null);
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
