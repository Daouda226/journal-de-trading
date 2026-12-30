// Liaison avec MetaTrader 5. Le programme public/JournalDeTrading.mq5 interroge ce serveur, vérifie le plan et passe les ordres.
// Le serveur ne connaît ni le compte de courtage ni son mot de passe.
import { createHash, randomBytes } from 'node:crypto';
const hache = s => createHash('sha256').update('mt5.' + s).digest('hex');
export const TABLES = [
  'create table if not exists mt5 (compte text primary key, jeton text not null unique, etat text, vu integer not null default 0)',
  // statut : attente, envoye, execute, refuse, expire
  'create table if not exists ordres (id text primary key, compte text not null, doc text not null, statut text not null, cree integer not null, reponse text)',
  'create index if not exists ordres_compte on ordres (compte, cree)',
];
const REGLES = 9, VALIDE = 15_000, texte = (v, n) => String(v ?? '').replace(/[\u0000-\u001f|]/g, ' ').slice(0, n), nombre = v => Number.isFinite(v) ? v : 0;
// GOLD, XAUUSDm, EURUSD# ou EURUSDmicro : même écriture que dans l'application
const devise = s => { const b = s.toUpperCase().replace(/[^A-Z0-9]/g, ''); return b.startsWith('GOLD') ? 'XAU/USD' : b.startsWith('SILVER') ? 'XAG/USD' : /^[A-Z]{6}/.test(b) ? b.slice(0, 3) + '/' + b.slice(3, 6) : b };

export async function lier(B, compte) {
  const jeton = randomBytes(24).toString('hex');
  await B.prepare("insert into mt5 (compte, jeton) values (?1, ?2) on conflict (compte) do update set jeton = ?2, etat = null, vu = 0").bind(compte, hache(jeton)).run();
  return jeton;
}
export const delier = (B, compte) => B.batch([B.prepare('delete from mt5 where compte = ?').bind(compte), B.prepare("update ordres set statut = 'expire' where compte = ? and statut = 'attente'").bind(compte)]);

