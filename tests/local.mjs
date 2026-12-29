// Site et serveur en local pour tests/interface.py (services simulés, 9 trades d'exemple)
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { environnement, appels } from './faux.mjs';
import serveur from '../serveur/index.js';
const env = environnement(), PORT = 8765, PUB = new URL('../public/', import.meta.url), img = readFileSync(process.argv[2]);
const csp = readFileSync(new URL('_headers', PUB), 'utf8').match(/Content-Security-Policy: (.*)/)[1];
let pret = false, panne = false;
async function exemples() {
  await serveur.fetch(new Request('http://x/api/donnees'), env);
  for (let i = 0; i < 9; i++) {
    const p = crypto.randomUUID() + '.jpg', perdu = i % 3 === 0; env._kv.set(p, new Uint8Array(img));
    env._db.prepare('insert into trades values (?,?,?)').run(crypto.randomUUID(), `2026-12-0${9 - i}T09:30`, JSON.stringify({ actif: i < 7 ? ['EUR/USD', 'eurusd', 'EUR-USD'][i % 3] : 'Or', sens: 'achat', ut: i === 6 ? 'M5' : 'H1', strat: ['Rebond', 'Cassure'][i % 2], entree: 1.08, sl: 1.07, tp: 1.1, date: `2026-12-0${9 - i}T09:30`, resu: perdu ? 'perdu' : 'gagne', pnl: perdu ? -40 : 65, com: 'Entrée après confirmation', photo: p, sig: i === 2 ? '' : 'Tendance haussière, repli', avis: null }));
  }
}
http.createServer(async (q, s) => {
  const u = new URL(q.url, `http://localhost:${PORT}`), fin = (st, h, b) => { s.writeHead(st, h); s.end(b) };
  if (u.pathname === '/_test') { if (u.searchParams.has('panne')) panne = u.searchParams.get('panne') === '1'; return fin(200, {}, JSON.stringify({ appels: appels.map(a => ({ n: a.n, t: a.t })), trades: env._db.prepare('select doc from trades').all().map(x => JSON.parse(x.doc)), photos: env._kv.size })) }
  if (u.pathname.startsWith('/api/')) {
    if (panne) return q.socket.destroy();
    if (!pret) { pret = true; await exemples() }
    const c = []; for await (const x of q) c.push(x);
    const r = await serveur.fetch(new Request(u, { method: q.method, headers: q.headers, body: c.length ? Buffer.concat(c) : undefined }), env);
    return fin(r.status, Object.fromEntries(r.headers), Buffer.from(await r.arrayBuffer()));
  }
  const f = new URL('.' + (u.pathname === '/' ? '/index.html' : u.pathname), PUB); if (!existsSync(f)) return fin(404);
  fin(200, { 'content-type': { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' }[f.pathname.split('.').pop()], 'content-security-policy': csp }, readFileSync(f));
}).listen(PORT, () => console.log('pret'));
