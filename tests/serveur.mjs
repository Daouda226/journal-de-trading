// node tests/serveur.mjs : sécurité et données du serveur
import assert from 'node:assert';
import { environnement, appels, ia, CLE } from './faux.mjs';
import serveur from '../serveur/index.js';
console.error = () => {};
const env = environnement(), O = 'https://x.dev'; let ck = '';
const go = async (m, p, b, h = {}) => {
  const brut = b instanceof FormData || b instanceof Uint8Array;
  const r = await serveur.fetch(new Request(O + p, { method: m, body: b === undefined || brut ? b : JSON.stringify(b), headers: { ...(m === 'GET' ? {} : { Origin: O }), ...(ck ? { Cookie: ck } : {}), ...h } }), env);
  return { s: r.status, r, j: r.headers.get('content-type')?.includes('json') ? await r.json() : null };
};
const id = crypto.randomUUID(), T = { actif: 'Or', sens: 'achat', date: '2026-12-29T14:00', resu: 'gagne', pnl: 65, com: "l'or \"monte\"" };
// Sans session, rien n'est accessible
for (const [m, p] of [['GET', '/api/donnees'], ['PUT', '/api/trades/' + id], ['DELETE', '/api/trades/' + id], ['PUT', '/api/regles'], ['POST', '/api/photos'], ['GET', `/api/photos/${id}.jpg`], ['POST', '/api/analyse'], ['GET', '/api/donnees'], ['PUT', '/api/ia'], ['POST', '/api/ia/test'], ['DELETE', '/api/ia/gemini']]) assert.equal((await go(m, p, m === 'GET' ? undefined : {})).s, 401, p);
assert.equal((await go('POST', '/api/connexion', { motDePasse: 'faux' })).j.erreur, 'mot_de_passe');
assert.equal((await go('POST', '/api/connexion', { motDePasse: env.MOT_DE_PASSE }, { Origin: 'https://pirate.dev' })).s, 403);
const c = await go('POST', '/api/connexion', { motDePasse: env.MOT_DE_PASSE }); assert.equal(c.s, 200);
const sc = c.r.headers.get('set-cookie'); assert.match(sc, /HttpOnly; Secure; SameSite=Strict/); ck = sc.split(';')[0];
assert(!env._db.prepare('select id from sessions').all().some(x => ck.includes(x.id)), 'jeton stocké en clair');
// Trades et règles
assert.equal((await go('PUT', '/api/trades/' + id, { ...T, resu: 'ouvert', pnl: null })).s, 200); assert.equal((await go('PUT', '/api/trades/' + id, T)).s, 200);
assert.equal((await go('PUT', '/api/trades/' + id, { ...T, pnl: 999 })).j.erreur, 'verrouille'); assert.equal((await go('DELETE', '/api/trades/' + id)).j.erreur, 'verrouille');
assert.equal((await go('PATCH', '/api/trades/' + id, { sig: 'repli' })).s, 200);
let d = (await go('GET', '/api/donnees')).j; assert.equal(d.trades[0].sig, 'repli'); assert.equal(d.trades[0].com, T.com); assert.equal(d.trades[0].pnl, 65);
for (const x of [{ ...T, sens: 'x' }, { ...T, date: 'x' }, { ...T, photo: '../x' }, { ...T, actif: ' ' }, null]) assert.equal((await go('PUT', '/api/trades/' + id, x)).s, 400);
assert.equal((await go('PUT', '/api/regles', { sim: 70, n: 5, win: 55, dev: 'FCFA', capital: 1000.5 })).s, 200); assert.equal((await go('PUT', '/api/regles', { sim: 1, n: 5, win: 55 })).s, 400);
assert.equal((await go('GET', '/api/donnees')).j.regles.dev, 'FCFA'); assert.equal((await go('GET', '/api/donnees')).j.regles.capital, 1000.5);
assert.equal((await go('PUT', '/api/trades/' + id, T, { Origin: 'https://pirate.dev' })).s, 403);
// Photos
const jpg = new Uint8Array([0xff, 0xd8, 1, 2]), ph = (await go('POST', '/api/photos', jpg)).j.id; assert.match(ph, /\.jpg$/);
assert.equal((await go('POST', '/api/photos', new Uint8Array([60, 115]))).j.erreur, 'image');
const g = await go('GET', '/api/photos/' + ph); assert.equal(g.r.headers.get('content-type'), 'image/jpeg'); assert.match(g.r.headers.get('cache-control'), /private/);
// Analyse : ordre des images, erreurs, limite du jour
const an = (mode, imgs) => { const f = new FormData(); f.append('mode', mode); f.append('candidats', '["a\\nb"]'); for (const i of imgs) f.append('image', i); return go('POST', '/api/analyse', f) };
const neuf = new Blob([new Uint8Array([0xff, 0xd8, 9])], { type: 'image/jpeg' });
const reg = x => go('PUT', '/api/ia', { fournisseur: 'gemini', limite: 60, modele: 'gemini-3.8-flash', ...x }), etat = async () => (await go('GET', '/api/donnees')).j.ia;
assert.equal((await an('chercher', [neuf])).j.erreur, 'ia_absente');
assert.equal((await go('POST', '/api/ia/test', { fournisseur: 'gemini' })).j.erreur, 'cle_absente');
assert.equal((await go('POST', '/api/ia/test', { fournisseur: 'gemini', cle: 'AIza-mauvaise-cle-000000000' })).j.erreur, 'cle');
assert.deepEqual((await go('POST', '/api/ia/test', { fournisseur: 'gemini', cle: CLE.gemini })).j.modeles.map(m => m.id), ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
assert.equal((await reg({})).j.erreur, 'cle_absente'); assert.equal((await reg({ cle: CLE.gemini, modele: '../x' })).j.erreur, 'modele'); assert.equal((await reg({ cle: CLE.gemini, limite: 0 })).s, 400);
const v = await reg({ cle: CLE.gemini }); assert.equal(v.j.gemini.cle, '…0001');
assert(!JSON.stringify([v.j, await etat(), env._db.prepare('select * from options').all()]).includes(CLE.gemini), 'clé API visible');
assert.equal((await reg({})).s, 200); // clé conservée
assert.equal((await an('verifier', [neuf, ph])).s, 200);
assert.deepEqual(appels.at(-1).images, [Buffer.from([0xff, 0xd8, 9]).toString('base64'), Buffer.from(jpg).toString('base64')]);
assert.match(appels.at(-1).u, /gemini-3\.8-flash:generateContent$/); assert.equal(appels.at(-1).b.generationConfig.responseFormat.text.schema.type, 'object');
assert.equal((await an('autre', [neuf])).j.erreur, 'requete'); assert.equal((await an('chercher', [crypto.randomUUID() + '.jpg'])).j.erreur, 'photo_absente');
for (const [status, corps, code] of [[429, { error: { message: 'RESOURCE_EXHAUSTED' } }, 'quota'], [404, {}, 'modele'], [503, {}, 'occupe'], [400, { error: { message: 'User location is not supported for the API use.' } }, 'pays'], [200, { promptFeedback: { blockReason: 'SAFETY' } }, 'refus'], [200, {}, 'inconnu']]) { ia.reponse = { status, corps }; assert.equal((await an('chercher', [neuf])).j.erreur, code) }
// Claude, puis retour possible à Gemini sans ressaisir la clé
assert.equal((await reg({ fournisseur: 'claude', modele: 'claude-sonnet-5-6', cle: CLE.claude })).s, 200);
for (const [status, corps, code] of [[400, { error: { message: 'Your credit balance is too low' } }, 'credits'], [200, { stop_reason: 'refusal' }, 'refus']]) { ia.reponse = { status, corps }; assert.equal((await an('chercher', [neuf])).j.erreur, code) }
ia.reponse = null; assert.equal((await an('chercher', [neuf])).s, 200); assert.match(appels.at(-1).t, /\[0\] a b/); assert.match(appels.at(-1).u, /anthropic/);
const u = (await etat()).utilise; await reg({ limite: u + 1 }); assert.equal((await an('chercher', [neuf])).s, 200); assert.equal((await an('chercher', [neuf])).j.erreur, 'limite');
const s2 = (await go('DELETE', '/api/ia/gemini')).j; assert.equal(s2.fournisseur, 'aucune'); assert.equal(s2.gemini.cle, null); assert.equal(s2.claude.cle, '…0002');
// Lien avec l'APK
assert.deepEqual((await go('GET', '/.well-known/assetlinks.json')).j, []); env.EMPREINTE_APK = 'AA:BB'; assert.equal((await go('GET', '/.well-known/assetlinks.json')).j[0].target.sha256_cert_fingerprints[0], 'AA:BB');
// Suppression, changement de mot de passe, déconnexion
await go('DELETE', '/api/photos/' + ph); assert.equal((await go('GET', '/api/photos/' + ph)).s, 404);
{ const o = crypto.randomUUID(); await go('PUT', '/api/trades/' + o, { ...T, resu: 'ouvert' }); assert.equal((await go('DELETE', '/api/trades/' + o)).s, 200); assert.deepEqual((await go('GET', '/api/donnees')).j.trades.map(t => t.pnl), [65]) }
env.MOT_DE_PASSE = 'un-autre-mot-de-passe'; assert.equal((await go('GET', '/api/donnees')).s, 401);
{ const a = ck, k = await go('POST', '/api/connexion', { motDePasse: env.MOT_DE_PASSE }); ck = k.r.headers.get('set-cookie').split(';')[0]; assert.equal((await etat()).claude.cle, null, 'clé lisible avec un autre mot de passe'); ck = a }
env.MOT_DE_PASSE = 'mot-de-passe-de-test';
await go('POST', '/api/deconnexion', {}); assert.equal((await go('GET', '/api/donnees')).s, 401);
let s; for (let i = 0; i < 12; i++) s = (await go('POST', '/api/connexion', { motDePasse: 'faux' })).j.erreur; assert.equal(s, 'essais');
env.MOT_DE_PASSE = 'court'; assert.equal((await go('POST', '/api/connexion', { motDePasse: 'court' })).j.erreur, 'configuration');
console.log('Serveur : tests réussis');