// Appelé par le programme MT5, toutes les 3 secondes pendant les horaires du plan
export async function echanger(req, B) {
  const reponse = (t, s = 200) => new Response(t, { status: s, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const jeton = (req.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{48})$/)?.[1], l = jeton && await B.prepare('select compte from mt5 where jeton = ?').bind(hache(jeton)).first();
  if (!l) return reponse('REFUS', 401);
  const brut = await req.text(), t = Date.now(); let x = null; if (brut.length < 20_000) try { x = JSON.parse(brut) } catch {}
  if (!x || !Array.isArray(x.symboles)) return reponse('ERREUR', 400);
  const suite = v => /^[01]+$/.test(v || '') && v.length === REGLES ? v : '0'.repeat(REGLES);
  const etat = { reel: x.reel !== false, blocage: texte(x.blocage, 120), monnaie: texte(x.monnaie, 8), solde: nombre(x.solde), risque: nombre(x.risque), gain: nombre(x.gain), pas: x.pas === 3 ? 3 : 20,
    annonces: Array.isArray(x.annonces) ? x.annonces.slice(0, 60).filter(a => a && /^(USD|EUR|GBP|CHF)$/.test(a.m) && Number.isInteger(a.t) && a.t > 1e9 && a.t < 1e10).map(a => { const i = new Date(a.t * 1000).toISOString(); return { nom: texte(a.n, 120), devise: a.m, date: i.slice(0, 10), heure: a.h === true ? i : null } }) : null,
    symboles: x.symboles.slice(0, 20).map(s => ({ s: texte(s.s, 30), n: devise(texte(s.s, 30)), d: Math.max(0, Math.min(8, Math.round(nombre(s.d)))), bid: nombre(s.bid), ask: nombre(s.ask), a: suite(s.a), v: suite(s.v) })) };
  await B.prepare('update mt5 set etat = ?, vu = ? where compte = ?').bind(JSON.stringify(etat), t, l.compte).run();
  for (const r of (Array.isArray(x.resultats) ? x.resultats : []).slice(0, 10))
    await B.prepare("update ordres set statut = ?, reponse = ? where id = ? and compte = ? and statut = 'envoye'").bind(r.ok === true ? 'execute' : 'refuse', JSON.stringify({ m: texte(r.m, 200), lots: nombre(r.lots), prix: nombre(r.prix), stop: nombre(r.stop), objectif: nombre(r.objectif) }), texte(r.id, 40), l.compte).run();
  // Un ordre n'est remis qu'une seule fois, et seulement s'il est tout récent
  const o = await B.prepare("update ordres set statut = 'envoye' where id = (select id from ordres where compte = ?1 and statut = 'attente' and cree > ?2 order by cree limit 1) returning id, doc").bind(l.compte, t - VALIDE).first();
  if (!o) return reponse('OK');
  const d = JSON.parse(o.doc); return reponse(['ORDRE', o.id, d.symbole, d.sens, d.stop].join('|'));
}

// Calendrier de MT5, pour les comptes sans clé Finance Calendar
export async function calendrier(B, compte) {
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(), e = l?.etat ? JSON.parse(l.etat) : null; if (!l) return null;
  const ok = !!e?.annonces, jour = new Date(l.vu).toISOString().slice(0, 10);
  return { cle: null, source: 'mt5', jour, complet: ok, erreur: ok ? null : 'mt5', events: ok ? e.annonces.sort((a, b) => (a.heure || a.date).localeCompare(b.heure || b.date)) : [] };
}
const frais = (l, e) => l.vu > Date.now() - (e.pas === 3 ? 12_000 : 45_000);
export async function vue(B, compte) {
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(); if (!l) return { lie: false };
  const e = l.etat ? JSON.parse(l.etat) : null, o = await B.prepare('select id, doc, statut, cree, reponse from ordres where compte = ? and cree > ? order by cree desc limit 1').bind(compte, Date.now() - 6e5).first();
  const statut = o && (o.statut === 'attente' && o.cree < Date.now() - VALIDE ? 'expire' : o.statut === 'envoye' && o.cree < Date.now() - 60_000 ? 'inconnu' : o.statut);
  if (e) delete e.annonces;
  return { lie: true, connecte: !!e && frais(l, e), etat: e, ordre: o ? { id: o.id, ...JSON.parse(o.doc), statut, reponse: o.reponse ? JSON.parse(o.reponse) : null } : null };
}
export async function commander(B, compte, x, Erreur) {
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(), e = l?.etat ? JSON.parse(l.etat) : null;
  if (!e || !frais(l, e)) throw new Erreur('mt5_absent', 409);
  if (e.blocage) throw new Erreur('mt5_bloque', 409);
  const s = e.symboles.find(s => s.s === x.symbole);
  if (!s || !['achat', 'vente'].includes(x.sens) || !(typeof x.stop === 'number' && x.stop > 0 && x.stop < 1e7) || !/^[0-9a-f-]{36}$/.test(x.id || '')) throw new Erreur('requete');
  if (s[x.sens === 'achat' ? 'a' : 'v'] !== '1'.repeat(REGLES)) throw new Erreur('mt5_plan', 409);
  if (x.sens === 'achat' ? x.stop >= s.bid : x.stop <= s.ask) throw new Erreur('mt5_stop', 400);
  // Un seul ordre à la fois : le contrôle et l'ajout se font en une seule requête
  const t = Date.now(), r = await B.prepare("insert into ordres (id, compte, doc, statut, cree) select ?1, ?2, ?3, 'attente', ?4 where not exists (select 1 from ordres where compte = ?2 and ((statut = 'attente' and cree > ?5) or (statut = 'envoye' and cree > ?6))) on conflict (id) do nothing returning id")
    .bind(x.id, compte, JSON.stringify({ symbole: s.s, devise: s.n, sens: x.sens, stop: x.stop.toFixed(s.d) }), t, t - VALIDE, t - 60_000).first();
  if (!r) throw new Erreur('mt5_occupe', 409);
}
