// Serveur du journal (Cloudflare Workers). Chaque compte a son propre journal, ses photos et ses réglages.
// La clé du serveur est créée toute seule et gardée dans la base. Facultatif dans Cloudflare : CLE_SECRETE (20 caractères minimum) et EMPREINTE_APK (Android).
// L'IA, sa clé et ses limites se règlent dans l'application, onglet Réglages.
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { analyser, IA } from './analyse.js';
import * as b2 from './stockage.js';
import * as mt5 from './mt5.js';
import * as annonces from './annonces.js';
import * as notif from './notifications.js';
import { planAdmin, planRevise, objectifRevise } from './plan.js';

const JOURS = 30, COOKIE = '__Host-session', PHOTO = /^[0-9a-f-]{36}\.(jpg|webp|png)$/, UUID = /^[0-9a-f-]{36}$/;
const hache = s => createHash('sha256').update(s).digest();
const json = (x, status = 200, h = {}) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store', ...h } });
class Erreur extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status } }

const TABLES = [
  'create table if not exists comptes (id text primary key, identifiant text not null unique, sel text not null, empreinte text not null, admin integer not null default 0, provisoire integer not null default 0, cree integer not null)',
  'create table if not exists connexions (id text primary key, compte text not null, fin integer not null)',
  'create index if not exists connexions_compte on connexions (compte)',
  'create table if not exists journal (compte text not null, id text not null, date text not null, doc text not null, primary key (compte, id))',
  'create table if not exists preferences (compte text not null, cle text not null, doc text not null, primary key (compte, cle))',
  // octets : grande + petite ; lieu : 'kv' (Cloudflare) ou 'b2' (Backblaze) pour la grande
  'create table if not exists photos (compte text not null, id text not null, octets integer not null, lieu text not null, ref text, primary key (compte, id))',
  // Dépôts (montant positif) et retraits (montant négatif)
  'create table if not exists mouvements (compte text not null, id text not null, date text not null, montant real not null, primary key (compte, id))',
  'create table if not exists serveur (cle text primary key, doc text not null)',
  'create table if not exists compteurs (cle text primary key, total integer not null, fin integer not null)',
  ...mt5.TABLES, ...notif.TABLES,
];
const pretes = new WeakMap();
function preparer(base) {
  if (!pretes.has(base)) pretes.set(base, base.batch(TABLES.map(t => base.prepare(t))).catch(e => { pretes.delete(base); throw e }));
  return pretes.get(base);
}

// Ajoute 1 au compteur ; faux si la limite est déjà atteinte
async function compter(base, cle, limite, fin) {
  return !!await base.prepare('insert into compteurs (cle, total, fin) values (?1, 1, ?2) on conflict (cle) do update set total = total + 1 where total < ?3 returning total').bind(cle, fin, limite).first();
}

// ---------- Clé du serveur
// Empreinte du code d'installation. Il ne sert qu'à créer le tout premier compte, l'administrateur.
const INSTALLATION = '272aae6aa1bcbcbec1deeaaea1b80667c76ee74cca8823a3acc54b2bcf0e1740';
const cles = new WeakMap(), codeValide = env => typeof env.CLE_SECRETE === 'string' && env.CLE_SECRETE.trim().length >= 20 ? env.CLE_SECRETE.trim() : null;
// Clé de la base, sinon CLE_SECRETE, sinon une clé neuve. Jamais de clé neuve s'il y a déjà des comptes : leurs mots de passe ne marcheraient plus.
async function cleServeur(env) {
  const B = env.BASE; if (cles.has(B)) return cles.get(B);
  const lire = async () => (await B.prepare("select doc from serveur where cle = 'cle'").first())?.doc;
  let k = await lire();
  if (!k) {
    if (codeValide(env)) return codeValide(env);
    if (await B.prepare('select 1 as ok from comptes limit 1').first()) throw new Erreur('configuration', 500);
    await B.prepare("insert into serveur (cle, doc) values ('cle', ?) on conflict (cle) do nothing").bind(randomBytes(32).toString('hex')).run();
    k = await lire();
  }
  cles.set(B, k); return k;
}

