// node tests/serveur.mjs : sécurité et données du serveur
import assert from 'node:assert';
import { environnement, appels, claude } from './faux.mjs';
import serveur from '../serveur/index.js';
console.error = () => {};
const env = environnement({ LIMITE_JOUR: '3' }), O = 'https://x.dev'; let ck = '';
const go = async (m, p, b, h = {}) => {
  const brut = b instanceof FormData || b instanceof Uint8Array;
  const r = await serveur.fetch(new Request(O + p, { method: m, body: b === undefined || brut ? b : JSON.stringify(b), headers: { ...(m === 'GET' ? {} : { Origin: O }), ...(ck ? { Cookie: ck } : {}), ...h } }), env);
  return { s: r.status, r, j: r.headers.get('content-type')?.includes('json') ? await r.json() : null };
};
const id = crypto.randomUUID(), T = { actif: 'Or', sens: 'achat', date: '2026-12-29T14:00', resu: 'gagne', pnl: 65, com: "l'or \"monte\"" };
// Sans session, rien n'est accessible
for (const [m, p] of [['GET', '/api/donnees'], ['PUT', '/api/trades/' + id], ['DELETE', '/api/trades/' + id], ['PUT', '/api/regles'], ['POST', '/api/photos'], ['GET', `/api/photos/${id}.jpg`], ['POST', '/api/analyse']]) assert.equal((await go(m, p, m === 'GET' ? undefined : {})).s, 401, p);
assert.equal((await go('POST', '/api/connexion', { motDePasse: 'faux' })).j.erreur, 'mot_de_passe');
assert.equal((await go('POST', '/api/connexion', { motDePasse: env.MOT_DE_PASSE }, { Origin: 'https://pirate.dev' })).s, 403);
const c = await go('POST', '/api/connexion', { motDePasse: env.MOT_DE_PASSE }); assert.equal(c.s, 200);
const sc = c.r.headers.get('set-cookie'); assert.match(sc, /HttpOnly; Secure; SameSite=Strict/); ck = sc.split(';')[0];
assert(!env._db.prepare('select id from sessions').all().some(x => ck.includes(x.id)), 'jeton stocké en clair');
// Trades et règles
assert.equal((await go('PUT', '/api/trades/' + id, T)).s, 200);
assert.equal((await go('PATCH', '/api/trades/' + id, { sig: 'repli' })).s, 200);
let d = (await go('GET', '/api/donnees')).j; assert.equal(d.trades[0].sig, 'repli'); assert.equal(d.trades[0].com, T.com); assert.equal(d.trades[0].pnl, 65);
for (const x of [{ ...T, sens: 'x' }, { ...T, date: 'x' }, { ...T, photo: '../x' }, { ...T, actif: ' ' }, null]) assert.equal((await go('PUT', '/api/trades/' + id, x)).s, 400);
assert.equal((await go('PUT', '/api/regles', { sim: 70, n: 5, win: 55, dev: 'FCFA' })).s, 200); assert.equal((await go('PUT', '/api/regles', { sim: 1, n: 5, win: 55 })).s, 400);
assert.equal((await go('GET', '/api/donnees')).j.regles.dev, 'FCFA');
assert.equal((await go('PUT', '/api/trades/' + id, T, { Origin: 'https://pirate.dev' })).s, 403);
// Photos
const jpg = new Uint8Array([0xff, 0xd8, 1, 2]), ph = (await go('POST', '/api/photos', jpg)).j.id; assert.match(ph, /\.jpg$/);
assert.equal((await go('POST', '/api/photos', new Uint8Array([60, 115]))).j.erreur, 'image');
const g = await go('GET', '/api/photos/' + ph); assert.equal(g.r.headers.get('content-type'), 'image/jpeg'); assert.match(g.r.headers.get('cache-control'), /private/);
// Analyse : ordre des images, erreurs, limite du jour
const an = (mode, imgs) => { const f = new FormData(); f.append('mode', mode); f.append('candidats', '["a\\nb"]'); for (const i of imgs) f.append('image', i); return go('POST', '/api/analyse', f) };
const neuf = new Blob([new Uint8Array([0xff, 0xd8, 9])], { type: 'image/jpeg' });
assert.equal((await an('verifier', [neuf, ph])).s, 200);
assert.deepEqual(appels.at(-1).c.slice(0, 2).map(x => x.source.data), [Buffer.from([0xff, 0xd8, 9]).toString('base64'), Buffer.from(jpg).toString('base64')]);
assert.equal((await an('autre', [neuf])).j.erreur, 'requete'); assert.equal((await an('chercher', [crypto.randomUUID() + '.jpg'])).j.erreur, 'photo_absente');
claude.reponse = { status: 400, corps: { error: { message: 'Your credit balance is too low' } } }; assert.equal((await an('chercher', [neuf])).j.erreur, 'credits');
claude.reponse = null; assert.equal((await an('chercher', [neuf])).s, 200); assert.match(appels.at(-1).t, /\[0\] a b/);
assert.equal((await an('chercher', [neuf])).j.erreur, 'limite');
// Lien avec l'APK
assert.deepEqual((await go('GET', '/.well-known/assetlinks.json')).j, []); env.EMPREINTE_APK = 'AA:BB'; assert.equal((await go('GET', '/.well-known/assetlinks.json')).j[0].target.sha256_cert_fingerprints[0], 'AA:BB');
// Suppression, changement de mot de passe, déconnexion
await go('DELETE', '/api/photos/' + ph); assert.equal((await go('GET', '/api/photos/' + ph)).s, 404);
await go('DELETE', '/api/trades/' + id); assert.equal((await go('GET', '/api/donnees')).j.trades.length, 0);
env.MOT_DE_PASSE = 'un-autre-mot-de-passe'; assert.equal((await go('GET', '/api/donnees')).s, 401); env.MOT_DE_PASSE = 'mot-de-passe-de-test';
await go('POST', '/api/deconnexion', {}); assert.equal((await go('GET', '/api/donnees')).s, 401);
let s; for (let i = 0; i < 12; i++) s = (await go('POST', '/api/connexion', { motDePasse: 'faux' })).j.erreur; assert.equal(s, 'essais');
env.MOT_DE_PASSE = 'court'; assert.equal((await go('POST', '/api/connexion', { motDePasse: 'court' })).j.erreur, 'configuration');
console.log('Serveur : tests réussis');
