// À chaque version : changer le numéro ici et dans les ?v= de index.html (tests/interface.py le vérifie)
// Garde l'interface disponible hors connexion. Les données et photos ne passent jamais par ce cache.
const CACHE = 'journal-v28';
const BASE = ['/', '/app.js?v=28', '/backend.js?v=28', '/fichiers.js?v=28', '/manifest.webmanifest', '/icone-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /^\/(api|\.well-known)\//.test(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const x = await fetch(r);
      if (x.ok) c.put(r, x.clone());
      return x;
    } catch {
      return (await c.match(r, { ignoreSearch: true })) || (r.mode === 'navigate' && await c.match('/')) || Response.error();
    }
  })());
});
