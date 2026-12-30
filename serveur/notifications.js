// Notifications sur le téléphone (Web Push). Le message lui-même ne passe pas par Google ou Mozilla :
// la notification est vide, et l'application vient lire son texte ici, avec la session de l'utilisateur.
import { randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
export const TABLES = [
  'create table if not exists abonnements (point text primary key, compte text not null, cree integer not null)',
  'create table if not exists messages (id text primary key, compte text not null, titre text not null, corps text not null, cree integer not null)',
  'create index if not exists messages_compte on messages (compte, cree)',
];
// Seulement les services de notification des navigateurs
const HOTES = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
const b64 = x => Buffer.from(x).toString('base64url'), ES = { name: 'ECDSA', namedCurve: 'P-256' };

async function cles(B) {
  const lire = async () => { const r = await B.prepare("select doc from serveur where cle = 'vapid'").first(); return r && JSON.parse(r.doc) };
  let k = await lire(); if (k) return k;
  const p = await crypto.subtle.generateKey(ES, true, ['sign', 'verify']), d = { pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey))), priv: await crypto.subtle.exportKey('jwk', p.privateKey) };
  await B.prepare("insert into serveur (cle, doc) values ('vapid', ?) on conflict (cle) do nothing").bind(JSON.stringify(d)).run();
  return lire();
}
async function jeton(k, origine) {
  const t = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64(JSON.stringify({ aud: origine, exp: Math.floor(Date.now() / 1000) + 6 * 3600, sub: 'https://github.com/Daouda226/journal-de-trading' }));
  const c = await crypto.subtle.importKey('jwk', k.priv, ES, false, ['sign']);
  return t + '.' + b64(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, c, new TextEncoder().encode(t))));
}
// unique : le même événement n'est annoncé qu'une fois
export async function notifier(B, compte, unique, titre, corps) {
  const l = (await B.prepare('select point from abonnements where compte = ? limit 10').bind(compte).all()).results; if (!l.length) return 0;
  const t = Date.now();
  if (!await B.prepare('insert into compteurs (cle, total, fin) values (?, 1, ?) on conflict (cle) do nothing returning cle').bind(`notif:${compte}:${unique}`, t + 2 * 864e5).first()) return 0;
  await B.batch([B.prepare('delete from messages where cree < ?').bind(t - 864e5), B.prepare('insert into messages (id, compte, titre, corps, cree) values (?, ?, ?, ?, ?)').bind(randomUUID(), compte, titre.slice(0, 80), corps.slice(0, 250), t)]);
  const k = await cles(B); let n = 0;
  await Promise.all(l.map(async ({ point }) => {
    try {
      const r = await fetch(point, { method: 'POST', headers: { Authorization: `vapid t=${await jeton(k, new URL(point).origin)}, k=${k.pub}`, TTL: '900', Urgency: 'high' }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
      if (r.ok) n++; else if (r.status === 404 || r.status === 410) await B.prepare('delete from abonnements where point = ?').bind(point).run(); else console.error('Notification', r.status);
    } catch (e) { console.error(e) }
  }));
  return n;
}
export async function vue(B, compte) {
  const m = await B.prepare('select id, titre, corps from messages where compte = ? and cree > ? order by cree desc limit 5').bind(compte, Date.now() - 9e5).all();
  return { cle: (await cles(B)).pub, messages: m.results, points: (await B.prepare('select point from abonnements where compte = ?').bind(compte).all()).results.map(x => x.point) };
}
export async function abonner(B, compte, point, Erreur) {
  if (typeof point !== 'string' || point.length > 1000 || !HOTES.test(point)) throw new Erreur('notification');
  if ((await B.prepare('select count(*) as n from abonnements where compte = ? and point <> ?').bind(compte, point).first()).n >= 10) throw new Erreur('notification');
  await B.prepare('insert into abonnements (point, compte, cree) values (?1, ?2, ?3) on conflict (point) do update set compte = ?2, cree = ?3').bind(point, compte, Date.now()).run();
}
export const desabonner = (B, compte, point) => B.prepare('delete from abonnements where compte = ? and point = ?').bind(compte, String(point ?? '')).run();

// Appelé toutes les 5 minutes : prévient une demi-heure avant chaque annonce importante
export async function annoncer(B, lireAnnonces) {
  const t = Date.now();
  for (const { compte } of (await B.prepare('select distinct compte from abonnements limit 200').all()).results) try {
    const groupes = {};
    for (const e of (await lireAnnonces(compte))?.events || []) { const d = e.heure ? Date.parse(e.heure) - t : -1; if (d > 0 && d <= 32 * 6e4) (groupes[e.heure] ||= []).push(e) }
    for (const [h, l] of Object.entries(groupes)) await notifier(B, compte, 'annonce:' + h, `Annonce importante dans ${Math.round((Date.parse(h) - t) / 6e4)} min`, `${h.slice(11, 16)} GMT. ${l.map(e => e.devise + ' : ' + e.nom).join(', ')}`);
  } catch (e) { console.error(e) }
}
