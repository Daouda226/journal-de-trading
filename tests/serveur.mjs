// node tests/serveur.mjs : sécurité et données du serveur
import assert from 'node:assert';
import { environnement, appels, ia, CLE, b2, CLE_B2, cal, push } from './faux.mjs';
import serveur from '../serveur/index.js';
console.error = () => {};
const env = environnement(), O = 'https://x.dev'; let ck = '';
const go = async (m, p, b, h = {}) => {
  const brut = b instanceof FormData;
  const r = await serveur.fetch(new Request(O + p, { method: m, body: b === undefined || brut ? b : JSON.stringify(b), headers: { ...(m === 'GET' ? {} : { Origin: O }), ...(ck ? { Cookie: ck } : {}), ...h } }), env);
  return { s: r.status, r, j: r.headers.get('content-type')?.includes('json') ? await r.json() : null };
};
const JP = (...x) => new Uint8Array([0xff, 0xd8, ...x]), photo = (g, p = g) => { const f = new FormData(); f.append('grande', new Blob([g])); f.append('petite', new Blob([p])); return go('POST', '/api/photos', f) };
const id = crypto.randomUUID(), T = { actif: 'Or', sens: 'achat', date: '2026-12-29T14:00', resu: 'gagne', pnl: 65, com: "l'or \"monte\"" };
// Sans session, rien n'est accessible
for (const [m, p] of [['GET', '/api/donnees'], ['PUT', '/api/trades/' + id], ['DELETE', '/api/trades/' + id], ['PUT', '/api/regles'], ['POST', '/api/photos'], ['GET', `/api/photos/${id}.jpg`], ['POST', '/api/analyse'], ['GET', '/api/donnees'], ['PUT', '/api/ia'], ['POST', '/api/ia/test'], ['DELETE', '/api/ia/gemini']]) assert.equal((await go(m, p, m === 'GET' ? undefined : {})).s, 401, p);
const PA = 'a'.repeat(64), PB = 'b'.repeat(64), PC = 'c'.repeat(64), entre = r => { ck = r.r.headers.get('set-cookie').split(';')[0]; return r };
const inscrire = (identifiant, preuve, code) => go('POST', '/api/inscription', { identifiant, preuve, code }), entrer = (identifiant, preuve) => go('POST', '/api/connexion', { identifiant, preuve });
assert.deepEqual((await go('GET', '/api/etat')).j, { installe: false, inscriptions: 'code' });
assert.equal((await inscrire('daouda', PA, 'mauvais')).j.erreur, 'code_installation');
assert.equal((await go('POST', '/api/inscription', { identifiant: 'daouda', preuve: PA, code: env.CLE_SECRETE }, { Origin: 'https://pirate.dev' })).s, 403);
const c = await inscrire('Daouda', PA, env.CLE_SECRETE); assert.equal(c.s, 200);
const sc = c.r.headers.get('set-cookie'); assert.match(sc, /HttpOnly; Secure; SameSite=Strict/); ck = sc.split(';')[0]; const admin = ck;
assert(!env._db.prepare('select id from connexions').all().some(x => ck.includes(x.id)), 'jeton stocké en clair');
assert(!JSON.stringify(env._db.prepare('select * from comptes').all()).includes(PA), 'preuve stockée en clair');
const code = (await go('GET', '/api/comptes')).j.inscriptions.code; ck = '';
assert.equal((await inscrire('awa', PB, 'FAUX')).j.erreur, 'code_invitation'); assert.equal((await inscrire('awa', PB, env.CLE_SECRETE)).j.erreur, 'code_invitation');
assert.equal((await inscrire('a b', PB, code)).j.erreur, 'identifiant'); assert.equal((await inscrire('daouda', PB, code)).j.erreur, 'identifiant_pris'); assert.equal((await inscrire('awa', 'court', code)).s, 400);
assert.equal((await inscrire('awa', PB, code.toLowerCase())).s, 200);
assert.equal((await entrer('awa', PA)).j.erreur, 'identifiants'); assert.equal((await entrer('inconnu', PA)).j.erreur, 'identifiants');
const awa = entre(await entrer('AWA', PB)).j.id, ckAwa = ck; ck = admin;
// Trades et règles
assert.equal((await go('PUT', '/api/trades/' + id, { ...T, resu: 'ouvert', pnl: null })).s, 200); assert.equal((await go('PUT', '/api/trades/' + id, T)).s, 200);
assert.equal((await go('PUT', '/api/trades/' + id, { ...T, pnl: 999 })).j.erreur, 'verrouille'); assert.equal((await go('DELETE', '/api/trades/' + id)).j.erreur, 'verrouille');
assert.equal((await go('PATCH', '/api/trades/' + id, { sig: 'repli' })).s, 200);
let d = (await go('GET', '/api/donnees')).j; assert.equal(d.trades[0].sig, 'repli'); assert.equal(d.trades[0].com, T.com); assert.equal(d.trades[0].pnl, 65);
for (const x of [{ ...T, sens: 'x' }, { ...T, date: 'x' }, { ...T, photo: '../x' }, { ...T, actif: ' ' }, null]) assert.equal((await go('PUT', '/api/trades/' + id, x)).s, 400);
assert.equal((await go('PUT', '/api/regles', { sim: 70, n: 5, win: 55, dev: 'FCFA', capital: 1000.5 })).s, 200); assert.equal((await go('PUT', '/api/regles', { sim: 1, n: 5, win: 55 })).s, 400);
assert.equal((await go('GET', '/api/donnees')).j.regles.dev, 'FCFA'); assert.equal((await go('GET', '/api/donnees')).j.regles.capital, 1000.5);
assert.equal((await go('PUT', '/api/trades/' + id, T, { Origin: 'https://pirate.dev' })).s, 403);
// Clôture, discipline, dépôts et retraits
{ const p2 = (await photo(JP(6))).j.id, i2 = crypto.randomUUID(), c = { ...T, photo2: p2, fin: '2026-12-30T10:00', erreurs: ['Trop de risque', ' Trop de risque ', '', 'x'.repeat(99)], conditions: { n: 3, manque: ['Stop placé'] } };
  const lu = async () => (await go('GET', '/api/donnees')).j.trades.find(t => t.id === i2);
  await go('PUT', '/api/trades/' + i2, { ...c, resu: 'ouvert' }); let l = await lu(); assert.deepEqual([l.fin, l.photo2, l.erreurs, l.conditions.n], [null, null, [], 3]);
  for (const x of [{ fin: 'x' }, { photo2: '../x' }]) assert.equal((await go('PUT', '/api/trades/' + i2, { ...c, ...x })).s, 400);
  assert.equal((await go('PUT', '/api/trades/' + i2, c, { 'X-Compte': awa })).j.erreur, 'session'); assert.equal((await go('PUT', '/api/trades/' + i2, c, { 'X-Compte': d.moi.id })).s, 200);
  l = await lu(); assert.deepEqual([l.fin, l.photo2, l.erreurs.length, l.erreurs[1].length], ['2026-12-30T10:00', p2, 2, 40]); assert.equal((await go('DELETE', '/api/photos/' + p2)).j.erreur, 'verrouille');
  env._db.prepare('delete from journal where id = ?').run(i2); await go('DELETE', '/api/photos/' + p2);
  const base = { sim: 70, n: 5, win: 55, dev: 'FCFA', capital: 1000.5 }, regles = async () => (await go('GET', '/api/donnees')).j.regles;
  await go('PUT', '/api/regles', { ...base, perteJour: 50, perteSemaine: -1, conditions: ['a', 'a', 'b'], erreurs: [] }); let r = await regles(); assert.deepEqual([r.perteJour, r.perteSemaine, r.conditions, r.erreurs], [50, null, ['a', 'b'], []]);
  await go('PUT', '/api/regles', base); r = await regles(); assert.deepEqual([r.perteJour, r.conditions], [50, ['a', 'b']]);
  const m = crypto.randomUUID(), m2 = crypto.randomUUID(); assert.equal((await go('PUT', '/api/mouvements/' + m, { date: '2026-12-01', montant: -20.5 })).s, 200); await go('PUT', '/api/mouvements/' + m2, { date: '2026-12-02', montant: 5 });
  for (const x of [{ date: 'x', montant: 1 }, { date: '2026-12-01', montant: 0 }, { date: '2026-12-01', montant: '5' }]) assert.equal((await go('PUT', '/api/mouvements/' + crypto.randomUUID(), x)).s, 400);
  ck = ckAwa; assert.deepEqual((await go('GET', '/api/donnees')).j.mouvements, []); await go('DELETE', '/api/mouvements/' + m); ck = admin;
  assert.deepEqual((await go('GET', '/api/donnees')).j.mouvements.map(x => x.montant), [5, -20.5]); await go('DELETE', '/api/mouvements/' + m2); assert.equal((await go('GET', '/api/donnees')).j.mouvements.length, 1) }
