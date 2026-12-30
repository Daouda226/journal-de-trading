// Site et serveur en local pour tests/interface.py (services simulés, 9 trades d'exemple)
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { environnement, appels, b2 } from './faux.mjs';
import serveur from '../serveur/index.js';
const env = environnement(), PORT = 8765, PUB = new URL('../public/', import.meta.url), img = readFileSync(process.argv[2]);
const csp = readFileSync(new URL('_headers', PUB), 'utf8').match(/Content-Security-Policy: (.*)/)[1];
// Le plan de l'administrateur est retiré : ces parcours partent de réglages vides
const sansPlan = nom => { const id = env._db.prepare('select id from comptes where identifiant = ?').get(nom)?.id; if (id) { env._db.prepare("delete from preferences where compte = ? and cle = 'regles'").run(id) } };
let panne = false, muet = false; // muet : le serveur enregistre le trade, mais sa réponse se perd
function exemples(nom) {
  sansPlan(nom);
  const compte = env._db.prepare('select id from comptes where identifiant = ?').get(nom).id;
  for (let i = 0; i < 9; i++) {
    const p = crypto.randomUUID() + '.jpg', perdu = i % 3 === 0; env._kv.set(compte + '/' + p, new Uint8Array(img)); env._kv.set('grande/' + compte + '/' + p, new Uint8Array(img)); env._db.prepare('insert into photos values (?,?,?,?,?)').run(compte, p, img.length * 2, 'kv', null);
    env._db.prepare('insert into journal values (?,?,?,?)').run(compte, crypto.randomUUID(), `2026-12-0${9 - i}T09:30`, JSON.stringify({ actif: i < 7 ? ['EUR/USD', 'eurusd', 'EUR-USD'][i % 3] : 'Or', sens: 'achat', ut: i === 6 ? 'M5' : 'H1', strat: ['Rebond', 'Cassure'][i % 2], entree: 1.08, sl: 1.07, tp: 1.1, date: `2026-12-0${9 - i}T09:30`, resu: perdu ? 'perdu' : 'gagne', pnl: perdu ? -40 : 65, com: 'Entrée après confirmation', photo: p, sig: i === 2 ? '' : 'Tendance haussière, repli', avis: { 0: 'Conforme à vos règles', 1: 'Conforme à vos règles', 2: 'Pas assez d’historique', 3: 'À éviter selon vos règles' }[i] ? { titre: { 0: 'Conforme à vos règles', 1: 'Conforme à vos règles', 2: 'Pas assez d’historique', 3: 'À éviter selon vos règles' }[i], n: 5, taux: 60 } : null }));
  }
}
http.createServer(async (q, s) => {
  const u = new URL(q.url, `http://localhost:${PORT}`), fin = (st, h, b) => { s.writeHead(st, h); s.end(b) };
  if (u.pathname === '/_test') { if (u.searchParams.has('panne')) panne = u.searchParams.get('panne') === '1'; if (u.searchParams.has('vider')) { env._db.exec('delete from journal; delete from photos; delete from mouvements'); env._kv.clear() } if (u.searchParams.has('message')) env._db.prepare("insert into messages select ?, id, 'Plan respecté : EUR/USD, achat', 'Essai de texte', ? from comptes").run(crypto.randomUUID(), Date.now()); if (u.searchParams.has('muet')) muet = u.searchParams.get('muet') === '1'; if (u.searchParams.has('exemples')) exemples(u.searchParams.get('exemples')); return fin(200, {}, JSON.stringify({ appels: appels.map(a => ({ n: a.n, t: a.t })), trades: env._db.prepare('select doc from journal').all().map(x => JSON.parse(x.doc)), photos: env._db.prepare('select count(*) n from photos').get().n, octets: env._db.prepare('select id, octets, lieu from photos').all(), b2: b2.fichiers.size })) }
  if (u.pathname.startsWith('/api/')) {
    if (panne) return q.socket.destroy();
    const c = []; for await (const x of q) c.push(x);
    const r = await serveur.fetch(new Request(u, { method: q.method, headers: q.headers, body: c.length ? Buffer.concat(c) : undefined }), env);
    if (muet && q.method === 'PUT') return q.socket.destroy();
    return fin(r.status, Object.fromEntries(r.headers), Buffer.from(await r.arrayBuffer()));
  }
  const f = new URL('.' + (u.pathname === '/' ? '/index.html' : u.pathname), PUB); if (!existsSync(f)) return fin(404);
  fin(200, { 'content-type': { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' }[f.pathname.split('.').pop()], 'content-security-policy': csp }, readFileSync(f));
}).listen(PORT, () => console.log('pret'));
