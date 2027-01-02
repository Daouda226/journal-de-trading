// À chaque version : changer le numéro ici et dans les ?v= de index.html (tests/interface.py le vérifie)
// Garde l'interface disponible hors connexion. Les données et photos ne passent jamais par ce cache.
const CACHE = 'journal-v63';
const BASE = ['/', '/app.js?v=63', '/criteres.js?v=63', '/backend.js?v=63', '/fichiers.js?v=63', '/manifest.webmanifest', '/icone-192.png'];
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

// Notification : le signal reçu est vide, le texte est lu sur le serveur avec votre session
self.addEventListener('push', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE), vus = await c.match('/_vus').then(r => r ? r.json() : []).catch(() => []); let l = [];
  try { const r = await fetch('/api/notifications', { credentials: 'same-origin' }); if (r.ok) l = (await r.json()).messages } catch {}
  const neufs = l.filter(m => !vus.includes(m.id)).slice(0, 3), a = neufs.length ? neufs : l.length ? l.slice(0, 1) : [{ id: 'journal', titre: 'Journal de trading', corps: 'Du nouveau dans votre journal. Ouvrez l’application.' }];
  await c.put('/_vus', new Response(JSON.stringify([...neufs.map(m => m.id), ...vus].slice(0, 30))));
  await Promise.all(a.map(m => self.registration.showNotification(m.titre, { body: m.corps, tag: m.id, icon: '/icone-192.png' })));
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => { const l = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); if (l[0]) return l[0].focus(); return self.clients.openWindow('/') })());
});