// Annonces économiques : clé chiffrée, deux demandes par jour, erreurs, isolement
{ const lu = async () => (await go('GET', '/api/annonces')).j, mettre = cle => go('PUT', '/api/annonces', { cle }); assert.equal((await lu()).cle, null); assert.equal(cal.appels.length, 0);
  assert.equal((await mettre('fc_mauvaise-cle-0000000000')).j.erreur, 'cle'); assert.equal((await lu()).cle, null); cal.appels.length = 0;
  let a = (await mettre(cal.cle)).j; assert.deepEqual(cal.appels.map(x => x.country), ['US,EU,GB', 'CH,DE,FR']); assert.equal(a.cle, '…0001'); assert.equal(a.complet, true); assert.deepEqual(a.events.map(x => x.devise).sort(), ['EUR', 'GBP', 'USD']); assert.equal(a.events.find(x => x.devise === 'EUR').heure, null); assert.match(a.events.find(x => x.devise === 'USD').heure, /Z$/);
  await lu(); await lu(); assert.equal(cal.appels.length, 2); assert(!JSON.stringify(env._db.prepare('select * from preferences').all()).includes(cal.cle), 'clé du calendrier en clair');
  const vieux = () => env._db.exec("update preferences set doc = replace(doc, '\"jour\":\"' || date('now'), '\"jour\":\"2020-01-01') where cle = 'annonces'"); // le lendemain
  cal.statut = 503; vieux(); a = await lu(); assert.deepEqual([a.events.length, a.complet, a.erreur], [0, false, 'annonces']); await lu(); assert.equal(cal.appels.length, 3); // un essai par heure
  cal.statut = 200; env._db.exec("delete from compteurs where cle like 'annonces:%'"); await Promise.all([lu(), lu()]); assert.equal(cal.appels.length, 5); assert.equal((await lu()).complet, true);
  cal.statut = 429; assert.equal((await mettre(cal.cle)).j.erreur, 'annonces_quota'); cal.statut = 200; ck = ckAwa; assert.equal((await lu()).cle, null); ck = admin; await go('DELETE', '/api/annonces'); assert.equal((await lu()).cle, null) }