// ---------- Comptes
// Le navigateur transforme le mot de passe en « preuve » (PBKDF2, 600 000 tours). Le mot de passe lui-même n'arrive jamais ici.
// Le serveur ne garde qu'une empreinte de cette preuve, liée à la clé du serveur.
const MODES = ['fermees', 'code', 'ouvertes'], H = 3600e3;
const empreinte = (env, sel, preuve) => createHmac('sha256', 'compte.' + env.CLE).update(sel + '.' + preuve).digest();
const idSession = (jeton, env) => createHmac('sha256', 'session.' + env.CLE).update(jeton).digest('hex');
const jetonDe = req => (req.headers.get('Cookie') || '').match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{64})`))?.[1];
const cookie = (v, age) => ({ 'Set-Cookie': `${COOKIE}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict` });
const preuveValide = v => { if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) throw new Erreur('requete'); return v };
const identifiantValide = v => { const i = String(v ?? '').trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(i)) throw new Erreur('identifiant'); return i };
const memeTexte = (a, b) => timingSafeEqual(hache(String(a)), hache(String(b)));
const nouveauCode = () => { const l = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...randomBytes(8)].map(o => l[o & 31]).join('') };

// Limite les essais ratés, par adresse et par compte
async function garde(B, cles) {
  const h = Math.floor(Date.now() / H), k = Object.entries(cles).map(([c, max]) => [`echec:${c}:${h}`, max]);
  for (const [c, max] of k) if (((await B.prepare('select total from compteurs where cle = ?').bind(c).first())?.total || 0) >= max) throw new Erreur('essais', 429);
  return async code => { for (const [c] of k) await compter(B, c, 1e9, Date.now() + H); throw new Erreur(code, 403) };
}
async function lireInscriptions(B) {
  const r = await B.prepare("select doc from serveur where cle = 'inscriptions'").first(); if (r) return JSON.parse(r.doc);
  await B.prepare("insert into serveur (cle, doc) values ('inscriptions', ?) on conflict (cle) do nothing").bind(JSON.stringify({ mode: 'code', code: nouveauCode() })).run();
  return JSON.parse((await B.prepare("select doc from serveur where cle = 'inscriptions'").first()).doc);
}
async function ouvrirSession(env, compte) {
  const t = Date.now(), jeton = randomBytes(32).toString('hex'), B = env.BASE;
  await B.batch([
    B.prepare('delete from connexions where fin < ?').bind(t), B.prepare('delete from compteurs where fin < ?').bind(t),
    B.prepare('insert into connexions (id, compte, fin) values (?, ?, ?)').bind(idSession(jeton, env), compte, t + JOURS * 864e5),
  ]);
  return json({ id: compte }, 200, cookie(jeton, JOURS * 86400));
}
async function connexion(req, env, ip) {
  const x = await req.json().catch(() => ({})), i = identifiantValide(x.identifiant), p = preuveValide(x.preuve), B = env.BASE;
  const rate = await garde(B, { ['ip.' + ip]: 60, ['ip.' + ip + '.' + i]: 10, ['compte.' + i]: 50 });
  const c = await B.prepare('select id, sel, empreinte from comptes where identifiant = ?').bind(i).first();
  const bon = timingSafeEqual(empreinte(env, c?.sel || 'aucun', p), c ? Buffer.from(c.empreinte, 'hex') : Buffer.alloc(32));
  if (!c || !bon) await rate('identifiants');
  return ouvrirSession(env, c.id);
}
async function inscription(req, env, ip) {
  const x = await req.json().catch(() => ({})), i = identifiantValide(x.identifiant), p = preuveValide(x.preuve), B = env.BASE, code = String(x.code ?? '').trim();
  const premier = !await B.prepare('select 1 as ok from comptes limit 1').first(), rate = await garde(B, { ['code.' + ip]: 15 });
  // Le tout premier compte est l'administrateur : il faut le code d'installation, ou CLE_SECRETE
  if (premier) { if (!memeTexte(hache(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).toString('hex'), INSTALLATION) && !(codeValide(env) && memeTexte(code, codeValide(env)))) await rate('code_installation') }
  else {
    const r = await lireInscriptions(B);
    if (r.mode === 'fermees') throw new Erreur('inscriptions_fermees', 403);
    if (r.mode === 'code' && !memeTexte(code.toUpperCase(), r.code)) await rate('code_invitation');
  }
  if (await B.prepare('select 1 as ok from comptes where identifiant = ?').bind(i).first()) throw new Erreur('identifiant_pris', 409);
  if (!await compter(B, `inscription:${ip}:${Math.floor(Date.now() / H)}`, 20, Date.now() + H)) throw new Erreur('essais', 429);
  const id = randomUUID(), sel = randomBytes(16).toString('hex');
  if (!await B.prepare('insert into comptes (id, identifiant, sel, empreinte, admin, cree) values (?, ?, ?, ?, ?, ?) on conflict (identifiant) do nothing returning id').bind(id, i, sel, empreinte(env, sel, p).toString('hex'), premier ? 1 : 0, Date.now()).first()) throw new Erreur('identifiant_pris', 409);
  return ouvrirSession(env, id);
}
async function changerPreuve(env, id, preuve, provisoire) {
  const sel = randomBytes(16).toString('hex'), B = env.BASE;
  await B.batch([B.prepare('update comptes set sel = ?, empreinte = ?, provisoire = ? where id = ?').bind(sel, empreinte(env, sel, preuveValide(preuve)).toString('hex'), provisoire, id), B.prepare('delete from connexions where compte = ?').bind(id)]);
}
// Mot de passe administrateur oublié : CLE_SECRETE, ajoutée dans Cloudflare, permet d'en choisir un nouveau
async function recuperation(req, env, ip) {
  const x = await req.json().catch(() => ({})), i = identifiantValide(x.identifiant), p = preuveValide(x.preuve), rate = await garde(env.BASE, { ['code.' + ip]: 15 });
  const c = await env.BASE.prepare('select id from comptes where identifiant = ? and admin = 1').bind(i).first();
  if (!codeValide(env) || !memeTexte(String(x.code ?? '').trim(), codeValide(env)) || !c) await rate('recuperation');
  await changerPreuve(env, c.id, p, 0);
  return ouvrirSession(env, c.id);
}
// ---------- Photos
// Petite copie (listes, IA) dans KV ; grande photo (1 Mo maximum) dans Backblaze s'il est connecté, sinon dans KV.
const GRANDE = 1048576, PETITE = 250000, cleGrande = (c, id) => `grande/${c}/${id}`;
const TYPES = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' }, typeDe = id => TYPES[id.split('.').pop()];
const extension = o => o[0] === 0xff && o[1] === 0xd8 ? 'jpg' : o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47 ? 'png' : Buffer.from(o.subarray(0, 4)).toString() === 'RIFF' && Buffer.from(o.subarray(8, 12)).toString() === 'WEBP' ? 'webp' : null;
async function lireStockage(B) { const r = await B.prepare("select doc from serveur where cle = 'stockage'").first(); return r ? JSON.parse(r.doc) : { limiteMo: 500, b2: null } }
const ecrireStockage = (B, d) => B.prepare("insert into serveur (cle, doc) values ('stockage', ?1) on conflict (cle) do update set doc = ?1").bind(JSON.stringify(d)).run();
async function configB2(env) {
  const d = await lireStockage(env.BASE); if (!d.b2) return null;
  const [id, cle] = await Promise.all([dechiffrer(env, d.b2.id), dechiffrer(env, d.b2.cle)]); if (!id || !cle) throw new Erreur('stockage', 500);
  return { id, cle };
}
async function ajouterPhoto(env, moi, grande, petite) {
  const B = env.BASE, ext = extension(grande);
  if (!ext || extension(petite) !== ext || grande.length > GRANDE || petite.length > PETITE) throw new Erreur('image');
  const { limiteMo } = await lireStockage(B), octets = grande.length + petite.length, u = await B.prepare('select coalesce(sum(octets), 0) as o from photos where compte = ?').bind(moi).first();
  if (u.o + octets > limiteMo * 1e6) throw new Erreur('quota_compte', 413);
  if (!await compter(B, `photos:${moi}:` + new Date().toISOString().slice(0, 10), 100, Date.now() + 2 * 864e5)) throw new Erreur('photos_jour', 429);
  const id = randomUUID() + '.' + ext, cfg = await configB2(env);
  const mettre = (k, o) => env.PHOTOS.put(k, o).catch(e => { console.error(e); throw new Erreur('stockage_plein', 507) });
  await mettre(moi + '/' + id, petite);
  try {
    let ref = null;
    if (cfg) ref = await b2.envoyer(cfg, moi + '/' + id, grande, typeDe(id), Erreur); else await mettre(cleGrande(moi, id), grande);
    await B.prepare('insert into photos (compte, id, octets, lieu, ref) values (?, ?, ?, ?, ?)').bind(moi, id, octets, cfg ? 'b2' : 'kv', ref).run();
  } catch (e) { await env.PHOTOS.delete(moi + '/' + id).catch(() => {}); throw e }
  return id;
}
// Photo d'un trade rejoué : une seule copie, sans la limite de 100 photos par jour (900 par jour : Cloudflare offre 1 000 écritures KV par jour, le reste sert aux photos des vrais trades)
async function ajouterRejouee(env, moi, o, cle = 'rejeu', max = 900) {
  const B = env.BASE; if (extension(o) !== 'png' || o.length > 600000) throw new Erreur('image');
  const { limiteMo } = await lireStockage(B), u = await B.prepare('select coalesce(sum(octets), 0) as o from photos where compte = ?').bind(moi).first();
  if (u.o + o.length > limiteMo * 1e6) throw new Erreur('quota_compte', 413);
  if (!await compter(B, `${cle}:${moi}:` + new Date().toISOString().slice(0, 10), max, Date.now() + 2 * 864e5)) throw new Erreur(cle === 'rejeu' ? 'rejeu_jour' : 'photos_jour', 429);
  const id = randomUUID() + '.png';
  await env.PHOTOS.put(moi + '/' + id, o).catch(e => { console.error(e); throw new Erreur('stockage_plein', 507) });
  await B.prepare("insert into photos (compte, id, octets, lieu, ref) values (?, ?, ?, 'petite', null)").bind(moi, id, o.length).run();
  return id;
}
async function effacerPhoto(env, moi, p) {
  if (p.lieu === 'b2') { const cfg = await configB2(env); if (!cfg) throw new Erreur('stockage', 502); await b2.supprimer(cfg, moi + '/' + p.id, p.ref, Erreur) }
  else if (p.lieu !== 'petite') await env.PHOTOS.delete(cleGrande(moi, p.id));
  await env.PHOTOS.delete(moi + '/' + p.id);
  await env.BASE.prepare('delete from photos where compte = ? and id = ?').bind(moi, p.id).run();
}
async function vueStockage(B) {
  const d = await lireStockage(B), t = (await B.prepare('select lieu, count(*) as n, sum(octets) as o from photos group by lieu').all()).results, de = l => t.find(x => x.lieu === l) || { n: 0, o: 0 };
  return { limiteMo: d.limiteMo, b2: d.b2?.bucket || null, octets: de('kv').o + de('b2').o + de('petite').o, photos: de('kv').n + de('b2').n + de('petite').n, aDeplacer: d.b2 ? de('kv').n : 0 };
}

// Efface photos puis données. Les photos partent par lots : à rappeler tant que fini est faux.
async function effacerCompte(env, id) {
  const B = env.BASE;
  const l = (await B.prepare('select id, lieu, ref from photos where compte = ? limit 12').bind(id).all()).results;
  for (const p of l) await effacerPhoto(env, id, p);
  if (l.length === 12) return false;
  await B.batch(['connexions where compte', 'journal where compte', 'preferences where compte', 'mouvements where compte', 'mt5 where compte', 'ordres where compte', 'suivis where compte', 'positions where compte', 'signaux where compte', 'captures where compte', 'abonnements where compte', 'messages where compte', 'comptes where id'].map(t => B.prepare(`delete from ${t} = ?`).bind(id)));
  return true;
}

const texte = (v, max) => String(v ?? '').slice(0, max);
const nombre = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const choix = (v, l) => { if (!l.includes(v)) throw new Erreur('requete'); return v };
const MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
// Liste de textes courts, sans vide ni doublon
const liste = (v, n, max) => Array.isArray(v) ? [...new Set(v.map(x => texte(x, max).trim()).filter(Boolean))].slice(0, n) : [];
function trade(t) {
  if (!t || typeof t !== 'object' || !texte(t.actif, 60).trim() || !MOMENT.test(t.date) || (t.photo && !PHOTO.test(t.photo)) || (t.photo2 && !PHOTO.test(t.photo2)) || (t.fin && !MOMENT.test(t.fin))) throw new Erreur('requete');
  return {
    actif: texte(t.actif, 60).trim(), sens: choix(t.sens, ['achat', 'vente']), ut: texte(t.ut, 10), strat: texte(t.strat, 100),
    entree: nombre(t.entree), sl: nombre(t.sl), tp: nombre(t.tp), date: t.date, resu: choix(t.resu, ['ouvert', 'gagne', 'perdu', 'neutre']),
    pnl: nombre(t.pnl), ...(t.risque > 0 ? { risque: nombre(t.risque) } : {}), com: texte(t.com, 5000), photo: t.photo || null, sig: texte(t.sig, 700),
    avis: t.avis ? { titre: texte(t.avis.titre, 60), n: nombre(t.avis.n), taux: nombre(t.avis.taux) } : null,
    // fin : date de clôture ; photo2 : photo de sortie ; conditions : liste de contrôle au moment de l'entrée
    fin: t.resu !== 'ouvert' && t.fin || null, photo2: t.resu !== 'ouvert' && t.photo2 || null, erreurs: t.resu === 'ouvert' ? [] : liste(t.erreurs, 15, 40),
    conditions: t.conditions && Number.isInteger(t.conditions.n) && t.conditions.n > 0 ? { n: Math.min(10, t.conditions.n), manque: liste(t.conditions.manque, 10, 80) } : null,
    // Trade passé par MetaTrader 5, relu d'une sauvegarde. Un trade existant garde ce que le serveur a noté.
    ...(t.rejeu && typeof t.rejeu === 'object' ? { rejeu: { r: nombre(t.rejeu.r), sortie: nombre(t.rejeu.sortie), lots: nombre(t.rejeu.lots) } } : {}),
    // Mesures de MT5 à l'entrée, voir public/criteres.js
    ...(Array.isArray(t.mes) && t.mes.length === 5 ? { mes: t.mes.map(nombre) } : {}),
    ...(t.mt5 && typeof t.mt5 === 'object' ? { mt5: { demo: t.mt5.demo === true, ...(t.mt5.manuel === true ? { manuel: true } : {}), auto: t.mt5.auto === true, complete: true, monnaie: texte(t.mt5.monnaie, 8), lots: nombre(t.mt5.lots), prix: nombre(t.mt5.prix), stop: nombre(t.mt5.stop), objectif: nombre(t.mt5.objectif), risque: nombre(t.mt5.risque) } } : {}),
  };
}
// Réussi ou Perdant : le trade est définitif
const MODIFIABLE = "json_extract(journal.doc, '$.resu') not in ('gagne', 'perdu')";
const borne = (v, a, b) => { if (!Number.isInteger(v) || v < a || v > b) throw new Erreur('requete'); return v };

// Réglages de l'IA. Les clés API sont chiffrées avec une clé tirée de celle du serveur et ne ressortent jamais du serveur.
const coffre = env => crypto.subtle.importKey('raw', hache('cles-ia.' + env.CLE), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function chiffrer(env, s) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return Buffer.concat([iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await coffre(env), new TextEncoder().encode(s)))]).toString('base64');
}
async function dechiffrer(env, s) {
  const b = Buffer.from(s, 'base64');
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, await coffre(env), b.subarray(12))) } catch { return null }
}
const LIMITE = 60, NOMS = Object.keys(IA), jourAnalyse = moi => `analyse:${moi}:` + new Date().toISOString().slice(0, 10);
async function lireIA(B, moi) { const r = await B.prepare("select doc from preferences where compte = ? and cle = 'ia'").bind(moi).first(); return r ? JSON.parse(r.doc) : { fournisseur: 'aucune', limite: LIMITE } }
const ecrire = (B, moi, cle, d) => B.prepare('insert into preferences (compte, cle, doc) values (?1, ?2, ?3) on conflict (compte, cle) do update set doc = ?3').bind(moi, cle, JSON.stringify(d)).run();
async function vueIA(B, env, moi) {
  const d = await lireIA(B, moi), u = await B.prepare('select total from compteurs where cle = ?').bind(jourAnalyse(moi)).first(), v = { fournisseur: d.fournisseur, limite: d.limite, utilise: u?.total || 0 };
  for (const n of NOMS) { const c = d[n]?.cle ? await dechiffrer(env, d[n].cle) : null; v[n] = { cle: c ? '…' + c.slice(-4) : null, modele: d[n]?.modele || IA[n].defaut } }
  return v;
}
const cleValide = v => { const c = String(v ?? '').trim(); if (!/^[\x21-\x7e]{20,300}$/.test(c)) throw new Erreur('cle'); return c };

// Annonces du compte : clé Finance Calendar, sinon calendrier de MT5
async function lireAnnonces(env, moi) {
  const B = env.BASE, v = await B.prepare("select doc from preferences where compte = ? and cle = 'annonces'").bind(moi).first(), d = v ? JSON.parse(v.doc) : null;
  const cle = d && await dechiffrer(env, d.cle); if (!cle) return await mt5.calendrier(B, moi) || annonces.vue(null);
  // Un essai par heure au plus, même avec plusieurs onglets
  if (!annonces.aJour(d) && await compter(B, `annonces:${moi}:` + new Date().toISOString().slice(0, 13), 1, Date.now() + H)) await ecrire(B, moi, 'annonces', await annonces.actualiser(d, cle, Erreur));
  return annonces.vue(d, '…' + cle.slice(-4));
}
// Complète un trade, même clôturé : une photo manquante, ou les erreurs et le commentaire d'un trade clôturé par MT5. Une seule fois.
// Réunit un trade noté par MT5 et le même trade saisi à la main. Le résultat de MT5 fait foi ; rien n'est perdu de la saisie
async function reunir(env, moi, id, x) {
  const B = env.BASE, autre = x?.autre; if (!UUID.test(autre || '') || autre === id) throw new Erreur('requete');
  const l = (await B.prepare('select id, doc from journal where compte = ? and id in (?, ?)').bind(moi, id, autre).all()).results, A = l.find(y => y.id === id)?.doc, C = l.find(y => y.id === autre)?.doc;
  if (!A || !C) throw new Erreur('doublon', 409);
  const a = JSON.parse(A), b = JSON.parse(C);
  if (!a.mt5 || b.mt5 || a.rejeu || b.rejeu || a.actif !== b.actif || a.sens !== b.sens || Math.abs(Date.parse(a.date + 'Z') - Date.parse(b.date + 'Z')) > 864e5 || (a.resu === 'gagne' && b.resu === 'perdu') || (a.resu === 'perdu' && b.resu === 'gagne')) throw new Erreur('doublon', 409);
  if (x.distinct === true) {
    await B.prepare("update journal set doc = json_set(doc, '$.mt5.distincts', json(?)) where compte = ? and id = ?").bind(JSON.stringify([...new Set([...(a.mt5.distincts || []), autre])].slice(-20)), moi, id).run(); return;
  }
  const d = { ...a, com: [...new Set([a.com, b.com].filter(Boolean))].join('\n').slice(0, 5000), avis: a.avis || b.avis || null, conditions: a.conditions || b.conditions || null, photo: a.photo || b.photo, sig: a.photo ? a.sig : b.sig || '' }, clos = a.resu !== 'ouvert';
  if (!a.mes && b.mes) d.mes = b.mes; if (!a.risque && !a.mt5.risque && b.risque) d.risque = b.risque;
  if (clos) { d.photo2 = a.photo2 || b.photo2 || null; d.erreurs = [...new Set([...(a.erreurs || []), ...(b.erreurs || [])])].slice(0, 15) }
  const neuf = JSON.stringify(d), [r] = await B.batch([
    B.prepare('update journal set doc = ?1 where compte = ?2 and id = ?3 and doc = ?4 and exists (select 1 from journal where compte = ?2 and id = ?5 and doc = ?6) returning id').bind(neuf, moi, id, A, autre, C),
    B.prepare('delete from journal where compte = ?1 and id = ?2 and doc = ?3 and exists (select 1 from journal where compte = ?1 and id = ?4 and doc = ?5)').bind(moi, autre, C, id, neuf),
  ]);
  if (!r.results.length) throw new Erreur('doublon', 409); // MT5 vient de modifier ce trade : à refaire
  for (const p of [b.photo, b.photo2]) if (p && p !== d.photo && p !== d.photo2) { const y = await B.prepare('select id, lieu, ref from photos where compte = ? and id = ?').bind(moi, p).first(); if (y) await effacerPhoto(env, moi, y).catch(e => console.error(e)) }
}
async function completer(B, moi, id, x) {
  const l = await B.prepare('select doc from journal where compte = ? and id = ?').bind(moi, id).first(); if (!l) throw new Erreur('requete', 404);
  const d = JSON.parse(l.doc);
  for (const k of ['photo', 'photo2']) if (x[k] !== undefined) {
    if (d[k] || k === 'photo2' && d.resu === 'ouvert') throw new Erreur('verrouille', 409);
    if (!PHOTO.test(x[k]) || !await B.prepare('select 1 as ok from photos where compte = ? and id = ?').bind(moi, x[k]).first()) throw new Erreur('image');
    d[k] = x[k]; if (k === 'photo') d.sig = '';
  }
  if (x.erreurs !== undefined || x.com !== undefined) {
    if (!d.mt5?.auto || d.mt5.complete) throw new Erreur('verrouille', 409);
    d.erreurs = liste(x.erreurs, 15, 40); if (texte(x.com, 5000).trim()) d.com = texte(x.com, 5000).trim(); d.mt5.complete = true;
  }
  // Trade MT5 ouvert sans stop : la somme risquée peut être donnée une fois, même après la clôture
  if (x.risque !== undefined) {
    if (!d.mt5 || d.mt5.risque > 0 || d.risque > 0) throw new Erreur('verrouille', 409);
    if (!(typeof x.risque === 'number' && x.risque > 0 && x.risque <= 1e12)) throw new Erreur('requete');
    d.risque = x.risque;
  }
  if (!await B.prepare('update journal set doc = ? where compte = ? and id = ? and doc = ? returning id').bind(JSON.stringify(d), moi, id, l.doc).first()) throw new Erreur('verrouille', 409);
}

async function api(req, env, url, fond) {
  const m = req.method, [, , quoi, id, sous] = url.pathname.split('/'), B = env.BASE;
  // Programme MetaTrader 5 : identifié par son code de liaison, sans cookie
  if (m === 'POST' && quoi === 'mt5' && id === 'echange') { await preparer(B); return mt5.echanger(req, B, fond) }
  if (m === 'POST' && quoi === 'mt5' && id === 'image') { await preparer(B); return mt5.recevoirPhoto(req, B) }
  if (m === 'POST' && quoi === 'mt5' && id === 'rejoue' && sous === 'liste') { await preparer(B); return mt5.dejaRejoues(req, B) }
  if (m === 'POST' && quoi === 'mt5' && id === 'position') { await preparer(B); return mt5.recevoirPosition(req, B, (c, o) => ajouterRejouee(env, c, o, 'photos', 100), (c, p) => effacerPhoto(env, c, { id: p, lieu: 'petite' })) }
  if (m === 'POST' && quoi === 'mt5' && id === 'rejoue') { await preparer(B); return mt5.recevoirRejoue(req, B, (c, o) => ajouterRejouee(env, c, o)) }
  // Refuse les écritures venant d'un autre site
  if (m !== 'GET' && req.headers.get('Origin') !== url.origin) throw new Erreur('requete', 403);
  await preparer(B);
  env = { ...env, CLE: await cleServeur(env) };
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  if (m === 'POST' && quoi === 'connexion') return connexion(req, env, ip);
  if (m === 'POST' && quoi === 'inscription') return inscription(req, env, ip);
  if (m === 'POST' && quoi === 'recuperation') return recuperation(req, env, ip);
  if (m === 'GET' && quoi === 'etat') return json({ installe: !!await B.prepare('select 1 as ok from comptes limit 1').first(), inscriptions: (await lireInscriptions(B)).mode });

  const jeton = jetonDe(req), sid = jeton && idSession(jeton, env);
  const compte = sid && await B.prepare('select c.id, c.identifiant, c.sel, c.empreinte, c.admin, c.provisoire from connexions s join comptes c on c.id = s.compte where s.id = ? and s.fin > ?').bind(sid, Date.now()).first();
  if (!compte) throw new Erreur('session', 401);
  const moi = compte.id; // toutes les requêtes ci-dessous sont limitées à ce compte
  // Un envoi préparé par un autre compte (autre onglet, trade gardé hors ligne) est refusé
  const prevu = req.headers.get('X-Compte'); if (prevu && prevu !== moi) throw new Erreur('session', 401);

  if (m === 'POST' && quoi === 'deconnexion') { await B.prepare('delete from connexions where id = ?').bind(sid).run(); return json({ ok: true }, 200, cookie('', 0)) }
  if (quoi === 'moi') {
    const x = await req.json().catch(() => ({})), rate = await garde(B, { ['moi.' + moi]: 10 });
    if (!timingSafeEqual(empreinte(env, compte.sel, preuveValide(x.actuelle)), Buffer.from(compte.empreinte, 'hex'))) await rate('mot_de_passe');
    if (m === 'PUT') { await changerPreuve(env, moi, x.preuve, 0); return ouvrirSession(env, moi) }
    if (m === 'DELETE') { if (compte.admin) throw new Erreur('administrateur', 403); return json({ fini: await effacerCompte(env, moi) }) }
  }
  if (quoi === 'comptes' || quoi === 'inscriptions' || quoi === 'stockage') { // administrateur seulement ; il ne voit ni les trades ni les photos des autres
    if (!compte.admin) throw new Erreur('interdit', 403);
    if (m === 'GET' && quoi === 'comptes') {
      const l = await B.prepare('select c.id, c.identifiant, c.admin, c.cree, (select count(*) from journal j where j.compte = c.id) as trades, (select coalesce(sum(octets), 0) from photos p where p.compte = c.id) as octets from comptes c order by c.cree').all();
      return json({ comptes: l.results, inscriptions: await lireInscriptions(B), stockage: await vueStockage(B) });
    }
    if (quoi === 'stockage') {
      const d = await lireStockage(B);
      if (m === 'PUT' && !id) { d.limiteMo = borne((await req.json().catch(() => ({}))).limiteMo, 10, 1000000); await ecrireStockage(B, d); return json(await vueStockage(B)) }
      if (m === 'POST' && id === 'b2') { // connecte Backblaze après un essai complet : écrire, relire, effacer
        const x = await req.json().catch(() => ({})), cfg = { id: String(x.id ?? '').trim(), cle: String(x.cle ?? '').trim() };
        if (!/^[A-Za-z0-9]{8,64}$/.test(cfg.id) || !/^[\x21-\x7e]{20,100}$/.test(cfg.cle)) throw new Erreur('b2_cle');
        const s = await b2.ouvrir(cfg, Erreur, true);
        if (d.b2 && d.b2.bucketId !== s.bucketId && await B.prepare("select 1 as ok from photos where lieu = 'b2' limit 1").first()) throw new Erreur('b2_autre');
        const nom = 'essai/' + randomUUID(), o = Buffer.from('essai'), f = await b2.envoyer(cfg, nom, o, 'text/plain', Erreur), r = await b2.lire(cfg, nom, Erreur);
        const relu = r.ok && (await r.text()) === 'essai'; await b2.supprimer(cfg, nom, f, Erreur); if (!relu) throw new Erreur('stockage', 502);
        d.b2 = { id: await chiffrer(env, cfg.id), cle: await chiffrer(env, cfg.cle), bucket: s.bucket, bucketId: s.bucketId };
        await ecrireStockage(B, d); return json(await vueStockage(B));
      }
      if (m === 'POST' && id === 'deplacer') { // par lots de 5 : à rappeler tant que aDeplacer n'est pas à zéro
        const cfg = await configB2(env); if (!cfg) throw new Erreur('requete');
        for (const p of (await B.prepare("select compte, id from photos where lieu = 'kv' limit 5").all()).results) {
          const o = await env.PHOTOS.get(cleGrande(p.compte, p.id), 'arrayBuffer'); if (!o) throw new Erreur('photo_absente', 404);
          const ref = await b2.envoyer(cfg, p.compte + '/' + p.id, new Uint8Array(o), typeDe(p.id), Erreur);
          await B.prepare("update photos set lieu = 'b2', ref = ? where compte = ? and id = ?").bind(ref, p.compte, p.id).run();
          await env.PHOTOS.delete(cleGrande(p.compte, p.id));
        }
        return json(await vueStockage(B));
      }
      throw new Erreur('requete', 404);
    }
    if (m === 'PUT' && quoi === 'inscriptions') {
      const x = await req.json().catch(() => ({})), r = await lireInscriptions(B), n = { mode: choix(x.mode, MODES), code: x.renouveler ? nouveauCode() : r.code };
      await B.prepare("update serveur set doc = ? where cle = 'inscriptions'").bind(JSON.stringify(n)).run(); return json(n);
    }
    if (quoi === 'comptes' && UUID.test(id || '') && id !== moi) {
      if (!await B.prepare('select 1 as ok from comptes where id = ?').bind(id).first()) throw new Erreur('requete', 404);
      if (m === 'PUT') { await changerPreuve(env, id, (await req.json().catch(() => ({}))).preuve, 1); return json({ ok: true }) }
      if (m === 'DELETE') return json({ fini: await effacerCompte(env, id) });
    }
    throw new Erreur('requete', 404);
  }
  if (m === 'GET' && quoi === 'donnees') {
    if (compte.admin) { await planAdmin(B, moi); await planRevise(B, moi); await objectifRevise(B, moi) }
    const [t, r, mv] = await B.batch([B.prepare('select id, doc from journal where compte = ? order by date desc, id').bind(moi), B.prepare("select doc from preferences where compte = ? and cle = 'regles'").bind(moi), B.prepare('select id, date, montant from mouvements where compte = ? order by date desc, id').bind(moi)]), ia = await vueIA(B, env, moi), st = await lireStockage(B), oc = await B.prepare('select coalesce(sum(octets), 0) as o from photos where compte = ?').bind(moi).first();
    return json({ trades: t.results.map(x => ({ ...JSON.parse(x.doc), id: x.id })), regles: r.results[0] ? JSON.parse(r.results[0].doc) : null, mouvements: mv.results, ia, moi: { id: moi, identifiant: compte.identifiant, admin: !!compte.admin, provisoire: !!compte.provisoire, octets: oc.o, limite: st.limiteMo * 1e6 } });
  }
  if (quoi === 'trades' && UUID.test(id || '')) {
    if (m === 'POST' && sous === 'reunir') { await reunir(env, moi, id, await req.json().catch(() => null)); return json({ ok: true }) }
    if (m === 'POST' && sous === 'completer') { await completer(B, moi, id, await req.json().catch(() => ({}))); return json({ ok: true }) }
    if (m === 'PUT') {
      const d = trade(await req.json().catch(() => null));
      // MT5 a peut-être ajouté la photo pendant la modification
      if (!d.photo) { const a = await B.prepare("select json_extract(doc, '$.photo') as p from journal where compte = ? and id = ? and json_extract(doc, '$.mt5') is not null").bind(moi, id).first(); if (a?.p) d.photo = a.p }
      if (!await B.prepare(`insert into journal (compte, id, date, doc) values (?1, ?2, ?3, ?4) on conflict (compte, id) do update set date = ?3, doc = case when json_extract(journal.doc, '$.mt5') is null then json_remove(?4, '$.mt5') else json_set(?4, '$.mt5', json(json_extract(journal.doc, '$.mt5'))) end where ${MODIFIABLE} returning id`).bind(moi, id, d.date, JSON.stringify(d)).first()) throw new Erreur('verrouille', 409);
      return json({ ok: true });
    }
    if (m === 'PATCH') { // description du graphique
      const { sig } = await req.json().catch(() => ({}));
      await B.prepare("update journal set doc = json_set(doc, '$.sig', ?) where compte = ? and id = ?").bind(texte(sig, 700), moi, id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await B.prepare(`delete from journal where compte = ? and id = ? and ${MODIFIABLE}`).bind(moi, id).run();
      if (await B.prepare('select 1 as ok from journal where compte = ? and id = ?').bind(moi, id).first()) throw new Erreur('verrouille', 409);
      return json({ ok: true });
    }
  }
  if (m === 'PUT' && quoi === 'regles') {
    const r = await req.json().catch(() => ({})), v = await B.prepare("select doc from preferences where compte = ? and cle = 'regles'").bind(moi).first(), avant = v ? JSON.parse(v.doc) : {};
    // Une ancienne version de la page n'envoie pas ces champs : on garde leur valeur
    const garde = (k, f) => k in r ? f(r[k]) : avant[k], perte = x => typeof x === 'number' && x > 0 && x <= 1e12 ? x : null;
    await ecrire(B, moi, 'regles', { perteJour: garde('perteJour', perte), perteSemaine: garde('perteSemaine', perte), conditions: garde('conditions', x => liste(x, 10, 80)), erreurs: garde('erreurs', x => liste(x, 15, 40)), sim: borne(r.sim, 30, 95), n: borne(r.n, 1, 100), win: borne(r.win, 1, 100), auto: garde('auto', x => x !== false), frais: garde('frais', x => typeof x === 'number' && x >= 0 && x <= 50 ? x : 5), poids: garde('poids', x => Array.isArray(x) && x.length === 5 && x.every(v => Number.isInteger(v) && v >= 0) && x.reduce((a, b) => a + b, 0) === 60 ? x : null), dev: texte(r.dev, 6) || '$', capital: typeof r.capital === 'number' && r.capital >= 0 && r.capital <= 1e12 ? r.capital : null });
    return json({ ok: true });
  }
  if (quoi === 'mouvements' && UUID.test(id || '')) {
    if (m === 'PUT') {
      const x = await req.json().catch(() => ({}));
      if (!/^\d{4}-\d\d-\d\d$/.test(x.date) || !nombre(x.montant) || Math.abs(x.montant) > 1e12) throw new Erreur('requete');
      if ((await B.prepare('select count(*) as n from mouvements where compte = ?').bind(moi).first()).n >= 1000) throw new Erreur('requete');
      await B.prepare('insert into mouvements (compte, id, date, montant) values (?, ?, ?, ?) on conflict (compte, id) do nothing').bind(moi, id, x.date, x.montant).run(); return json({ ok: true });
    }
    if (m === 'DELETE') { await B.prepare('delete from mouvements where compte = ? and id = ?').bind(moi, id).run(); return json({ ok: true }) }
  }
  if (quoi === 'ia') {
    if (m === 'POST' && id === 'test') { // vérifie la clé et donne les modèles disponibles
      const { fournisseur, cle } = await req.json().catch(() => ({})); choix(fournisseur, NOMS);
      const d = await lireIA(B, moi), c = cle ? cleValide(cle) : d[fournisseur]?.cle ? await dechiffrer(env, d[fournisseur].cle) : null;
      if (!c) throw new Erreur('cle_absente');
      return json({ modeles: await IA[fournisseur].modeles(c, Erreur) });
    }
    if (m === 'PUT' && !id) {
      const x = await req.json().catch(() => ({})), d = await lireIA(B, moi), f = choix(x.fournisseur, ['aucune', ...NOMS]);
      d.fournisseur = f; d.limite = borne(x.limite, 1, 1000);
      if (f !== 'aucune') {
        if (!/^[a-z0-9][a-z0-9.-]{2,79}$/.test(x.modele)) throw new Erreur('modele');
        d[f] = { cle: x.cle ? await chiffrer(env, cleValide(x.cle)) : d[f]?.cle, modele: x.modele };
        if (!d[f].cle || !await dechiffrer(env, d[f].cle)) throw new Erreur('cle_absente');
      }
      await ecrire(B, moi, 'ia', d); return json(await vueIA(B, env, moi));
    }
    if (m === 'DELETE' && NOMS.includes(id)) {
      const d = await lireIA(B, moi); delete d[id]; if (d.fournisseur === id) d.fournisseur = 'aucune';
      await ecrire(B, moi, 'ia', d); return json(await vueIA(B, env, moi));
    }
  }
  if (quoi === 'mt5') {
    if (m === 'POST' && id === 'labo') { await mt5.lancerLabo(B, moi, Erreur); return json(await mt5.vue(B, moi)) }
    if (m === 'DELETE' && id === 'labo') { await mt5.arreterLabo(B, moi); return json(await mt5.vue(B, moi)) }
    if (m === 'POST' && id === 'rejeu') { await mt5.lancerRejeu(B, moi, await req.json().catch(() => null) || {}, Erreur); return json(await mt5.vue(B, moi)) }
    if (m === 'DELETE' && id === 'rejeu') { if (sous === 'arret') { await mt5.arreterRejeu(B, moi); return json(await mt5.vue(B, moi)) } return json({ reste: await mt5.effacerRejeu(B, moi, p => effacerPhoto(env, moi, p)) }) }
    if (m === 'GET' && id === 'photo') return mt5.lirePhoto(B, moi, sous, Erreur);
    if (m === 'POST' && id === 'photo') return json(await mt5.demanderPhoto(B, moi, await req.json().catch(() => null) || {}, Erreur));
    if (m === 'GET') return json(await mt5.vue(B, moi, url.searchParams.has('tz') ? Number(url.searchParams.get('tz')) : undefined));
    if (m === 'POST' && id === 'avis') { const a = await req.json().catch(() => null) || {}; await mt5.noterAvis(B, moi, trade({ actif: a.actif, sens: a.sens, date: '2000-01-01T00:00', resu: 'ouvert', avis: a.avis, conditions: a.conditions }), a.age); return json({ ok: true }) }
    if (m === 'POST' && id === 'lien') return json({ code: await mt5.lier(B, moi) });
    if (m === 'POST' && id === 'ordre') { 
      const x = await req.json().catch(() => ({})), j = x.journal && typeof x.journal === 'object' ? x.journal : {};
      await mt5.commander(B, moi, x, actif => ({ ...trade({ actif, sens: x.sens, ut: j.ut, date: MOMENT.test(j.date) ? j.date : new Date().toISOString().slice(0, 16), resu: 'ouvert', sig: j.sig, avis: j.avis, conditions: j.conditions, mes: j.mes }), tz: Number.isInteger(j.tz) && Math.abs(j.tz) <= 900 ? j.tz : 0 }), Erreur);
      return json(await mt5.vue(B, moi));
    }
    if (m === 'DELETE') { await mt5.delier(B, moi); return json(await mt5.vue(B, moi)) }
  }
  if (quoi === 'notifications') {
    if (m === 'GET') return json(await notif.vue(B, moi));
    const { point } = await req.json().catch(() => ({}));
    if (m === 'POST' && id === 'essai') return json({ envoyees: await notif.notifier(B, moi, 'essai:' + Math.floor(Date.now() / 1e4), 'Les notifications fonctionnent', 'Vous serez prévenu quand le plan est respecté, avant une annonce et à la clôture d’un trade.') });
    if (m === 'POST' && !id) { await notif.abonner(B, moi, point, Erreur); return json(await notif.vue(B, moi)) }
    if (m === 'DELETE') { await notif.desabonner(B, moi, point); return json({ ok: true }) }
  }
  if (quoi === 'annonces') { // calendrier économique
    if (m === 'GET') return json(await lireAnnonces(env, moi));
    if (m === 'PUT') {
      const cle = cleValide((await req.json().catch(() => ({}))).cle), n = await annonces.actualiser({ cle: await chiffrer(env, cle) }, cle, Erreur);
      if (n.erreur && n.erreur !== 'annonces_quota') throw new Erreur(n.erreur, 502);
      await ecrire(B, moi, 'annonces', n); return json(annonces.vue(n, '…' + cle.slice(-4)));
    }
    if (m === 'DELETE') { await B.prepare("delete from preferences where compte = ? and cle = 'annonces'").bind(moi).run(); return json(annonces.vue(null)) }
  }
  if (quoi === 'photos') {
    if (m === 'POST' && !id) {
      if (Number(req.headers.get('Content-Length')) > GRANDE + PETITE + 5000) throw new Erreur('image', 413);
      const f = await req.formData().catch(() => { throw new Erreur('requete') }), [g, p] = [f.get('grande'), f.get('petite')];
      if (!(g instanceof Blob) || !(p instanceof Blob)) throw new Erreur('requete');
      return json({ id: await ajouterPhoto(env, moi, new Uint8Array(await g.arrayBuffer()), new Uint8Array(await p.arrayBuffer())) });
    }
    if (PHOTO.test(id || '')) {
      if (m === 'DELETE') {
        if (await B.prepare(`select 1 as ok from journal where compte = ? and (json_extract(doc, '$.photo') = ? or json_extract(doc, '$.photo2') = ?) and not (${MODIFIABLE})`).bind(moi, id, id).first()) throw new Erreur('verrouille', 409);
        const p = await B.prepare('select id, lieu, ref from photos where compte = ? and id = ?').bind(moi, id).first(); if (p) await effacerPhoto(env, moi, p);
        return json({ ok: true });
      }
      if (m === 'GET') {
        let o = null;
        if (sous === 'grande') {
          const p = await B.prepare('select lieu from photos where compte = ? and id = ?').bind(moi, id).first(); if (!p) throw new Erreur('image', 404);
          if (p.lieu === 'b2') { const r = await b2.lire(await configB2(env), moi + '/' + id, Erreur); if (!r.ok) throw new Erreur('stockage', 502); o = r.body } else o = await env.PHOTOS.get(p.lieu === 'petite' ? moi + '/' + id : cleGrande(moi, id), 'stream');
        } else o = await env.PHOTOS.get(moi + '/' + id, 'stream');
        if (!o) throw new Erreur('image', 404);
        return new Response(o, { headers: { 'Content-Type': typeDe(id), 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
      }
    }
  }
  if (m === 'POST' && quoi === 'analyse') {
    const d = await lireIA(B, moi); if (d.fournisseur === 'aucune') throw new Erreur('ia_absente');
    const ia = { fournisseur: d.fournisseur, modele: d[d.fournisseur].modele, cle: await dechiffrer(env, d[d.fournisseur].cle) };
    if (!ia.cle) throw new Erreur('cle_absente');
    const f = await req.formData().catch(() => { throw new Erreur('requete') }), images = [];
    // Une image est soit un nouveau fichier, soit le nom d'une photo déjà enregistrée
    for (const x of f.getAll('image').slice(0, 6)) {
      let o;
      if (typeof x === 'string') { if (!PHOTO.test(x)) throw new Erreur('image'); o = await env.PHOTOS.get(moi + '/' + x, 'arrayBuffer'); if (!o) throw new Erreur('photo_absente', 404) } else o = await x.arrayBuffer();
      const b = Buffer.from(o), e = extension(b); if (b.length > 1.5e6 || !e) throw new Erreur('image');
      images.push({ type: TYPES[e], data: b.toString('base64') });
    }
    let candidats; try { candidats = JSON.parse(f.get('candidats') || '[]') } catch { throw new Erreur('requete') }
    const autorise = () => compter(B, jourAnalyse(moi), d.limite, Date.now() + 2 * 864e5);
    return json(await analyser(ia, String(f.get('mode')), images, Array.isArray(candidats) ? candidats : [], autorise, Erreur));
  }
  throw new Erreur('requete', 404);
}

export default {
  async scheduled(_, env) { await preparer(env.BASE); const e = { ...env, CLE: await cleServeur(env) }; await notif.annoncer(env.BASE, c => lireAnnonces(e, c)) },
  async fetch(req, env, ctx) {
    // Travail à finir après la réponse (envoi des notifications)
    const taches = [], fond = p => ctx?.waitUntil ? ctx.waitUntil(p) : taches.push(p);
    const url = new URL(req.url);
    try {
      if (url.pathname === '/.well-known/assetlinks.json') { // lie le site à l'application Android
        const e = (env.EMPREINTE_APK || '').trim();
        return json(e ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'app.journal.trading', sha256_cert_fingerprints: [e] } }] : []);
      }
      if (url.pathname.startsWith('/api/')) { const r = await api(req, env, url, fond); await Promise.all(taches); return r }
      return new Response('Introuvable', { status: 404 });
    } catch (e) {
      if (e instanceof Erreur) return json({ erreur: e.code }, e.status);
      console.error(e);
      return json({ erreur: 'inconnu' }, 500);
    }
  },
};
