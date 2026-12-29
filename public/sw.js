// Garde l'interface disponible hors connexion. Les données et photos Supabase ne passent jamais par ce cache.
const CACHE = 'journal-v1';
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
const BASE = ['/', '/app.js', '/backend.js', '/config.js', '/manifest.webmanifest', '/icone-192.png', LIB];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || !(u.origin === location.origin || r.url === LIB)) return;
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