// MetaTrader 5 : code haché, plan exigé, ordre remis une seule fois, isolement
{ const B9 = '1'.repeat(9), ech = (code, x) => serveur.fetch(new Request(O + '/api/mt5/echange', { method: 'POST', body: JSON.stringify(x), headers: { Authorization: 'Bearer ' + code } }), env).then(async r => [r.status, await r.text()]);
  const etat5 = (x = {}, s = {}) => ({ v: 4, reel: false, blocage: '', monnaie: 'USD', solde: 1000, risque: 2, gain: 2, pas: 3, resultats: [], symboles: [{ s: 'EURUSD', d: 5, bid: 1.1, ask: 1.1002, a: B9, v: '0'.repeat(9), ...s }, { s: 'GOLD', d: 2, bid: 2000, ask: 2000.5, a: '1', v: B9 }], ...x });
  const vu = async () => (await go('GET', '/api/mt5')).j, cmd = (x = {}) => go('POST', '/api/mt5/ordre', { id: crypto.randomUUID(), symbole: 'EURUSD', sens: 'achat', stop: 1.09, ...x });
  assert.deepEqual(await vu(), { lie: false }); assert.equal((await ech('0'.repeat(48), etat5()))[0], 401); assert.equal((await cmd()).j.erreur, 'mt5_absent');
  const code5 = (await go('POST', '/api/mt5/lien', {})).j.code; assert.match(code5, /^[0-9a-f]{48}$/); assert(!JSON.stringify(env._db.prepare('select * from mt5').all()).includes(code5), 'code MT5 en clair');
  assert.equal((await cmd()).j.erreur, 'mt5_absent'); assert.deepEqual(await ech(code5, etat5()), [200, 'OK']); let v = await vu(); assert.equal(v.connecte, true); assert.equal(v.etat.symboles[1].n, 'XAU/USD'); assert.equal(v.etat.symboles[1].a, '0'.repeat(9)); assert.equal(v.etat.symboles[0].lot, null); await ech(code5, etat5({}, { l: '100000.000000|1.08900000|0.0100|0.0100|50.00' })); assert.deepEqual((await vu()).etat.symboles[0].lot, { v: 1e5, p: 1.089, min: .01, pas: .01, max: 50 }); await ech(code5, etat5({}, { l: '1|0|x' })); assert.equal((await vu()).etat.symboles[0].lot, null);
  assert.deepEqual([(await go('GET', '/api/annonces')).j.source, (await go('GET', '/api/annonces')).j.complet], ['mt5', false]); const ta = Math.floor(Date.now() / 1000) + 600;
  await ech(code5, etat5({ annonces: [{ n: 'NFP|x', m: 'USD', t: ta, h: true }, { n: 'x', m: 'JPY', t: ta, h: true }, { n: 'y', m: 'EUR', t: ta, h: false }, null] })); { const a = (await go('GET', '/api/annonces')).j; assert.deepEqual([a.complet, a.events.length, a.events.find(x => x.devise === 'USD').heure, a.events.find(x => x.devise === 'EUR').heure], [true, 2, new Date(ta * 1000).toISOString(), null]); assert.equal((await vu()).etat.annonces, undefined) }
  for (const [x, c] of [[{ sens: 'vente', stop: 1.2 }, 'mt5_plan'], [{ stop: 1.1001 }, 'mt5_stop'], [{ stop: '1.09' }, 'requete'], [{ symbole: 'BTCUSD' }, 'requete'], [{ sens: 'x' }, 'requete'], [{ symbole: 'GOLD', sens: 'achat', stop: 1990 }, 'mt5_plan']]) assert.equal((await cmd(x)).j.erreur, c, JSON.stringify(x));
  assert.equal((await go('POST', '/api/mt5/ordre', {}, { Origin: 'https://pirate.dev' })).s, 403);
  await ech(code5, etat5({ v: 3 })); assert.equal((await cmd()).j.erreur, 'mt5_ancien');
  await ech(code5, etat5({ blocage: 'Compte reel' })); assert.equal((await cmd()).j.erreur, 'mt5_bloque'); await ech(code5, etat5());
  const [r1, r2] = await Promise.all([cmd(), cmd()]); assert.deepEqual([r1.j.erreur, r2.j.erreur].filter(Boolean), ['mt5_occupe']); const id5 = (await vu()).ordre.id;
  const [e1, e2] = await Promise.all([ech(code5, etat5()), ech(code5, etat5())]); assert.deepEqual([e1[1], e2[1]].sort(), ['OK', `ORDRE|${id5}|EURUSD|achat|1.09000`]); assert.equal((await vu()).ordre.statut, 'envoye'); assert.equal((await cmd()).j.erreur, 'mt5_occupe');
  await ech(code5, etat5({ resultats: [{ id: id5, ok: true, m: 'Trade ouvert', lots: 0.02, prix: 1.1002, stop: 1.09, objectif: 1.1206 }] })); v = await vu(); assert.equal(v.ordre.statut, 'execute'); assert.equal(v.ordre.reponse.lots, 0.02);
  // Un ordre trop vieux n'est jamais remis
  env._db.exec('delete from ordres'); await cmd(); env._db.exec("update ordres set cree = cree - 16000 where statut = 'attente'"); assert.equal((await ech(code5, etat5()))[1], 'OK'); assert.equal((await vu()).ordre.statut, 'expire');
  env._db.exec('update mt5 set vu = vu - 13000'); assert.equal((await vu()).connecte, false); assert.equal((await cmd()).j.erreur, 'mt5_absent');
  ck = ckAwa; assert.deepEqual(await vu(), { lie: false }); assert.equal((await cmd()).j.erreur, 'mt5_absent'); ck = admin;
  // Trade inscrit seul, puis clôturé avec le vrai résultat ; notifications
  { ck = admin; const N = '/api/notifications', P = 'https://fcm.googleapis.com/fcm/send/abc', p3 = (await photo(JP(8))).j.id, p4 = (await photo(JP(9))).j.id, un = async i => (await go('GET', '/api/donnees')).j.trades.find(t => t.id === i), fin = (i, x) => go('POST', `/api/trades/${i}/completer`, x);
    for (const point of ['https://pirate.dev/x', 'https://fcm.googleapis.com.pirate.dev/x', 'http://fcm.googleapis.com/x', null]) assert.equal((await go('POST', N, { point })).j.erreur, 'notification');
    assert.deepEqual((await go('POST', N, { point: P })).j.points, [P]); await go('POST', N, { point: 'https://fcm.googleapis.com/fcm/send/parti' });
    const vide = '0'.repeat(9); await ech(code5, etat5({}, { a: vide })); push.envois.length = 0; env._db.exec("delete from ordres; delete from compteurs where cle like 'notif:%'");
    await ech(code5, etat5({ v: 4, c: '42' })); await ech(code5, etat5({ v: 4, c: '42' })); assert.equal(push.envois.length, 2, 'une notification par signal et par appareil');
    { const g = (await vu()).signaux; assert.deepEqual(g.map(x => x.n + x.sens).sort(), ['EUR/USDachat', 'XAU/USDvente']); assert(g[0].reste > 35e5 && g[0].reste <= 36e5 && g[0].valable > 0 && g[0].valable <= 18e5); assert.match((await go('GET', N)).j.messages[0].corps, /^Votre plan est respecté\. Valable jusqu’à \d\d:[03]0 GMT/); const moi = ck; ck = ckAwa; assert.equal((await vu()).signaux, undefined); ck = moi; env._db.exec('update signaux set cree = cree - 3600000'); assert.deepEqual((await vu()).signaux, []); }
     assert.equal((await go('GET', N)).j.points.length, 1);
    await ech(code5, etat5({ v: 3 }, { a: vide })); env._db.exec("delete from compteurs where cle like 'notif:%'"); await ech(code5, etat5({ v: 3 })); assert.equal(push.envois.length, 2, 'ancien plan annoncé'); await ech(code5, etat5({ pause: '2 pertes', c: '42' }, { sa: 1.09 })); { const x = await vu(); assert.deepEqual([x.etat.plan, x.etat.pause, x.etat.symboles[0].sa, x.etat.symboles[0].sv], [true, '2 pertes', 1.09, 0]) } await ech(code5, etat5({ c: '42' }));
    const e = push.envois[0], [h, c, s] = e.headers.Authorization.match(/^vapid t=([^,]+), k=/)[1].split('.'), pub = Buffer.from(e.headers.Authorization.split('k=')[1], 'base64url'); assert.equal(e.body, undefined); assert.equal(JSON.parse(Buffer.from(c, 'base64url')).aud, 'https://fcm.googleapis.com');
    assert(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), Buffer.from(s, 'base64url'), new TextEncoder().encode(h + '.' + c)));
    assert.match((await go('GET', N)).j.messages[0].titre, /Signal : EUR\/USD, achat/); ck = ckAwa; assert.deepEqual([(await go('GET', N)).j.messages, (await go('GET', N)).j.points], [[], []]); await go('DELETE', N, { point: P }); ck = admin; assert.equal((await go('GET', N)).j.points.length, 1);
    const i6 = crypto.randomUUID(); assert.equal((await cmd({ id: i6, journal: { ut: 'M30', date: '2026-12-30T10:00', tz: 60, avis: { titre: 'Conforme à vos règles', n: 5, taux: 60 }, conditions: { n: 2, manque: [] }, resu: 'gagne', pnl: 999 } })).s, 200); assert.equal((await vu()).ordre.journal, undefined);
    assert.match((await ech(code5, etat5({ v: 4, c: '42' })))[1], /^ORDRE/); const rendu = { resultats: [{ id: i6, ok: true, m: 'Trade ouvert', lots: 0.02, prix: 1.1002, stop: 1.09, objectif: 1.12, ticket: '777' }] };
    assert.equal((await ech(code5, etat5({ v: 4, c: '42', ...rendu })))[1], 'OK\nSUIVRE|777'); await ech(code5, etat5({ v: 4, c: '42', ...rendu })); assert.equal((await ech(code5, etat5({ v: 4, c: '43' })))[1], 'OK'); assert.equal((await vu()).suivis, 1);
    let t = await un(i6); assert.deepEqual([t.resu, t.pnl, t.actif, t.mt5.demo, t.mt5.ticket, t.conditions.n, t.avis.taux], ['ouvert', null, 'EUR/USD', true, '777', 2, 60]);
    await go('PUT', '/api/trades/' + i6, { ...t, com: 'x', mt5: { demo: false } }); t = await un(i6); assert.deepEqual([t.com, t.mt5.demo, t.mt5.ticket, t.mt5.risque > 0], ['x', true, '777', true]); assert.equal((await fin(i6, { photo2: p3 })).j.erreur, 'verrouille'); assert.equal((await fin(i6, { com: 'y' })).j.erreur, 'verrouille');
    const f = g => ({ v: 4, fermetures: [{ t: '777', g, f: Date.UTC(2026, 11, 30, 12, 0) / 1000 }] }); await ech(code5, etat5({ ...f(5), c: '43' })); assert.equal((await un(i6)).resu, 'ouvert', 'autre compte MT5');
    assert.equal((await ech(code5, etat5({ ...f(-12.345), c: '42' })))[1], 'OK'); await ech(code5, etat5({ ...f(99), c: '42' })); t = await un(i6); assert.deepEqual([t.resu, t.pnl, t.fin, t.mt5.auto], ['perdu', -12.35 + 0.01 * (Math.round(-1234.5) === -1234), '2026-12-30T13:00', true]); assert.match((await go('GET', N)).j.messages.map(x => x.corps).join(), /Perdant, −12,3\d? USD \(démo\)/); assert.equal((await vu()).suivis, 0);
    // Compléter une seule fois, sans toucher au résultat
    assert.equal((await go('PUT', '/api/trades/' + i6, t)).j.erreur, 'verrouille'); assert.equal((await fin(i6, { photo2: 'x' })).j.erreur, 'image'); assert.equal((await fin(i6, { photo2: crypto.randomUUID() + '.jpg' })).j.erreur, 'image'); assert.equal((await fin(crypto.randomUUID(), { photo2: p3 })).s, 404);
    assert.equal((await fin(i6, { photo: p4, photo2: p3, erreurs: ['Stop déplacé'], com: 'leçon', pnl: 500, resu: 'gagne' })).s, 200); for (const x of [{ photo2: p4 }, { photo: p4 }, { com: 'z' }]) assert.equal((await fin(i6, x)).j.erreur, 'verrouille'); const z = await un(i6); assert.deepEqual([z.resu, z.pnl, z.photo, z.photo2, z.erreurs, z.com], ['perdu', t.pnl, p4, p3, ['Stop déplacé'], 'leçon']);
    ck = ckAwa; assert.equal((await fin(i6, { photo2: p3 })).s, 404); ck = admin; assert.equal((await go('DELETE', '/api/photos/' + p3)).j.erreur, 'verrouille');
    // Annonce dans 30 minutes : prévenue une seule fois
    push.envois.length = 0; const dans = m => ({ n: 'NFP ' + m, m: 'USD', t: Math.floor(Date.now() / 1000) + m * 60, h: true }); await ech(code5, etat5({ v: 4, annonces: [dans(29), dans(50), dans(-3)] })); await serveur.scheduled({}, env); await serveur.scheduled({}, env); assert.equal(push.envois.length, 1); assert.match((await go('GET', N)).j.messages[0].corps, /USD : NFP 29$/);
    // Restauration : la mention démo reste, le suivi MT5 non
    const i7 = crypto.randomUUID(); await go('PUT', '/api/trades/' + i7, { ...z, photo: null, photo2: null }); const r = await un(i7); assert.deepEqual([r.mt5.demo, r.mt5.ticket, r.pnl], [true, undefined, z.pnl]);
    await go('DELETE', N, { point: P }); assert.deepEqual((await go('GET', N)).j.points, []); env._db.prepare('delete from journal where id in (?, ?)').run(i6, i7); await go('DELETE', '/api/photos/' + p3); await go('DELETE', '/api/photos/' + p4); env._db.exec("delete from journal where json_extract(doc, '$.mt5') is not null") }
  // Photo du graphique : demande, remise unique à MT5, image, erreur, taille et cloisonnement
  { const dem = (x = {}) => go('POST', '/api/mt5/photo', { devise: 'EUR/USD', ut: 'M30', ...x }).then(r => r.j), PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(4000, 7)]);
    const env5 = (id, corps, code = code5) => serveur.fetch(new Request(O + '/api/mt5/image', { method: 'POST', body: corps, headers: { Authorization: 'Bearer ' + code, 'X-Photo': id } }), env).then(r => r.status), lire = id => serveur.fetch(new Request(O + '/api/mt5/photo/' + id, { headers: { Cookie: ck } }), env);
    await ech(code5, etat5({ v: 2 })); assert.equal((await dem()).erreur, 'mt5_ancien'); await ech(code5, etat5({ v: 3 })); assert.equal((await dem({ devise: 'USD/CHF' })).erreur, 'mt5_symbole'); assert.equal((await dem({ ut: 'M7|x' })).erreur, 'requete');
    const { id } = await dem({ devise: 'XAU/USD' }); assert.equal(await env5(id, PNG), 200); assert.equal((await (await lire(id)).json()).etat, 'attente', 'image reçue sans demande remise');
    assert.equal((await ech(code5, etat5({ v: 3 })))[1], `OK\nPHOTO|${id}|GOLD|M30`); assert.equal((await ech(code5, etat5({ v: 3 })))[1], 'OK'); assert.equal(await env5(id, PNG, '0'.repeat(48)), 401); assert.equal(await env5(id, Buffer.alloc(1_300_001)), 413); assert.equal(await env5(id, PNG), 200);
    const r = await lire(id); assert.equal(r.headers.get('Content-Type'), 'image/png'); assert(Buffer.from(await r.arrayBuffer()).equals(PNG)); { const moiCk = ck; ck = ckAwa; assert.equal((await lire(id)).status, 404); assert.equal((await dem()).erreur, 'mt5_absent'); ck = moiCk }
    const b = await dem(); await ech(code5, etat5({ v: 3 })); await env5(b.id, 'Pas <b>pret</b>'); assert.deepEqual(await (await lire(b.id)).json(), { etat: 'erreur', raison: 'Pas <b>pret</b>' }); assert.equal((await lire(id)).status, 404);
    const c = await dem(); env._db.prepare('update captures set cree = cree - 40000').run(); assert.equal((await ech(code5, etat5({ v: 3 })))[1], 'OK'); env._db.prepare('update captures set cree = cree - 300000').run(); await ech(code5, etat5({ v: 3 })); assert.equal((await lire(c.id)).status, 404) }
  await go('DELETE', '/api/mt5', {}); assert.equal((await ech(code5, etat5()))[0], 401); assert.deepEqual(await vu(), { lie: false }) }
