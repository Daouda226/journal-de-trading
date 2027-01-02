// Liaison avec MetaTrader 5. Le programme public/JournalDeTrading.mq5 interroge ce serveur, vérifie le plan et passe les ordres.
// Le serveur ne connaît ni le compte de courtage ni son mot de passe.
import { Buffer } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';
import { notifier } from './notifications.js';
const hache = s => createHash('sha256').update('mt5.' + s).digest('hex');
export const TABLES = [
  'create table if not exists mt5 (compte text primary key, jeton text not null unique, etat text, vu integer not null default 0)',
  // statut : attente, envoye, execute, refuse, expire
  'create table if not exists ordres (id text primary key, compte text not null, doc text not null, statut text not null, cree integer not null, reponse text)',
  // Positions ouvertes par l'application, à clôturer dans le journal. courtier : empreinte du compte MT5
  'create table if not exists suivis (compte text not null, courtier text not null, ticket text not null, trade text not null, primary key (compte, courtier, ticket))',
  // Chaque position vue par MT5 : empêche les doublons et suit la photo d'entrée. heure en secondes GMT ; vue : pas de photo avant cet instant
  'create table if not exists positions (compte text not null, courtier text not null, ticket text not null, trade text not null, symbole text not null, ut text not null, heure integer not null, vue integer not null, entree integer not null default 0, essais integer not null default 0, primary key (compte, courtier, ticket))',
  // Photo du graphique demandée à MT5, une seule par compte. statut : attente, envoye, prete, erreur
  'create table if not exists captures (compte text primary key, id text not null, demande text not null, statut text not null, cree integer not null, image text)',
  // Signaux du plan, affichés une heure. bougie : numéro de la demi-heure, pour n'en garder qu'un par bougie
  'create table if not exists signaux (compte text not null, symbole text not null, sens text not null, bougie integer not null, stop text not null, cree integer not null, primary key (compte, symbole, sens, bougie))',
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

const texteBrut = (t, s = 200) => new Response(t, { status: s, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
const parCode = async (req, B) => { const j = (req.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{48})$/)?.[1]; return j && await B.prepare('select compte, etat from mt5 where jeton = ?').bind(hache(j)).first() };
const UNITES = ['M1', 'M3', 'M5', 'M15', 'M30', 'H1', 'H2', 'H4', 'D1', 'W1'], DEMANDE = 30_000;
// L'application demande une photo ; MT5 la prend à son prochain passage et l'envoie ici
export async function demanderPhoto(B, compte, x, Erreur) {
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(), e = l?.etat ? JSON.parse(l.etat) : null;
  if (!e || !frais(l, e)) throw new Erreur('mt5_absent', 409);
  if (!e.photo) throw new Erreur('mt5_ancien', 409);
  const s = e.symboles.find(s => s.s === x.symbole) || e.symboles.find(s => s.n === x.devise);
  if (!s) throw new Erreur('mt5_symbole');
  if (!UNITES.includes(x.ut)) throw new Erreur('requete');
  const id = randomBytes(12).toString('hex');
  await B.prepare("insert into captures (compte, id, demande, statut, cree) values (?1, ?2, ?3, 'attente', ?4) on conflict (compte) do update set id = ?2, demande = ?3, statut = 'attente', cree = ?4, image = null").bind(compte, id, s.s + '|' + x.ut, Date.now()).run();
  return { id };
}
export async function lirePhoto(B, compte, id, Erreur) {
  const c = await B.prepare('select statut, image from captures where compte = ? and id = ?').bind(compte, id || '').first(); if (!c) throw new Erreur('photo', 404);
  if (c.statut === 'erreur') return Response.json({ etat: 'erreur', raison: c.image }, { headers: { 'Cache-Control': 'no-store' } });
  if (c.statut !== 'prete') return Response.json({ etat: 'attente' }, { headers: { 'Cache-Control': 'no-store' } });
  return new Response(Buffer.from(c.image, 'base64'), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export async function recevoirPhoto(req, B) {
  const l = await parCode(req, B); if (!l) return texteBrut('REFUS', 401);
  if (Number(req.headers.get('Content-Length')) > 1_300_000) return texteBrut('TROP GRAND', 413);
  const o = Buffer.from(await req.arrayBuffer()), png = o.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (o.length > 1_300_000) return texteBrut('TROP GRAND', 413);
  await B.prepare("update captures set statut = ?, image = ? where compte = ? and id = ? and statut = 'envoye'").bind(png ? 'prete' : 'erreur', png ? o.toString('base64') : texte(o.toString('utf8'), 150), l.compte, req.headers.get('X-Photo') || '').run();
  return texteBrut('OK');
}

// ---------- Rejeu du passé : MT5 retrouve les signaux du plan dans l'historique des prix et envoie chaque trade avec sa photo.
// État dans preferences, clé « rejeu ». statut : attente, cours, fini, arret, erreur
const REJEU = "compte = ? and cle = 'rejeu'";
const lireRejeu = async (B, compte) => { const r = await B.prepare(`select doc from preferences where ${REJEU}`).bind(compte).first(); return r && JSON.parse(r.doc) };
const enMarche = "json_extract(doc, '$.statut') in ('attente', 'cours')";
export async function lancerRejeu(B, compte, x, Erreur) {
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(), e = l?.etat ? JSON.parse(l.etat) : null;
  if (!e || !frais(l, e)) throw new Erreur('mt5_absent', 409);
  if (!e.rejeu) throw new Erreur('mt5_ancien', 409);
  // Reprendre : même numéro, donc MT5 n'envoie que les photos absentes du journal
  if (x.reprendre === true) {
    if (!e.long) throw new Erreur('mt5_ancien', 409);
    if (!await B.prepare(`update preferences set doc = json_set(doc, '$.statut', 'attente', '$.m', '', '$.attend', json('false')) where ${REJEU} and not ${enMarche} returning cle`).bind(compte).first()) throw new Erreur('requete'); return;
  }
  if (![3, 6, 12, 24, 60, 120].includes(x.mois)) throw new Erreur('requete');
  if (x.mois > 24 && !e.long) throw new Erreur('mt5_ancien', 409);
  if (await B.prepare("select 1 as ok from journal where compte = ? and json_extract(doc, '$.rejeu') is not null limit 1").bind(compte).first()) throw new Erreur('rejeu_existe', 409);
  // Un gain ou une perte de 1 fois le risque vaut ce que risque le compte aujourd'hui
  const unite = Math.max(1, Math.round((e.solde || 1000) * Math.min(e.risque || 2, 2)) / 100), d = { id: randomBytes(12).toString('hex'), mois: x.mois, version: 4, tz: Number.isInteger(x.tz) && Math.abs(x.tz) <= 840 ? x.tz : 0, unite, statut: 'attente', cree: Date.now(), k: 0, fait: 0, total: 0, rates: 0, filtres: [], m: '' };
  if (!await B.prepare(`insert into preferences (compte, cle, doc) values (?1, 'rejeu', ?2) on conflict (compte, cle) do update set doc = ?2 where json_extract(preferences.doc, '$.statut') not in ('attente', 'cours') returning cle`).bind(compte, JSON.stringify(d)).first()) throw new Erreur('rejeu_existe', 409);
}
export const arreterRejeu = (B, compte) => B.prepare(`update preferences set doc = json_set(doc, '$.statut', 'arret') where ${REJEU} and ${enMarche}`).bind(compte).run();
// Retire les trades rejoués par lots : à rappeler tant que reste est vrai
export async function effacerRejeu(B, compte, effacerPhoto) {
  await arreterRejeu(B, compte);
  const l = (await B.prepare("select id, json_extract(doc, '$.photo') as photo from journal where compte = ? and json_extract(doc, '$.rejeu') is not null limit 12").bind(compte).all()).results;
  for (const t of l) { const p = t.photo && await B.prepare('select id, lieu, ref from photos where compte = ? and id = ?').bind(compte, t.photo).first(); if (p) await effacerPhoto(p); await B.prepare('delete from journal where compte = ? and id = ?').bind(compte, t.id).run() }
  if (l.length === 12) return true;
  await B.prepare(`delete from preferences where ${REJEU}`).bind(compte).run(); return false;
}
// ---------- Laboratoire : cassure de la nuit asiatique sur l'or, testée par MT5. Clé « labo », 32 cases : année depuis 2016 x achat ou vente
const caseLabo = c => [Math.max(0, Math.min(1e6, c?.[0] | 0)), Math.max(0, Math.min(1e6, c?.[1] | 0)), nombre(c?.[2]), nombre(c?.[3])];
const lireLabo = async (B, compte) => { const r = await B.prepare("select doc from preferences where compte = ? and cle = 'labo'").bind(compte).first(); const d = r && JSON.parse(r.doc); return d?.test === 'nuit' ? d : null }; // les résultats des anciens tests sont ignorés
const ecrireLabo = (B, compte, d) => B.prepare("insert into preferences (compte, cle, doc) values (?1, 'labo', ?2) on conflict (compte, cle) do update set doc = ?2").bind(compte, JSON.stringify(d)).run();
export async function lancerLabo(B, compte, Erreur) {
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(), e = l?.etat ? JSON.parse(l.etat) : null;
  if (!e || !frais(l, e)) throw new Erreur('mt5_absent', 409); if (!e.labo) throw new Erreur('mt5_ancien', 409);
  if (['attente', 'cours'].includes((await lireRejeu(B, compte))?.statut)) throw new Erreur('rejeu_cours', 409);
  await ecrireLabo(B, compte, { id: randomBytes(12).toString('hex'), test: 'nuit', statut: 'attente', cree: Date.now(), lues: 0, premiere: 0, souci: '', resultats: [] });
}
export const arreterLabo = (B, compte) => B.prepare("delete from preferences where compte = ? and cle = 'labo'").bind(compte).run();
async function suivreLabo(B, compte, x) {
  const d = await lireLabo(B, compte), en = d && ['attente', 'cours'].includes(d.statut), r = x.labo && typeof x.labo === 'object' ? x.labo : null, id = texte(r?.id, 40), ent = v => Number.isInteger(v) && v >= 0 ? Math.min(v, 1e6) : 0;
  if (r && (!en || id !== d.id)) return /^[0-9a-f]{24}$/.test(id) ? 'LABOFIN|' + id : null;
  if (!en) return null; if (!r) return 'LABO|' + d.id;
  const fini = r.e === 3 && Array.isArray(r.r) && r.r.length === 32, n = { ...d, statut: fini ? 'fini' : 'cours', lues: ent(r.n), premiere: fini && Number.isInteger(r.d) && r.d > 0 && r.d < 1e11 ? r.d : 0, souci: fini && ['absent', 'illisible'].includes(r.w) ? r.w : '', resultats: fini ? r.r.map(caseLabo) : [] };
  if (JSON.stringify(n) !== JSON.stringify(d)) await B.prepare("update preferences set doc = ?3 where compte = ?1 and cle = 'labo' and json_extract(doc, '$.id') = ?2").bind(compte, d.id, JSON.stringify(n)).run();
  return null;
}
// Description du signal, faite avec les mesures de MT5 : aucun appel à l'IA
function decrire(achat, v) {
  const [r4, pente, r30, taille, corps] = v, n = (x, d) => x.toFixed(d).replace('.', ',');
  return `Tendance H4 ${achat ? 'haussière' : 'baissière'} : RSI (34) à ${n(r4, 0)}, clôture ${achat ? 'au-dessus' : 'en dessous'} de la bande du milieu, qui ${achat ? 'monte' : 'descend'} de ${n(Math.abs(pente), 1)} ATR en 5 bougies (${Math.abs(pente) >= 1 ? 'pente forte' : Math.abs(pente) >= .5 ? 'pente nette' : 'pente douce'}). En M30, bandes de Bollinger resserrées pendant au moins 5 bougies, puis la dernière bougie clôture ${achat ? 'au-dessus de la bande supérieure' : 'en dessous de la bande inférieure'}. Bougie de cassure ${achat ? 'haussière' : 'baissière'} de ${n(taille, 1)} ATR, corps de ${n(corps, 0)} % (${taille >= 2 ? 'très grande' : taille >= 1.4 ? 'grande' : 'moyenne'}). RSI M30 à ${n(r30, 0)}, ${achat ? 'en hausse' : 'en baisse'}.`;
}
// Critères 6 à 10 d'un trade, dans l'ordre de public/criteres.js : force H4 dans le sens du trade, taille, heure GMT, stop, espace libre
function criteres(l, achat, t) {
  const v = l.map(x => x === '' || x === undefined ? NaN : Number(x)); if (v.length !== 4 || !v.every(Number.isFinite)) return null;
  const [pente, taille, espace, stop] = v, r = x => Math.round(Math.max(-99, Math.min(99, x)) * 100) / 100;
  return [r(achat ? pente : -pente), r(taille), r(t % 86400 / 3600), r(stop), espace < 0 ? null : r(espace)];
}
const SUIVRE = (B, v) => B.prepare('insert into positions (compte, courtier, ticket, trade, symbole, ut, heure, vue) values (?, ?, ?, ?, ?, ?, ?, ?) on conflict do nothing returning ticket').bind(...v);
// Trades ouverts à la main dans MT5 : inscrits une seule fois, puis clôturés comme les autres. Rend les positions connues
// Dernière comparaison faite dans Trader : rejoint le trade ouvert ensuite à la main dans MT5, une seule fois
export async function noterAvis(B, compte, d, age) {
  await B.prepare("insert into preferences (compte, cle, doc) values (?1, 'comparaison', ?2) on conflict (compte, cle) do update set doc = ?2").bind(compte, JSON.stringify({ actif: d.actif, sens: d.sens, avis: d.avis, conditions: d.conditions, le: Date.now() - Math.max(0, Math.min(36e5, Number(age) || 0)) })).run();
}
async function prendreAvis(B, compte, doc, heure) {
  const r = await B.prepare("select doc from preferences where compte = ? and cle = 'comparaison'").bind(compte).first(), c = r && JSON.parse(r.doc);
  if (!c || c.actif !== doc.actif || c.sens !== doc.sens || heure < c.le - 6e4 || heure > c.le + 18e5) return;
  if (await B.prepare("delete from preferences where compte = ? and cle = 'comparaison' and doc = ? returning cle").bind(compte, r.doc).first()) { doc.avis = c.avis; doc.conditions = c.conditions }
}
async function inscrireManuels(B, compte, courtier, l, etat, fond, t) {
  const vus = [];
  for (const p of (Array.isArray(l) ? l : []).slice(0, 20)) {
    const ticket = /^[1-9]\d{0,19}$/.test(p?.t || '') ? p.t : null, sym = texte(p?.s, 30), ut = UNITES.includes(p?.u) ? p.u : 'M30'; if (!ticket || !sym || !(p.h > 1e9 && p.h < t / 1000 + 86400)) continue;
    const id = numero(compte, courtier, 'position', ticket, 0), sens = p.a === true ? 'achat' : 'vente', risque = p.r > 0 ? nombre(p.r) : null; vus.push(ticket);
    if (!await SUIVRE(B, [compte, courtier, ticket, id, sym, ut, Math.floor(p.h), t]).first()) { if (risque) await B.prepare("update journal set doc = json_set(doc, '$.mt5.risque', ?3, '$.mt5.stop', ?4) where compte = ?1 and id = ?2 and json_extract(doc, '$.mt5.risque') is null and json_extract(doc, '$.resu') = 'ouvert'").bind(compte, id, risque, nombre(p.sl)).run(); continue }
    if (p.f === true && p.h * 1000 < etat.depuis) continue; // fermé avant l'installation : ancien trade, peut-être déjà saisi
    const date = new Date(p.h * 1000 + etat.tz * 6e4).toISOString().slice(0, 16), mes = criteres(String(p.c ?? '').split('|'), p.a === true, p.h);
    const doc = { actif: devise(sym), sens, ut, strat: '', entree: null, sl: null, tp: null, date, resu: 'ouvert', pnl: null, com: '', photo: null, sig: '', avis: null, fin: null, photo2: null, erreurs: [], conditions: null, ...(mes ? { mes } : {}), mt5: { demo: !etat.reel, manuel: true, ticket, tz: etat.tz, monnaie: etat.monnaie, lots: nombre(p.v), prix: nombre(p.p), stop: nombre(p.sl), objectif: nombre(p.tp), risque } };
    await prendreAvis(B, compte, doc, p.h * 1000);
    await B.batch([B.prepare('insert into journal (compte, id, date, doc) values (?, ?, ?, ?) on conflict (compte, id) do nothing').bind(compte, id, date, JSON.stringify(doc)), B.prepare('insert into suivis (compte, courtier, ticket, trade) values (?, ?, ?, ?) on conflict do nothing').bind(compte, courtier, ticket, id)]);
    fond(notifier(B, compte, 'debut:' + id, `Trade enregistré : ${doc.actif}, ${sens}`, 'MT5 ajoute la photo, puis le résultat à la fermeture.'));
  }
  return vus;
}
// La photo d'entrée arrive : elle ne remplace jamais une photo déjà présente
export async function recevoirPosition(req, B, ajouter, effacer) {
  const l = await parCode(req, B); if (!l) return texteBrut('REFUS', 401);
  const p = await B.prepare('select courtier, ticket, trade from positions where compte = ? and ticket = ? and entree = 0 order by vue desc limit 1').bind(l.compte, texte(req.headers.get('X-Position'), 20)).first(); if (!p) return texteBrut('OK');
  const marquer = (e, n) => B.prepare('update positions set entree = ?, essais = essais + ? where compte = ? and courtier = ? and ticket = ?').bind(e, n, l.compte, p.courtier, p.ticket).run();
  if (Number(req.headers.get('Content-Length')) > 600_000) { await marquer(0, 9); return texteBrut('TROP GRAND', 413) }
  const o = new Uint8Array(await req.arrayBuffer()); if (Buffer.from(o.subarray(0, 4)).toString('hex') !== '89504e47') { await marquer(0, /^TROP TARD/.test(Buffer.from(o).toString()) ? 9 : 1); return texteBrut('OK') }
  if (!await B.prepare("select 1 as ok from journal where compte = ? and id = ? and json_extract(doc, '$.photo') is null").bind(l.compte, p.trade).first()) { await marquer(1, 0); return texteBrut('OK') }
  let photo; try { photo = await ajouter(l.compte, o) } catch (e) { console.error(e); await marquer(0, 1); return texteBrut('OK') }
  const ok = await B.prepare("update journal set doc = json_set(doc, '$.photo', ?3, '$.sig', '') where compte = ?1 and id = ?2 and json_extract(doc, '$.photo') is null returning id").bind(l.compte, p.trade, photo).first();
  if (!ok) await effacer(l.compte, photo); await marquer(1, 0); return texteBrut('OK');
}
const numero = (compte, rejeu, sym, sens, t) => { const h = createHash('sha256').update([compte, rejeu, sym, sens, t].join('|')).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}` };
// MT5 demande quels trades sont déjà dans le journal : une ligne « symbole|sens|heure » par trade, un chiffre 1 ou 0 en réponse
export async function dejaRejoues(req, B) {
  const l = await parCode(req, B); if (!l) return texteBrut('REFUS', 401);
  const d = await lireRejeu(B, l.compte); if (!d || d.id !== req.headers.get('X-Rejeu') || !['attente', 'cours'].includes(d.statut)) return texteBrut('FINI', 410);
  const brut = await req.text(), lignes = brut.trim().split('\n'); if (brut.length > 50_000 || lignes.length > 500) return texteBrut('ERREUR', 400);
  const la = new Set((await B.prepare("select id from journal where compte = ? and json_extract(doc, '$.rejeu') is not null").bind(l.compte).all()).results.map(x => x.id));
  // Les trades déjà présents reçoivent leurs mesures, sans nouvelle photo
  const m = lignes.map(x => x.trim().split('|')).filter(c => c.length === 7).map(c => [numero(l.compte, d.id, c[0], c[1], Number(c[2])), criteres(c.slice(3), c[1] === 'achat', Number(c[2]))]).filter(([i, v]) => v && la.has(i)).map(([i, v]) => [i, JSON.stringify(v)]);
  if (m.length) await B.prepare("update journal set doc = json_set(doc, '$.mes', json(j.m)) from (select json_extract(value, '$[0]') as i, json_extract(value, '$[1]') as m from json_each(?2)) as j where journal.compte = ?1 and journal.id = j.i and json_extract(journal.doc, '$.mes') is null").bind(l.compte, JSON.stringify(m)).run();
  return texteBrut(la.size ? lignes.map(x => { const [sym, sens, t] = x.trim().split('|'); return la.has(numero(l.compte, d.id, sym, sens, Number(t))) ? 1 : 0 }).join('') : '0'.repeat(lignes.length));
}
export async function recevoirRejoue(req, B, ajouter) {
  const l = await parCode(req, B); if (!l) return texteBrut('REFUS', 401);
  const d = await lireRejeu(B, l.compte); if (!d || d.id !== req.headers.get('X-Rejeu') || !['attente', 'cours'].includes(d.statut)) return texteBrut('FINI', 410);
  const c = (req.headers.get('X-Trade') || '').split('|'), [sym, sens] = c, v = c.slice(2).map(Number), [t, fin, prix, stop, objectif, sortie, r, ...reste] = v, mesures = reste.slice(0, 5), [perte = 0, pas = 0, mini = 0, maxi = 0] = reste.slice(5), mes = c.length === 22 ? criteres(c.slice(18), sens === 'achat', t) : null;
  if (![14, 18, 22].includes(c.length) || !sym || sym.length > 30 || !['achat', 'vente'].includes(sens) || !v.every(Number.isFinite) || !(t > 1e9 && fin >= t && fin < Date.now() / 1000 + 86400) || Math.abs(r) > 100) return texteBrut('ERREUR', 400);
  // Le même trade renvoyé garde le même numéro : pas de doublon
  const id = numero(l.compte, d.id, sym, sens, t);
  if (await B.prepare('select 1 as ok from journal where compte = ? and id = ?').bind(l.compte, id).first()) return texteBrut('OK');
  if (Number(req.headers.get('Content-Length')) > 600_000) return texteBrut('TROP GRAND', 413);
  let photo; try { photo = await ajouter(l.compte, new Uint8Array(await req.arrayBuffer())) } catch (e) {
    if (['rejeu_jour', 'stockage_plein'].includes(e?.code)) return texteBrut('DEMAIN', 429);
    const m = { quota_compte: 'La place pour vos photos est pleine' }[e?.code]; if (!m) throw e;
    await B.prepare(`update preferences set doc = json_set(doc, '$.statut', 'erreur', '$.m', ?2) where compte = ?1 and cle = 'rejeu'`).bind(l.compte, m).run(); return texteBrut('FINI', 410);
  }
  const quand = s => new Date(s * 1000 + d.tz * 6e4).toISOString().slice(0, 16), taille = perte > 0 && pas > 0 ? Math.min(Math.floor(d.unite / perte / pas + 1e-6) * pas, maxi || Infinity) : 0, lots = taille > 0 && taille >= mini - 1e-9 ? Math.round(taille * 1e4) / 1e4 : 0;
  // Comme un vrai ordre : lot arrondi vers le bas, donc un peu moins que le risque prévu. Sans lot possible, le risque prévu est gardé.
  const pnl = Math.round(r * (lots ? lots * perte : d.unite) * 100) / 100 || (r > 0 ? .01 : -.01);
  const doc = { actif: devise(sym), sens, ut: 'M30', strat: '', entree: prix, sl: stop, tp: objectif, date: quand(t), resu: r > 0 ? 'gagne' : 'perdu', pnl, com: '', photo, sig: decrire(sens === 'achat', mesures), avis: null, fin: quand(fin), photo2: null, erreurs: [], conditions: null, rejeu: { r, sortie, lots }, ...(mes ? { mes } : {}) };
  await B.prepare('insert into journal (compte, id, date, doc) values (?, ?, ?, ?) on conflict (compte, id) do nothing').bind(l.compte, id, doc.date, JSON.stringify(doc)).run();
  return texteBrut('OK');
}
// Avancement reçu avec chaque échange ; rend la ligne à envoyer à MT5
async function suivreRejeu(B, compte, x) {
  const d = await lireRejeu(B, compte), en = d && ['attente', 'cours'].includes(d.statut), r = x.rejeu && typeof x.rejeu === 'object' ? x.rejeu : null, id = texte(r?.id, 40), entier = v => Number.isInteger(v) && v >= 0 ? Math.min(v, 1e6) : 0;
  if (r && (!en || id !== d.id)) return /^[0-9a-f]{24}$/.test(id) ? 'ARRET|' + id : null;
  if (!en) return null;
  if (!r) return `REJEU|${d.id}|${d.mois}`;
  const m = texte(r.m, 150), n = { ...d, statut: r.e === 3 ? (m ? 'erreur' : 'fini') : 'cours', etape: entier(r.e), k: entier(r.k), fait: entier(r.fait), total: entier(r.total), rates: entier(r.rates), mes: !!d.mes || r.e === 3 && !m && x.v >= 11, attend: r.j === true, bougies: Array.isArray(r.b) ? r.b.slice(0, 3).map(entier) : [], ignores: texte(r.w, 200).split(',').filter(Boolean).slice(0, 20).map(devise), filtres: Array.isArray(r.f) ? r.f.slice(0, 9).map(entier) : [], objectifs: Array.isArray(r.o) ? r.o.slice(0, 3).map(o => [entier(o?.[0]), entier(o?.[1]), nombre(o?.[2])]) : [],
    devises: Array.isArray(r.d) ? r.d.slice(0, 20).map(o => [devise(texte(o?.[0], 30)), entier(o?.[1]), entier(o?.[2]), nombre(o?.[3]), Number.isInteger(o?.[4]) && o[4] > 0 && o[4] < 1e10 ? o[4] : 0]) : [],
    annees: Array.isArray(r.a) ? r.a.slice(0, 60).map(o => [entier(o?.[0]), entier(o?.[1]), entier(o?.[2]), nombre(o?.[3])]) : [], pire: Array.isArray(r.p) ? [entier(r.p[0]), nombre(r.p[1])] : null, m };
  if (JSON.stringify(n) !== JSON.stringify(d)) await B.prepare(`update preferences set doc = ? where ${REJEU} and json_extract(doc, '$.id') = ? and ${enMarche}`).bind(JSON.stringify(n), compte, d.id).run();
  return null;
}

// Appelé par le programme MT5, toutes les 3 secondes pendant les horaires du plan
// Un lot : v, valeur d'un mouvement de 1 au prix p ; min, pas et max en lots
const unLot = l => { const [v, p, min, pas, max] = String(l ?? '').split('|').map(Number), x = { v, p, min, pas, max }; return Object.values(x).every(y => y > 0 && y < 1e12) ? x : null };
export async function echanger(req, B, fond) {
  const reponse = texteBrut, l = await parCode(req, B);
  if (!l) return reponse('REFUS', 401);
  const brut = await req.text(), t = Date.now(); let x = null; if (brut.length < 20_000) try { x = JSON.parse(brut) } catch {}
  if (!x || !Array.isArray(x.symboles)) return reponse('ERREUR', 400);
  const suite = v => /^[01]+$/.test(v || '') && v.length === REGLES ? v : '0'.repeat(REGLES);
  const ancien = l.etat ? JSON.parse(l.etat) : {};
  const etat = { tz: ancien.tz || 0, auto: x.v >= 12, depuis: x.v >= 12 ? ancien.depuis || t : 0, photo: x.v >= 3, rejeu: x.v >= 8, long: x.v >= 10, mes: x.v >= 11, labo: x.v >= 17, plan: x.v >= 4, pause: texte(x.pause, 120), reel: x.reel !== false, blocage: texte(x.blocage, 120), monnaie: texte(x.monnaie, 8), solde: nombre(x.solde), risque: nombre(x.risque), gain: nombre(x.gain), pas: x.pas === 3 ? 3 : 20,
    annonces: Array.isArray(x.annonces) ? x.annonces.slice(0, 60).filter(a => a && /^(USD|EUR|GBP|CHF)$/.test(a.m) && Number.isInteger(a.t) && a.t > 1e9 && a.t < 1e10).map(a => { const i = new Date(a.t * 1000).toISOString(); return { nom: texte(a.n, 120), devise: a.m, date: i.slice(0, 10), heure: a.h === true ? i : null } }) : null,
    symboles: x.symboles.slice(0, 20).map(s => ({ s: texte(s.s, 30), n: devise(texte(s.s, 30)), d: Math.max(0, Math.min(8, Math.round(nombre(s.d)))), bid: nombre(s.bid), ask: nombre(s.ask), a: suite(s.a), v: suite(s.v), sa: nombre(s.sa), sv: nombre(s.sv), ca: criteres(String(s.ca ?? '').split('|'), true, t / 1000), cv: criteres(String(s.cv ?? '').split('|'), false, t / 1000), lot: unLot(s.l) })) };
  await B.prepare('update mt5 set etat = ?, vu = ? where compte = ?').bind(JSON.stringify(etat), t, l.compte).run();
  // Le plan vient d'être respecté sur un marché : une notification par bougie de 30 minutes
  const avant = l.etat ? JSON.parse(l.etat).symboles : [], plein = '1'.repeat(REGLES);
  if (etat.plan) for (const s of etat.symboles) for (const [k, nom] of [['a', 'achat'], ['v', 'vente']]) if (s[k] === plein && avant.find(y => y.s === s.s)?.[k] !== plein) {
    const bougie = Math.floor(t / 18e5), prix = s['s' + k] > 0 ? s['s' + k].toFixed(s.d).replace('.', ',') : '';
    await B.batch([B.prepare('delete from signaux where cree < ?').bind(t - 36e5), B.prepare('insert into signaux (compte, symbole, sens, bougie, stop, cree) values (?, ?, ?, ?, ?, ?) on conflict do nothing').bind(l.compte, s.n, nom, bougie, prix, t)]);
    fond(notifier(B, l.compte, `plan:${s.n}:${k}:${bougie}`, `Signal : ${s.n}, ${nom}`, `Votre plan est respecté.${prix ? ` Stop du plan : ${prix}.` : ''} Valable jusqu’à ${new Date((bougie + 1) * 18e5).toISOString().slice(11, 16)} GMT. Vérifiez vos conditions dans Trader.`));
  }
  const courtier = texte(x.c, 20);
  for (const r of (Array.isArray(x.resultats) ? x.resultats : []).slice(0, 10)) {
    if (r.ok === true) await inscrire(B, l.compte, r, etat, courtier);
    await B.prepare("update ordres set statut = ?, reponse = ? where id = ? and compte = ? and statut = 'envoye'").bind(r.ok === true ? 'execute' : 'refuse', JSON.stringify({ m: texte(r.m, 200), lots: nombre(r.lots), prix: nombre(r.prix), stop: nombre(r.stop), objectif: nombre(r.objectif) }), texte(r.id, 40), l.compte).run();
  }
  const vus = etat.auto ? await inscrireManuels(B, l.compte, courtier, x.positions, etat, fond, t) : [];
  for (const f of (Array.isArray(x.fermetures) ? x.fermetures : []).slice(0, 20)) await cloturer(B, l.compte, courtier, f, etat, fond);
  // Un ordre n'est remis qu'une seule fois, et seulement s'il est tout récent
  const o = await B.prepare("update ordres set statut = 'envoye' where id = (select id from ordres where compte = ?1 and statut = 'attente' and cree > ?2 order by cree limit 1) returning id, doc").bind(l.compte, t - VALIDE).first();
  const lignes = ['OK']; if (o) { const d = JSON.parse(o.doc); lignes[0] = ['ORDRE', o.id, d.symbole, d.sens, d.stop].join('|') }
  if (x.v >= 2) { const s = (await B.prepare('select ticket from suivis where compte = ? and courtier = ? limit 50').bind(l.compte, courtier).all()).results; if (s.length) lignes.push('SUIVRE|' + s.map(y => y.ticket).join(',')) }
  if (x.v >= 3) {
    const c = await B.prepare('select id, demande, statut, cree from captures where compte = ?').bind(l.compte).first();
    if (c && c.cree < t - 3e5) await B.prepare('delete from captures where compte = ? and id = ?').bind(l.compte, c.id).run();
    else if (c?.statut === 'attente' && c.cree > t - DEMANDE) { await B.prepare("update captures set statut = 'envoye' where compte = ? and id = ?").bind(l.compte, c.id).run(); lignes.push('PHOTO|' + c.id + '|' + c.demande) }
  }
  if (etat.auto) {
    if (vus.length) lignes.push('VUS|' + vus.join(','));
    const p = await B.prepare("select p.ticket, p.symbole, p.ut, p.heure from positions p join journal j on j.compte = p.compte and j.id = p.trade where p.compte = ?1 and p.courtier = ?2 and p.entree = 0 and p.essais < 3 and p.vue <= ?3 and p.vue > ?3 - 259200000 and json_extract(j.doc, '$.photo') is null order by p.vue limit 1").bind(l.compte, courtier, t).first();
    if (p) lignes.push(['POSITION', p.ticket, p.symbole, p.ut, p.heure].join('|'));
  }
  if (x.v >= 8) { const r = await suivreRejeu(B, l.compte, x); if (r) lignes.push(r) }
  if (x.v >= 17) { const r = await suivreLabo(B, l.compte, x); if (r) lignes.push(r) }
  return reponse(lignes.join('\n'));
}
// Le trade ouvert entre dans le journal, puis se clôture avec le vrai résultat du courtier
async function inscrire(B, compte, r, etat, courtier) {
  const o = await B.prepare("select id, doc from ordres where id = ? and compte = ? and statut = 'envoye'").bind(texte(r.id, 40), compte).first(), ordre = o && JSON.parse(o.doc), j = ordre?.journal; if (!j) return;
  const { tz, ...doc } = j, ticket = /^[1-9]\d{0,19}$/.test(r.ticket || '') ? r.ticket : null;
  doc.mt5 = { demo: !etat.reel, ticket, tz, monnaie: etat.monnaie, lots: nombre(r.lots), prix: nombre(r.prix), stop: nombre(r.stop), objectif: nombre(r.objectif),
    // Somme risquée au moment de l'ordre : sert à comparer des trades de tailles différentes
    risque: r.risque > 0 ? nombre(r.risque) : etat.solde > 0 && etat.risque > 0 ? Math.round(etat.solde * Math.min(etat.risque, 2)) / 100 : null };
  await B.batch([
    B.prepare('insert into journal (compte, id, date, doc) values (?, ?, ?, ?) on conflict (compte, id) do nothing').bind(compte, o.id, doc.date, JSON.stringify(doc)),
    // L'application a 45 secondes pour joindre la photo choisie ; ensuite, MT5 la prend
    ...(ticket ? [SUIVRE(B, [compte, courtier, ticket, o.id, ordre.symbole, UNITES.includes(doc.ut) ? doc.ut : 'M30', Math.floor(Date.now() / 1000), Date.now() + 45_000]), B.prepare('insert into suivis (compte, courtier, ticket, trade) values (?, ?, ?, ?) on conflict do nothing').bind(compte, courtier, ticket, o.id)] : []),
  ]);
}
async function cloturer(B, compte, courtier, f, etat, fond) {
  const s = await B.prepare('select ticket, trade from suivis where compte = ? and courtier = ? and ticket = ?').bind(compte, courtier, texte(f.t, 20)).first(); if (!s || !Number.isFinite(f.g) || !(f.f > 1e9 && f.f < 1e10)) return;
  const l = await B.prepare('select doc from journal where compte = ? and id = ?').bind(compte, s.trade).first(), d = l && JSON.parse(l.doc);
  if (d?.resu === 'ouvert') {
    const pnl = Math.round(f.g * 100) / 100, fin = new Date(f.f * 1000 + (d.mt5?.tz || 0) * 6e4).toISOString().slice(0, 16);
    d.resu = pnl > 0 ? 'gagne' : pnl < 0 ? 'perdu' : 'neutre'; d.pnl = pnl; d.fin = fin < d.date ? d.date : fin; d.mt5 = { ...d.mt5, auto: true };
    // Modifié entre-temps : MT5 redonne la clôture au prochain passage
    if (!await B.prepare('update journal set doc = ? where compte = ? and id = ? and doc = ? returning id').bind(JSON.stringify(d), compte, s.trade, l.doc).first()) return;
    fond(notifier(B, compte, 'fin:' + s.trade, `Trade clôturé : ${d.actif}`, `${pnl > 0 ? 'Réussi, +' : pnl < 0 ? 'Perdant, −' : 'Neutre, '}${Math.abs(pnl).toLocaleString('fr-FR')} ${etat.monnaie}${etat.reel ? '' : ' (démo)'}`));
  }
  await B.prepare('delete from suivis where compte = ? and courtier = ? and ticket = ?').bind(compte, courtier, s.ticket).run();
}

// Calendrier de MT5, pour les comptes sans clé Finance Calendar
export async function calendrier(B, compte) {
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(), e = l?.etat ? JSON.parse(l.etat) : null; if (!l) return null;
  const ok = !!e?.annonces, jour = new Date(l.vu).toISOString().slice(0, 10);
  return { cle: null, source: 'mt5', jour, complet: ok, erreur: ok ? null : 'mt5', events: ok ? e.annonces.sort((a, b) => (a.heure || a.date).localeCompare(b.heure || b.date)) : [] };
}
const frais = (l, e) => l.vu > Date.now() - (e.pas === 3 ? 12_000 : 45_000);
export async function vue(B, compte, tz) {
  // Décalage horaire de l'appareil, pour dater les trades ouverts à la main
  if (Number.isInteger(tz) && Math.abs(tz) <= 840) await B.prepare("update mt5 set etat = json_set(etat, '$.tz', ?2) where compte = ?1 and etat is not null and coalesce(json_extract(etat, '$.tz'), 0) <> ?2").bind(compte, tz).run();
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(); if (!l) return { lie: false };
  const e = l.etat ? JSON.parse(l.etat) : null, o = await B.prepare('select id, doc, statut, cree, reponse from ordres where compte = ? and cree > ? order by cree desc limit 1').bind(compte, Date.now() - 6e5).first(), n = (await B.prepare('select count(*) as n from suivis where compte = ?').bind(compte).first()).n;
  const statut = o && (o.statut === 'attente' && o.cree < Date.now() - VALIDE ? 'expire' : o.statut === 'envoye' && o.cree < Date.now() - 60_000 ? 'inconnu' : o.statut);
  if (e) delete e.annonces;
  const rj = await lireRejeu(B, compte), lb = await lireLabo(B, compte);
  const photos = (await B.prepare('select count(*) as n from positions where compte = ? and entree = 1').bind(compte).first()).n;
  // Durées restantes et non heures : l'horloge du téléphone peut être décalée
  const la = Date.now(), signaux = (await B.prepare('select symbole, sens, stop, bougie, cree from signaux where compte = ? and cree > ? order by cree desc limit 10').bind(compte, la - 36e5).all()).results.map(x => ({ n: x.symbole, sens: x.sens, stop: x.stop, cree: x.cree, fin: (x.bougie + 1) * 18e5, valable: (x.bougie + 1) * 18e5 - la, reste: x.cree + 36e5 - la }));
  return { lie: true, signaux, photos, rejeu: rj ? { ...rj, id: undefined } : null, labo: lb ? { ...lb, id: undefined } : null, suivis: n, connecte: !!e && frais(l, e), etat: e, ordre: o ? { id: o.id, ...JSON.parse(o.doc), journal: undefined, statut, reponse: o.reponse ? JSON.parse(o.reponse) : null } : null };
}
// journal : trade déjà vérifié, à inscrire si l'ordre passe
export async function commander(B, compte, x, journal, Erreur) {
  const l = await B.prepare('select etat, vu from mt5 where compte = ?').bind(compte).first(), e = l?.etat ? JSON.parse(l.etat) : null;
  if (!e || !frais(l, e)) throw new Erreur('mt5_absent', 409);
  if (!e.plan) throw new Erreur('mt5_ancien', 409); // ce programme vérifie encore l'ancien plan
  if (e.blocage) throw new Erreur('mt5_bloque', 409);
  const s = e.symboles.find(s => s.s === x.symbole);
  if (!s || !['achat', 'vente'].includes(x.sens) || !(typeof x.stop === 'number' && x.stop > 0 && x.stop < 1e7) || !/^[0-9a-f-]{36}$/.test(x.id || '')) throw new Erreur('requete');
  if (s[x.sens === 'achat' ? 'a' : 'v'] !== '1'.repeat(REGLES)) throw new Erreur('mt5_plan', 409);
  if (x.sens === 'achat' ? x.stop >= s.bid : x.stop <= s.ask) throw new Erreur('mt5_stop', 400);
  // Un seul ordre à la fois : le contrôle et l'ajout se font en une seule requête
  const t = Date.now(), r = await B.prepare("insert into ordres (id, compte, doc, statut, cree) select ?1, ?2, ?3, 'attente', ?4 where not exists (select 1 from ordres where compte = ?2 and ((statut = 'attente' and cree > ?5) or (statut = 'envoye' and cree > ?6))) on conflict (id) do nothing returning id")
    .bind(x.id, compte, JSON.stringify({ symbole: s.s, devise: s.n, sens: x.sens, stop: x.stop.toFixed(s.d), journal: journal(s.n) }), t, t - VALIDE, t - 60_000).first();
  if (!r) throw new Erreur('mt5_occupe', 409);
}
