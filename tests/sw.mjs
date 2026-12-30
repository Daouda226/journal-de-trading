// node tests/sw.mjs : réception d'une notification par public/sw.js
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const h = {}, cache = new Map(), vues = []; let rep = { ok: true, messages: [{ id: 'a', titre: 'T1', corps: 'C1' }] }, ouvert = null, clients = [];
const c = { match: async k => cache.has(k) ? new Response(cache.get(k)) : undefined, put: async (k, r) => cache.set(k, await r.text()), addAll: async () => {} };
const self = { addEventListener: (n, f) => { h[n] = f }, registration: { showNotification: async (t, o) => vues.push([t, o.body, o.tag]) }, clients: { matchAll: async () => clients, openWindow: async u => { ouvert = u } } };
vm.runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, caches: { open: async () => c, keys: async () => [] }, fetch: async u => { assert.equal(u, '/api/notifications'); if (!rep) throw Error('hors ligne'); return { ok: rep.ok, json: async () => rep } }, Response, URL, location: { origin: 'x' }, JSON });
const pousser = async () => { vues.length = 0; let p; h.push({ waitUntil: x => { p = x } }); await p; return vues.map(x => x[0]) };
assert.deepEqual(await pousser(), ['T1']); assert.deepEqual(vues[0], ['T1', 'C1', 'a']);
rep.messages.unshift({ id: 'b', titre: 'T2', corps: 'C2' }); assert.deepEqual(await pousser(), ['T2'], 'seulement les nouveaux messages');
assert.deepEqual(await pousser(), ['T2'], 'toujours une notification visible'); assert.equal(vues[0][2], 'b');
rep = { ok: false }; assert.deepEqual(await pousser(), ['Journal de trading'], 'session fermée : aucun détail'); rep = null; assert.deepEqual(await pousser(), ['Journal de trading']);
let p; const clic = () => { h.notificationclick({ notification: { close() {} }, waitUntil: x => { p = x } }); return p }; await clic(); assert.equal(ouvert, '/'); let f = 0; clients = [{ focus: () => f++ }]; await clic(); assert.equal(f, 1);
console.log('Réception des notifications : tests réussis');