// Isolement : Awa ne voit ni ne touche rien de Daouda
{ const p = (await photo(JP(7))).j.id; await go('PUT', '/api/ia', { fournisseur: 'gemini', limite: 60, modele: 'gemini-3.8-flash', cle: CLE.gemini }); ck = ckAwa;
  const v = (await go('GET', '/api/donnees')).j; assert.deepEqual([v.trades, v.regles, v.ia.fournisseur, v.ia.gemini.cle, v.moi.identifiant, v.moi.admin], [[], null, 'aucune', null, 'awa', false]);
  assert.equal((await go('GET', '/api/photos/' + p)).s, 404); assert.equal((await go('GET', `/api/photos/${p}/grande`)).s, 404); await go('DELETE', '/api/photos/' + p);
  await go('PATCH', '/api/trades/' + id, { sig: 'pirate' }); await go('DELETE', '/api/trades/' + id); assert.equal((await go('PUT', '/api/trades/' + id, { ...T, actif: 'BTC' })).s, 200);
  const f = new FormData(); f.append('mode', 'decrire'); f.append('image', p); await go('PUT', '/api/ia', { fournisseur: 'gemini', limite: 60, modele: 'gemini-3.8-flash', cle: CLE.gemini }); assert.equal((await go('POST', '/api/analyse', f)).j.erreur, 'photo_absente');
  for (const [m, u] of [['GET', 'comptes'], ['PUT', 'inscriptions'], ['PUT', 'stockage'], ['POST', 'stockage/b2'], ['POST', 'stockage/deplacer'], ['DELETE', 'comptes/' + c.j.id], ['PUT', 'comptes/' + c.j.id]]) assert.equal((await go(m, '/api/' + u, m === 'GET' ? undefined : { mode: 'ouvertes', preuve: PB })).j.erreur, 'interdit');
  ck = admin; const w = (await go('GET', '/api/donnees')).j; assert.equal(w.trades.length, 1); assert.equal(w.trades[0].actif, 'Or'); assert.notEqual(w.trades[0].sig, 'pirate'); assert.equal((await go('GET', '/api/photos/' + p)).s, 200);
  await go('PUT', '/api/trades/' + id, T).then(r => assert.equal(r.j.erreur, 'verrouille')); await go('DELETE', '/api/photos/' + p); await go('DELETE', '/api/ia/gemini') }
// Photos
const etatMoi = async () => (await go('GET', '/api/donnees')).j.moi;
const jpg = new Uint8Array([0xff, 0xd8, 1, 2]), ph = (await photo(JP(5, 5, 5), jpg)).j.id; assert.match(ph, /\.jpg$/);
assert.equal((await photo(new Uint8Array([60, 115, 118, 103]))).j.erreur, 'image');
const grosse = n => { const o = new Uint8Array(n); o[0] = 0xff; o[1] = 0xd8; return o }; assert.equal((await photo(grosse(1048577), jpg)).j.erreur, 'image'); assert.equal((await photo(jpg, grosse(250001))).j.erreur, 'image');
{ const wp = new Uint8Array(Buffer.from('RIFF0000WEBPxx')), w = (await photo(wp)).j.id; assert.match(w, /\.webp$/); assert.equal((await go('GET', '/api/photos/' + w)).r.headers.get('content-type'), 'image/webp'); assert.equal((await photo(wp, jpg)).j.erreur, 'image'); await go('DELETE', '/api/photos/' + w); }
{ const x = await go('GET', `/api/photos/${ph}/grande`); assert.equal((await x.r.arrayBuffer()).byteLength, 5); assert.equal((await etatMoi()).octets, 9) }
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
assert(!JSON.stringify([v.j, await etat(), env._db.prepare('select * from preferences').all()]).includes(CLE.gemini), 'clé API visible');
assert.equal((await reg({})).s, 200); // clé conservée
assert.equal((await an('verifier', [neuf, ph])).s, 200);
assert.deepEqual(appels.at(-1).images, [Buffer.from([0xff, 0xd8, 9]).toString('base64'), Buffer.from(jpg).toString('base64')]);
assert.match(appels.at(-1).u, /gemini-3\.8-flash:generateContent$/); assert.equal(appels.at(-1).b.generationConfig.responseFormat.text.schema.type, 'object');
assert.equal((await an('autre', [neuf])).j.erreur, 'requete'); assert.equal((await an('chercher', [crypto.randomUUID() + '.jpg'])).j.erreur, 'photo_absente');
for (const [status, corps, code] of [[429, { error: { message: 'RESOURCE_EXHAUSTED' } }, 'quota'], [404, {}, 'modele'], [503, {}, 'occupe'], [400, { error: { message: 'User location is not supported for the API use.' } }, 'pays'], [200, { promptFeedback: { blockReason: 'SAFETY' } }, 'refus'], [200, {}, 'inconnu']]) { ia.reponse = { status, corps }; assert.equal((await an('chercher', [neuf])).j.erreur, code) }
// Similitude calculée par critères : 100 si tout est identique, 0 si trop peu de critères sont lisibles
{ const note = async c => { ia.reponse = { status: 200, corps: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ comparaisons: [{ n: 1, commun: 'a', difference: 'b', ...c }, null] }) }] } }] } }; const r = (await an('verifier', [neuf, ph])).j.comparaisons; ia.reponse = null; assert.equal(r.length, 1); return r[0].score };
  const tout = v => ({ tendance: v, volatilite: v, declencheur: v, position: v, oscillateur: v });
  assert.deepEqual([await note(tout(4)), await note(tout(2)), await note(tout(0)), await note({ ...tout(4), oscillateur: -1 }), await note({ ...tout(-1), tendance: 4, position: 4 }), await note({ ...tout(4), tendance: 0 }), await note({ ...tout(4), declencheur: 0 }), await note({})], [100, 50, 0, 100, 0, 0, 0, 0]);
  { ia.reponse = { status: 200, corps: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ comparaisons: [{ n: 1, ...tout(4), position: 0, oscillateur: 0, commun: '', difference: '' }] }) }] } }] } }; const r = (await an('verifier', [neuf, ph])).j.comparaisons[0]; ia.reponse = null; assert.deepEqual([r.score, r.scoreMt5], [70, 75]) } }
{ const R = { sim: 60, n: 5, win: 55 }, lu = async () => (await go('GET', '/api/donnees')).j.regles.auto; await go('PUT', '/api/regles', { ...R, auto: false }); assert.equal(await lu(), false); await go('PUT', '/api/regles', R); assert.equal(await lu(), false); await go('PUT', '/api/regles', { ...R, auto: true }); assert.equal(await lu(), true);
  const pt = async () => (await go('GET', '/api/donnees')).j.regles.poids; await go('PUT', '/api/regles', { ...R, poids: [20, 20, 0, 10, 10] }); await go('PUT', '/api/regles', R); assert.deepEqual(await pt(), [20, 20, 0, 10, 10]); await go('PUT', '/api/regles', { ...R, poids: [60, 1, 0, 0, 0] }); assert.equal(await pt(), null);
  const fr = async () => (await go('GET', '/api/donnees')).j.regles.frais; await go('PUT', '/api/regles', { ...R, frais: 7.5 }); await go('PUT', '/api/regles', R); assert.equal(await fr(), 7.5); await go('PUT', '/api/regles', { ...R, frais: 99 }); assert.equal(await fr(), 5) }
// Laboratoire : lancement, avancement, résultats, arrêt
{ ck = admin; const c8 = (await go('POST', '/api/mt5/lien', {})).j.code, L = Array.from({ length: 32 }, () => [100, 55, 10, 99]), ech = (o = {}) => serveur.fetch(new Request(O + '/api/mt5/echange', { method: 'POST', body: JSON.stringify({ v: 17, c: '80', reel: false, blocage: '', monnaie: 'USD', solde: 1000, risque: 2, gain: 1, pas: 3, resultats: [], symboles: [{ s: 'GOLD', d: 2, bid: 2000, ask: 2000.5, a: '0'.repeat(9), v: '0'.repeat(9) }], ...o }), headers: { Authorization: 'Bearer ' + c8 } }), env).then(r => r.text()), lab = async () => (await go('GET', '/api/mt5')).j.labo, lancer = () => go('POST', '/api/mt5/labo', {}).then(r => r.j.erreur || r.j.labo?.statut);
  assert.equal(await lancer(), 'mt5_absent'); await ech({ v: 16 }); assert.equal(await lancer(), 'mt5_ancien'); await ech(); assert.equal(await lancer(), 'attente'); const id = (await ech()).match(/LABO\|([0-9a-f]{24})/)[1];
  assert.equal(await ech({ labo: { id, e: 1, n: 5000, r: [] } }), 'OK'); let r = await lab(); assert.deepEqual([r.statut, r.lues, r.id, r.resultats], ['cours', 5000, undefined, []]); assert.equal(await ech({ labo: { id: 'a'.repeat(24), e: 1 } }), 'OK\nLABOFIN|' + 'a'.repeat(24));
  assert.equal(await ech({ labo: { id, e: 3, n: 9, d: 1451606400, w: '', r: L } }), 'OK'); r = await lab(); assert.deepEqual([r.statut, r.premiere, r.souci, r.resultats], ['fini', 1451606400, '', L]); assert.equal(await ech({ labo: { id, e: 3, r: L } }), 'OK\nLABOFIN|' + id); assert.equal(await ech(), 'OK');
  assert.equal(await lancer(), 'attente'); await go('DELETE', '/api/mt5/labo'); assert.equal(await lab(), null); assert.equal(await ech(), 'OK') }
// Trades ouverts à la main dans MT5
{ ck = admin; const c7 = (await go('POST', '/api/mt5/lien', {})).j.code, S = { s: 'GOLD', d: 2, bid: 2000, ask: 2000.5, a: '0'.repeat(9), v: '0'.repeat(9) }, H = Math.floor(Date.now() / 1000) - 60, PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(3000, 5)]);
  const ech = (o = {}) => serveur.fetch(new Request(O + '/api/mt5/echange', { method: 'POST', body: JSON.stringify({ v: 12, c: '70', reel: false, blocage: '', monnaie: 'USD', solde: 1000, risque: 2, gain: 1, pas: 3, resultats: [], symboles: [S], ...o }), headers: { Authorization: 'Bearer ' + c7 } }), env).then(r => r.text()).then(x => x.split('\n'));
  const pos = (o = {}) => ({ t: '501', s: 'GOLD', a: false, v: .1, p: 2000, sl: 2010, tp: 1990, h: H, r: 100, f: false, u: 'M30', c: '-0.8|1.6|0.5|2.25', ...o }), photo = (t, b = PNG) => serveur.fetch(new Request(O + '/api/mt5/position', { method: 'POST', body: b, headers: { Authorization: 'Bearer ' + c7, 'X-Position': t } }), env).then(r => r.status);
  const mains = async () => (await go('GET', '/api/donnees')).j.trades.filter(t => t.mt5?.manuel), un = async t => (await mains()).find(x => x.mt5.ticket === t), n0 = (await go('GET', '/api/donnees')).j.trades.length;
  assert.deepEqual(await ech({ v: 11, positions: [pos()] }), ['OK']); assert.equal((await mains()).length, 0); await ech(); await go('GET', '/api/mt5?tz=60');
  assert.deepEqual(await ech({ positions: [pos()] }), ['OK', 'SUIVRE|501', 'VUS|501', `POSITION|501|GOLD|M30|${H}`]); await ech({ positions: [pos({ r: 5 })] }); let t = await un('501'); assert.equal((await mains()).length, 1);
  assert.deepEqual([t.actif, t.sens, t.ut, t.resu, t.pnl, t.photo, t.date, t.mt5.risque, t.mt5.demo, t.mes[0], t.mes[3], t.mes[4]], ['XAU/USD', 'vente', 'M30', 'ouvert', null, null, new Date((H + 3600) * 1000).toISOString().slice(0, 16), 100, true, .8, 2.25, .5]); const p0 = (await go('GET', '/api/mt5')).j.photos;
  assert.equal(await photo('501', 'Photo impossible'), 200); assert.match((await ech()).join(), /POSITION\|501/); assert.equal(await photo('501'), 200); t = await un('501'); assert(t.photo); assert.equal((await go('GET', '/api/mt5')).j.photos, p0 + 1); assert.deepEqual(await ech(), ['OK', 'SUIVRE|501']); await photo('501'); assert.equal((await un('501')).photo, t.photo); assert.equal(await photo('999'), 200);
  await go('PUT', '/api/trades/' + t.id, { ...t, com: 'à la main', photo: null }); t = await un('501'); assert(t.photo && t.com === 'à la main' && t.mt5.manuel && t.mes);
  await ech({ fermetures: [{ t: '501', g: 98.5, f: H + 50 }] }); t = await un('501'); assert.deepEqual([t.resu, t.pnl, t.mt5.risque, t.mt5.auto], ['gagne', 98.5, 100, true]); assert.equal((await go('POST', `/api/trades/${t.id}/completer`, { com: 'bien', erreurs: [] })).s, 200); await ech({ positions: [pos()] }); assert.equal((await mains()).length, 1);
  // Sans stop, le risque vient plus tard ; un trade retiré du journal n'y revient pas ; autre graphique ouvert trop tôt : pas de photo fausse
  await ech({ positions: [pos({ t: '502', s: 'EURUSD#', a: true, sl: 0, r: 0, u: 'H6', c: '' })] }); t = await un('502'); assert.deepEqual([t.actif, t.ut, t.mt5.risque, t.mes], ['EUR/USD', 'M30', null, undefined]); await ech({ positions: [pos({ t: '502', sl: 1.09, r: 12 })] }); t = await un('502'); assert.deepEqual([t.mt5.risque, t.mt5.stop], [12, 1.09]);
  await photo('502', 'TROP TARD'); assert(!(await ech()).some(x => /^POSITION/.test(x))); await go('DELETE', '/api/trades/' + t.id); assert.match((await ech({ positions: [pos({ t: '502' })] })).join(), /VUS\|502/); assert.equal(await un('502'), undefined);
  // Ouvert et fermé entre deux échanges : inscrit puis clôturé ; un trade d'avant l'installation est ignoré
  assert.deepEqual((await ech({ positions: [pos({ t: '503', f: true, h: H + 120 }), pos({ t: '504', f: true, h: H - 86400 }), { t: 'x' }, null] }))[2], 'VUS|503,504'); await ech({ fermetures: [{ t: '503', g: -101, f: H + 130 }] }); t = await un('503'); assert.deepEqual([t.resu, t.pnl], ['perdu', -101]); assert.equal(await un('504'), undefined);
  // Fermé sans stop : la somme risquée s'ajoute une fois, même après le commentaire ; jamais quand MT5 la connaît
  { await ech({ positions: [pos({ t: '505', sl: 0, r: 0, c: '' })] }); await ech({ fermetures: [{ t: '505', g: -12, f: H + 99 }] }); t = await un('505'); const c = x => go('POST', `/api/trades/${t.id}/completer`, x).then(r => r.j.erreur || 'ok'); assert.equal(t.mt5.risque, null); assert.equal(await c({ com: 'sans stop', erreurs: [] }), 'ok'); assert.equal(await c({ risque: -5 }), 'requete'); assert.equal(await c({ risque: 24 }), 'ok'); assert.equal(await c({ risque: 30 }), 'verrouille'); t = await un('505'); assert.deepEqual([t.risque, t.com, t.resu], [24, 'sans stop', 'perdu']); t = await un('503'); assert.equal(await c({ risque: 24 }), 'verrouille') }
  // La comparaison faite juste avant rejoint le trade, une fois ; trop vieille ou d'un autre sens, elle reste à part. Puis réunion des doublons
  { const A = { titre: 'Pas concluant', n: 12, taux: 55 }, avis = (x = {}) => go('POST', '/api/mt5/avis', { actif: 'XAU/USD', sens: 'vente', avis: A, conditions: { n: 3, manque: ['Patience'] }, age: 120000, ...x }).then(r => r.s), ouvre = async (k, x = {}) => { await ech({ positions: [pos({ t: k, sl: 0, r: 0, c: '', ...x })] }); return un(k) };
    assert.equal(await avis(), 200); assert.equal((await ouvre('510', { a: true })).avis, null); t = await ouvre('511'); assert.deepEqual([t.avis, t.conditions], [A, { n: 3, manque: ['Patience'] }]); assert.equal((await ouvre('512')).avis, null); await avis({ age: 35 * 6e4 }); assert.equal((await ouvre('513')).avis, null); await avis({ age: 0 }); assert.equal((await ouvre('514', { h: H - 600 })).avis, null); assert.equal(await avis({ actif: '' }), 400);
    const main = async (x = {}) => { const i = crypto.randomUUID(); assert.equal((await go('PUT', '/api/trades/' + i, { actif: 'XAU/USD', sens: 'vente', ut: 'M30', date: (await un('512')).date, resu: 'perdu', pnl: -12, com: 'saisi', avis: A, erreurs: [], ...x })).s, 200); return i }, reunir = (k, autre, distinct) => go('POST', `/api/trades/${k}/reunir`, { autre, distinct }).then(r => r.j.erreur || 'ok'), nb = async () => (await go('GET', '/api/donnees')).j.trades.length;
    const k = (await un('512')).id, i = await main(), n = await nb(); assert.equal(await reunir(i, k), 'doublon'); assert.equal(await reunir(k, await main({ sens: 'achat' })), 'doublon'); assert.equal(await reunir(k, await main({ date: '2020-01-01T10:00' })), 'doublon'); assert.equal(await reunir(k, 'x'), 'requete'); { const moi = ck; ck = ckAwa; assert.equal(await reunir(k, i), 'doublon'); ck = moi }
    assert.equal(await reunir(k, i, true), 'ok'); assert.deepEqual((await un('512')).mt5.distincts, [i]); assert.equal(await reunir(k, i), 'ok'); assert.equal(await nb(), n + 1); t = await un('512'); assert.deepEqual([t.com, t.avis, t.resu, t.pnl, t.mt5.ticket], ['saisi', A, 'ouvert', null, '512']); assert.equal(await reunir(k, i), 'doublon');
    await ech({ fermetures: [{ t: '512', g: 20, f: H + 99 }] }); assert.equal((await un('512')).resu, 'gagne'); assert.equal(await reunir(k, await main()), 'doublon'); env._db.prepare("delete from journal where json_extract(doc, '$.com') = 'saisi'").run(); env._db.prepare("delete from positions where ticket like '51_'").run() }
  // Ordre du journal sans photo : MT5 la prend après 45 secondes
  { S.a = '1'.repeat(9); await ech(); const i = crypto.randomUUID(), r = await go('POST', '/api/mt5/ordre', { id: i, symbole: 'GOLD', sens: 'achat', stop: 1990, journal: { ut: 'H1', date: '2027-01-01T10:00', tz: 60 } }); assert.equal(r.s, 200, r.j.erreur); assert.match((await ech())[0], /^ORDRE/);
    assert(!(await ech({ resultats: [{ id: i, ok: true, m: 'x', lots: .02, prix: 2000, stop: 1990, objectif: 2010, ticket: '600', risque: 19.4 }] })).some(x => /^POSITION.600/.test(x))); const o = async () => (await go('GET', '/api/donnees')).j.trades.find(t => t.id === i); assert.equal((await o()).mt5.risque, 19.4);
    env._db.prepare("delete from positions where ticket in ('503', '505')").run(); env._db.prepare("update positions set vue = vue - 50000 where ticket = '600'").run(); assert.match((await ech()).join(), /POSITION\|600\|GOLD\|H1\|/); await photo('600'); assert((await o()).photo); env._db.prepare('delete from journal where id = ?').run(i); env._db.prepare("delete from ordres where id = ?").run(i) }
  env._db.prepare("delete from journal where json_extract(doc, '$.mt5.manuel') = 1").run(); env._db.prepare('delete from positions').run(); env._db.prepare('delete from suivis').run(); for (const p of env._db.prepare("select id, compte from photos where lieu = 'petite'").all()) { env._kv.delete(p.compte + '/' + p.id); env._db.prepare('delete from photos where id = ?').run(p.id) } assert.equal((await go('GET', '/api/donnees')).j.trades.length, n0) }
// Rejeu du passé : lancement, trades sans doublon, cloisonnement, arrêt, effacement
{ ck = admin; const c6 = (await go('POST', '/api/mt5/lien', {})).j.code, S = { s: 'GOLD', d: 2, bid: 2000, ask: 2000.5, a: '0'.repeat(9), v: '0'.repeat(9) }, ech6 = (r, v = 8) => serveur.fetch(new Request(O + '/api/mt5/echange', { method: 'POST', body: JSON.stringify({ v, reel: false, blocage: '', monnaie: 'USD', solde: 1000, risque: 2, gain: 2, pas: 3, resultats: [], symboles: [S], rejeu: r }), headers: { Authorization: 'Bearer ' + c6 } }), env).then(r => r.text());
  const lancer = (x = {}) => go('POST', '/api/mt5/rejeu', { mois: 12, tz: 60, ...x }).then(r => r.j), rj = async () => (await go('GET', '/api/mt5')).j.rejeu, tr = async () => (await go('GET', '/api/donnees')).j.trades.filter(t => t.rejeu), avant = (await go('GET', '/api/donnees')).j.trades.length, PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(3000, 5)]);
  assert.equal((await lancer()).erreur, 'mt5_absent'); await ech6(undefined, 7); assert.equal((await lancer()).erreur, 'mt5_ancien'); assert.equal(await ech6(), 'OK'); assert.equal((await lancer({ mois: 5 })).erreur, 'requete'); assert.equal((await lancer({ mois: 120 })).erreur, 'mt5_ancien'); { const r = (await lancer()).rejeu; assert.deepEqual([r.statut, r.version], ['attente', 4]) } assert.equal((await lancer()).erreur, 'rejeu_existe');
  const id = (await ech6()).match(/^OK\nREJEU\|([0-9a-f]{24})\|12$/)[1], T = 1780300800, ligne = (o = {}) => { const d = { s: 'GOLD', sens: 'vente', t: T, fin: T + 7200, r: 2, ...o }; return [d.s, d.sens, d.t, d.fin, 2000, 2010, 1980, 1980, d.r, 41.2, -0.8, 39.5, 1.6, 72].join('|') };
  const env6 = (l, { i = id, code = c6, corps = PNG } = {}) => serveur.fetch(new Request(O + '/api/mt5/rejoue', { method: 'POST', body: corps, headers: { Authorization: 'Bearer ' + code, 'X-Rejeu': i, 'X-Trade': l } }), env).then(r => r.status);
  assert.equal(await env6(ligne(), { code: '0'.repeat(48) }), 401); assert.equal(await env6(ligne(), { i: 'x' }), 410); assert.equal(await env6('GOLD|vente'), 400); assert.equal(await env6(ligne({ sens: 'x' })), 400); assert.equal(await env6(ligne({ r: 'a' })), 400);
  assert.equal(await env6(ligne()), 200); assert.equal(await env6(ligne()), 200); assert.equal(await env6(ligne({ t: T + 86400, fin: T + 90000, r: -1 })), 200); let l = await tr(); assert.equal(l.length, 2); const g = l.find(t => t.resu === 'gagne'); assert.deepEqual([g.actif, g.sens, g.ut, g.date, g.pnl, l.find(t => t.resu === 'perdu').pnl], ['XAU/USD', 'vente', 'M30', '2026-06-01T09:00', 40, -20]); assert.match(g.sig, /baissière : RSI \(34\) à 41.*0,8 ATR.*pente nette.*1,6 ATR/); assert(g.sig.length <= 700);
  { const p = await serveur.fetch(new Request(O + `/api/photos/${g.photo}/grande`, { headers: { Cookie: ck } }), env); assert.equal(p.status, 200); assert.equal((await p.arrayBuffer()).byteLength, PNG.length) }
  assert.equal(await ech6({ id, e: 2, k: 1, fait: 2, total: 5, rates: 0, m: '', f: [9, 8, 7, 6, 5, 5, 5, 5, 5], o: [[5, 3, 1.25], [5, 2, 'x'], null], d: [['GOLD', 5, 3, 1.25, 1480000000], ['EURUSD', -1, 'x', null, -4]], a: [[2017, 5, 3, 1.25], null], p: [4, 3.5], b: [1000, 3288, 50], w: 'GOLD,EURUSD' }), 'OK'); let r = await rj(); assert.deepEqual([r.bougies, r.ignores], [[1000, 3288, 50], ['XAU/USD', 'EUR/USD']]); assert.deepEqual([r.devises, r.annees, r.pire], [[['XAU/USD', 5, 3, 1.25, 1480000000], ['EUR/USD', 0, 0, 0, 0]], [[2017, 5, 3, 1.25], [0, 0, 0, 0]], [4, 3.5]]); assert.deepEqual(r.objectifs, [[5, 3, 1.25], [5, 2, 0], [0, 0, 0]]); assert.deepEqual([r.statut, r.fait, r.total, r.filtres[0], r.id], ['cours', 2, 5, 9, undefined]); assert.equal(await ech6({ id: 'a'.repeat(24), e: 1, f: [] }), 'OK\nARRET|' + 'a'.repeat(24));
  { // Vrai lot : 20 $ de risque, 1 000 $ perdus par lot entier, pas de 0,01 ; puis lot arrondi, puis lot trop petit
    const lot = async (t, q, pnl, lots) => { assert.equal(await env6(ligne({ t, fin: t + 60, r: 1 }) + '|' + q), 200); const x = (await tr()).find(y => y.date === new Date((t + 3600) * 1000).toISOString().slice(0, 16)); assert.deepEqual([x.pnl, x.rejeu.lots], [pnl, lots]); await go('GET', '/api/donnees') };
    await lot(T + 864000, '1000|0.01|0.01|50', 20, .02); await lot(T + 864600, '730|0.01|0.01|50', 14.6, .02); await lot(T + 865200, '9000|0.01|0.01|50', 20, 0);
    const liste = (x, i = id) => serveur.fetch(new Request(O + '/api/mt5/rejoue/liste', { method: 'POST', body: x, headers: { Authorization: 'Bearer ' + c6, 'X-Rejeu': i } }), env).then(async r => [r.status, await r.text()]);
    assert.deepEqual(await liste(`GOLD|vente|${T}\nGOLD|achat|${T}\nGOLD|vente|${T + 864600}\n`), [200, '101']); assert.equal((await liste('x', 'y'))[0], 410);
    // Critères 6 à 10 : avec la photo, ou ajoutés ensuite aux trades déjà présents, sans jamais remplacer les premiers
    const mesDe = async t => (await tr()).find(y => y.date === new Date((t + 3600) * 1000).toISOString().slice(0, 16)).mes; assert.equal(await env6(ligne({ t: T + 872100, fin: T + 872200 }) + '|1000|0.01|0.01|50|-0.8|1.6|0.5|2.25'), 200); assert.deepEqual(await mesDe(T + 872100), [.8, 1.6, 10.25, 2.25, .5]);
    assert.equal(await mesDe(T), undefined); assert.deepEqual(await liste(`GOLD|vente|${T}|-1.2|2|-1|3\nGOLD|achat|${T}|1|1|1|1\nGOLD|vente|${T + 872100}|9|9|9|9\nGOLD|vente|${T + 864600}|\n`), [200, '1011']); assert.deepEqual([await mesDe(T), await mesDe(T + 872100), await mesDe(T + 864600)], [[1.2, 2, 8, 3, null], [.8, 1.6, 10.25, 2.25, .5], undefined]);
    S.ca = '0.8|1.5|9.99|2'; S.cv = ''; await ech6(undefined, 11); { const s = (await go('GET', '/api/mt5')).j.etat; assert.deepEqual([s.mes, s.symboles[0].ca.filter((_, k) => k !== 2), s.symboles[0].cv], [true, [.8, 1.5, 2, 9.99], null]) } delete S.ca; delete S.cv; await ech6();
    // Limite du jour : la photo suivante attend demain, le Rejeu reste en cours, et rien n'est perdu
    env._db.prepare("update compteurs set total = 900 where cle like 'rejeu:%'").run(); assert.equal(await env6(ligne({ t: T + 9e5, fin: T + 9e5 })), 429); assert.equal(await env6(ligne()), 200); assert.notEqual((await rj()).statut, 'erreur');
    await ech6({ id, e: 2, k: 1, fait: 5, total: 9, j: true, f: [9] }); assert.equal((await rj()).attend, true); env._db.prepare("delete from compteurs where cle like 'rejeu:%'").run(); assert.equal(await env6(ligne({ t: T + 9e5, fin: T + 9e5 })), 200);
    await go('DELETE', '/api/mt5/rejeu/arret', {}); assert.equal((await lancer({ reprendre: true })).erreur, 'mt5_ancien'); await ech6(undefined, 10); assert.equal((await lancer({ reprendre: true })).rejeu.statut, 'attente'); assert.match(await ech6(undefined, 10), new RegExp(`REJEU\\|${id}\\|12`)); assert.equal((await lancer({ reprendre: true })).erreur, 'requete');
    for (const t of (await tr()).filter(x => ![T, T + 86400].some(s => x.date === new Date((s + 3600) * 1000).toISOString().slice(0, 16)))) { env._db.prepare('delete from journal where id = ?').run(t.id); env._db.prepare('delete from photos where id = ?').run(t.photo); for (const k of [...env._kv.keys()]) if (k.includes(t.photo)) env._kv.delete(k) } }
  await ech6({ id, e: 3, k: 1, fait: 5, total: 5, rates: 1, m: '', f: [9] }); assert.equal((await rj()).statut, 'fini'); assert.equal(await env6(ligne({ t: T + 5 })), 410); assert.equal((await lancer()).erreur, 'rejeu_existe');
  ck = ckAwa; assert.equal((await go('DELETE', '/api/mt5/rejeu', {})).j.reste, false); ck = admin; assert.equal((await tr()).length, 2); const kv = env._kv.size; assert.equal((await go('DELETE', '/api/mt5/rejeu', {})).j.reste, false); assert.equal((await tr()).length, 0); assert.equal((await go('GET', '/api/donnees')).j.trades.length, avant); assert.equal(env._kv.size, kv - 2); assert.equal(await rj(), null);
  await ech6(undefined, 10); await lancer({ mois: 120 }); const id2 = (await ech6(undefined, 10)).match(/REJEU\|(\w+)\|120$/)[1]; assert.equal((await go('DELETE', '/api/mt5/rejeu/arret', {})).j.rejeu.statut, 'arret'); assert.equal(await ech6({ id: id2, e: 1, f: [] }), 'OK\nARRET|' + id2); assert.equal(await ech6(), 'OK'); await go('DELETE', '/api/mt5/rejeu', {}); }
// Modèle surchargé : deux essais, puis Flash-Lite, et le modèle en panne est évité ensuite
{ ia.reponse = null; const essais = async f => { const n = appels.length, r = await f(); return [r.j, appels.slice(n).map(a => a.u.match(/models\/(.*):/)[1])] }, F = 'gemini-3.8-flash', L = 'gemini-3.5-flash-lite', reelle = Date.now;
  Date.now = () => reelle() + 6 * 60_000; ia.panne = [/3\.8-flash:/, 503]; let [j, m] = await essais(() => an('chercher', [neuf])); assert.deepEqual([j.lisible, j.secours, m], [true, 'Gemini 3.5 Flash-Lite', [F, F, L]]);
  [j, m] = await essais(() => an('chercher', [neuf])); assert.deepEqual([j.secours, m], ['Gemini 3.5 Flash-Lite', [L]]);
  Date.now = () => reelle() + 12 * 60_000; ia.panne = [/3\.8-flash:/, 429]; [j, m] = await essais(() => an('chercher', [neuf])); assert.deepEqual([j.secours, m], ['Gemini 3.5 Flash-Lite', [F, L]]);
  ia.panne = null; [j, m] = await essais(() => an('chercher', [neuf])); assert.deepEqual([j.secours, m], [undefined, [F]]); Date.now = reelle }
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
assert.equal((await go('PUT', '/api/moi', { actuelle: PB, preuve: PC })).j.erreur, 'mot_de_passe');
ck = ckAwa; assert.equal((await go('PUT', '/api/moi', { actuelle: PB, preuve: PC })).s, 200); assert.equal((await go('GET', '/api/donnees')).s, 401, 'ancienne session encore valable');
assert.equal((await entrer('awa', PB)).j.erreur, 'identifiants'); entre(await entrer('awa', PC)); const ck2 = ck;
// Administration : réinitialisation, inscriptions, suppression d'un compte avec ses photos
ck = admin; const ida = (await go('GET', '/api/comptes')).j.comptes.find(x => x.identifiant === 'awa'); assert.equal(ida.trades, 1); assert.equal(ida.empreinte, undefined);
await go('PUT', '/api/comptes/' + awa, { preuve: PB }); ck = ck2; assert.equal((await go('GET', '/api/donnees')).s, 401); entre(await entrer('awa', PB)); assert.equal((await go('GET', '/api/donnees')).j.moi.provisoire, true);
await go('PUT', '/api/moi', { actuelle: PB, preuve: PC }).then(entre); assert.equal((await go('GET', '/api/donnees')).j.moi.provisoire, false);
for (let i = 0; i < 3; i++) await photo(jpg); const avant = env._kv.size, ck3 = ck;
ck = admin; assert.equal((await go('PUT', '/api/inscriptions', { mode: 'fermees' })).s, 200); assert.equal((await inscrire('ali', PA, code)).j.erreur, 'inscriptions_fermees');
assert.notEqual((await go('PUT', '/api/inscriptions', { mode: 'code', renouveler: true })).j.code, code); assert.equal((await inscrire('ali', PA, code)).j.erreur, 'code_invitation');
await go('PUT', '/api/inscriptions', { mode: 'ouvertes' }); assert.equal((await inscrire('ali', PA)).s, 200);
assert.equal((await go('DELETE', '/api/moi', { actuelle: PA })).j.erreur, 'administrateur'); assert.equal((await go('DELETE', '/api/comptes/' + c.j.id)).s, 404);
assert.equal((await go('DELETE', '/api/comptes/' + awa)).j.fini, true); assert.equal(env._kv.size, avant - 6); ck = ck3; assert.equal((await go('GET', '/api/donnees')).s, 401);
for (const x of ['photos', 'journal', 'preferences', 'connexions', 'mouvements', 'mt5', 'ordres', 'suivis', 'positions', 'abonnements', 'messages']) assert.equal(env._db.prepare(`select count(*) n from ${x} where compte = ?`).get(awa).n, 0, x);
entre(await entrer('ali', PA)); assert.equal((await go('DELETE', '/api/moi', { actuelle: PB })).j.erreur, 'mot_de_passe'); assert.equal((await go('DELETE', '/api/moi', { actuelle: PA })).j.fini, true); assert.equal((await entrer('ali', PA)).j.erreur, 'identifiants');
// Backblaze : refus, connexion, déplacement, panne passagère, jeton expiré, quota, suppression
ck = admin; const lier = (id, cle) => go('POST', '/api/stockage/b2', { id, cle }), vieille = (await photo(JP(1, 2, 3))).j.id, vue = async () => (await go('GET', '/api/comptes')).j.stockage;
assert.equal((await lier(CLE_B2.id, 'K005mauvaise-cle-000000000')).j.erreur, 'b2_cle'); b2.bucketId = null; assert.equal((await lier(CLE_B2.id, CLE_B2.cle)).j.erreur, 'b2_bucket'); b2.bucketId = 'b1'; b2.droits = ['readFiles']; assert.equal((await lier(CLE_B2.id, CLE_B2.cle)).j.erreur, 'b2_droits'); b2.droits = ['readFiles', 'writeFiles', 'deleteFiles'];
{ const x = (await lier(CLE_B2.id, CLE_B2.cle)).j; assert.equal(x.b2, 'photos-journal'); assert.equal(x.aDeplacer, 1); assert.equal(b2.fichiers.size, 0); assert(!JSON.stringify(env._db.prepare('select * from serveur').all()).includes(CLE_B2.cle), 'clé Backblaze en clair') }
assert.equal((await go('POST', '/api/stockage/deplacer', {})).j.aDeplacer, 0); assert.equal(b2.fichiers.size, 1); assert(![...env._kv.keys()].some(k => k.startsWith('grande/'))); assert.equal((await (await go('GET', `/api/photos/${vieille}/grande`)).r.arrayBuffer()).byteLength, 5);
b2.panneEnvoi = 1; const nv = (await photo(JP(8, 8))).j.id; assert(nv); b2.expire = true; assert.equal((await go('GET', `/api/photos/${nv}/grande`)).s, 200);
b2.panneEnvoi = 2; { const k = env._kv.size; assert.equal((await photo(JP(9))).j.erreur, 'stockage'); assert.equal(env._kv.size, k, 'petite copie orpheline') } b2.panneEnvoi = 0;
b2.bucketId = 'b9'; assert.equal((await lier(CLE_B2.id, CLE_B2.cle)).j.erreur, 'b2_autre'); b2.bucketId = 'b1'; await lier(CLE_B2.id, CLE_B2.cle);
assert.equal((await go('PUT', '/api/stockage', { limiteMo: 10 })).j.limiteMo, 10); for (let i = 0; i < 9; i++) assert.equal((await photo(grosse(1048576), jpg)).s, 200); assert.equal((await photo(grosse(1048576), jpg)).j.erreur, 'quota_compte');
await go('DELETE', '/api/photos/' + nv); assert.equal(b2.fichiers.size, 10); assert.equal((await vue()).photos, 10);
await go('PUT', '/api/stockage', { limiteMo: 500 }); assert.equal((await inscrire('zoe', PA)).s, 200); const zoe = entre(await entrer('zoe', PA)).j.id; for (let i = 0; i < 14; i++) await photo(JP(i)); assert.equal(b2.fichiers.size, 24);
ck = admin; assert.equal((await go('DELETE', '/api/comptes/' + zoe)).j.fini, false); assert.equal((await go('DELETE', '/api/comptes/' + zoe)).j.fini, true); assert.equal(b2.fichiers.size, 10);
ck = admin; assert.equal((await go('GET', '/api/donnees')).j.trades.length, 1); await go('POST', '/api/deconnexion', {}); assert.equal((await go('GET', '/api/donnees')).s, 401);
const recup = (identifiant, code) => go('POST', '/api/recuperation', { identifiant, preuve: PB, code }); assert.equal((await recup('daouda', 'faux')).j.erreur, 'recuperation'); assert.equal((await recup('awa', env.CLE_SECRETE)).j.erreur, 'recuperation');
entre(await recup('daouda', env.CLE_SECRETE)); assert.equal((await go('GET', '/api/donnees')).j.trades.length, 1); assert.equal((await entrer('daouda', PA)).j.erreur, 'identifiants'); assert.equal((await entrer('daouda', PB)).s, 200);
{ const x = PA; for (let i = 0; i < 1; i++) await go('PUT', '/api/moi', { actuelle: PB, preuve: x }) }
ck = '';
let s; for (let i = 0; i < 12; i++) s = (await entrer('daouda', PB)).j.erreur; assert.equal(s, 'essais'); assert.equal((await entrer('daouda', PA)).j.erreur, 'essais');
// CLE_SECRETE retirée alors que des comptes existent : on s'arrête au lieu de créer une autre clé
env.CLE_SECRETE = 'court'; assert.equal((await go('GET', '/api/etat')).j.erreur, 'configuration');
// Sans CLE_SECRETE : la clé se crée toute seule et ne change plus
{
  const e = environnement({ CLE_SECRETE: undefined }), f = async (p, b) => { const r = await serveur.fetch(new Request(O + '/api/' + p, b ? { method: 'POST', body: JSON.stringify(b), headers: { Origin: O } } : {}), e); return { s: r.status, j: await r.json() } };
  const lire = () => e._db.prepare("select doc from serveur where cle = 'cle'").get().doc, x = { identifiant: 'daouda', preuve: PA };
  const [u, v] = await Promise.all([f('etat'), f('etat')]); assert.equal(u.j.installe, false); assert.equal(v.s, 200);
  const k = lire(); assert.match(k, /^[0-9a-f]{64}$/);
  for (const code of ['', 'undefined', 'null', k, 'AAAA-BBBB-CCCC-DDDD']) assert.equal((await f('inscription', { ...x, code })).j.erreur, 'code_installation');
  if (process.env.CODE_INSTALLATION) {
    assert.equal((await f('inscription', { ...x, code: process.env.CODE_INSTALLATION.toLowerCase() })).s, 200);
    assert.equal((await f('inscription', { identifiant: 'pirate', preuve: PB, code: process.env.CODE_INSTALLATION })).j.erreur, 'code_invitation');
    for (const code of ['', 'undefined', 'null', process.env.CODE_INSTALLATION]) assert.equal((await f('recuperation', { ...x, preuve: PB, code })).j.erreur, 'recuperation');
    e.BASE = { ...e.BASE }; assert.equal((await f('connexion', x)).s, 200); // nouveau démarrage du serveur
    e.CLE_SECRETE = 'ajoutee-plus-tard-0123456789'; e.BASE = { ...e.BASE }; assert.equal((await f('connexion', x)).s, 200); assert.equal(lire(), k);
    assert.equal((await f('recuperation', { ...x, preuve: PB, code: e.CLE_SECRETE })).s, 200); assert.equal((await f('connexion', { ...x, preuve: PB })).s, 200);
    console.log("Code d'installation : tests réussis");
  }
}
// Plan de trading : compte administrateur seulement, une seule fois, sans écraser ce qui existe
{
  const e = environnement(); let k = '';
  const f = async (m, p, b) => { const r = await serveur.fetch(new Request(O + '/api/' + p, { method: m, body: b && JSON.stringify(b), headers: { ...(m === 'GET' ? {} : { Origin: O }), Cookie: k } }), e); const c = r.headers.get('set-cookie'); if (c) k = c.split(';')[0]; return r.json() };
  const lu = async () => (await f('GET', 'donnees')).regles, regles = { sim: 60, n: 5, win: 55, dev: '$', capital: 500 };
  await f('POST', 'inscription', { identifiant: 'daouda', preuve: PA, code: e.CLE_SECRETE }); await f('PUT', 'regles', { ...regles, perteJour: 20 });
  let r = await lu(); assert.equal(r.conditions.length, 10); assert(r.conditions.every(x => x.length <= 80)); assert.equal(r.erreurs.length, 10); assert(r.conditions[5].includes('70')); assert(r.erreurs.every(x => x.length <= 40)); assert.deepEqual([r.capital, r.perteJour], [500, 20]);
  await f('PUT', 'regles', { ...r, conditions: [], erreurs: ['a'] }); r = await lu(); assert.deepEqual([r.conditions, r.erreurs], [[], ['a']]);
  e._db.prepare("delete from preferences where cle = 'plan'").run(); await f('PUT', 'regles', { ...r, conditions: ['à moi'] }); r = await lu(); assert.deepEqual([r.conditions, r.erreurs], [['à moi'], ['a']]);
  // Plan révisé : l'ancienne liste est remplacée, les lignes personnelles restent, une seule fois
  const src = await import('node:fs').then(x => x.readFileSync(new URL('../serveur/plan.js', import.meta.url), 'utf8')), anc = eval(src.match(/const ANCIENNES = (\[[^]*?\]);/)[1]), neuves = eval(src.match(/const CONDITIONS = (\[[^]*?\]);/)[1]), err = eval(src.match(/const ANCIENNES_ERREURS = (\[[^]*?\]);/)[1]), oublier = () => e._db.prepare("delete from preferences where cle = 'plan2'").run();
  oublier(); await f('PUT', 'regles', { ...r, conditions: anc, erreurs: err }); r = await lu(); assert.deepEqual(r.conditions, neuves); assert.equal(r.erreurs.length, 10);
  oublier(); await f('PUT', 'regles', { ...r, conditions: ['à moi', anc[4], anc[5], anc[6]], erreurs: ['z'] }); r = await lu(); assert.deepEqual([r.conditions, r.erreurs], [['à moi', neuves[5], neuves[6], neuves[9]], ['z']]);
  e._db.prepare("delete from preferences where cle = 'plan3'").run(); await f('PUT', 'regles', { ...r, conditions: ['à moi', 'Stop au-delà de la compression, objectif à 2 fois le risque'] }); assert.deepEqual((await lu()).conditions, ['à moi', neuves[7]]);
  await f('PUT', 'regles', { ...r, conditions: anc }); assert.deepEqual((await lu()).conditions, anc);
  const code = (await f('GET', 'comptes')).inscriptions.code; k = ''; await f('POST', 'inscription', { identifiant: 'awa', preuve: PB, code }); assert.equal(await lu(), null);
}
console.log('Serveur : tests réussis');
