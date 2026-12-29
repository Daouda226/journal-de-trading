// Serveur du journal (Cloudflare Workers). Un seul utilisateur, protégé par le secret MOT_DE_PASSE.
// Secrets : MOT_DE_PASSE (12 caractères minimum) et EMPREINTE_APK (application Android, facultatif).
// L'IA, sa clé et ses limites se règlent dans l'application, onglet Réglages.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { analyser, IA } from './analyse.js';

const JOURS = 30, COOKIE = '__Host-session', PHOTO = /^[0-9a-f-]{36}\.jpg$/, UUID = /^[0-9a-f-]{36}$/;
const hache = s => createHash('sha256').update(s).digest();
const json = (x, status = 200, h = {}) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store', ...h } });
class Erreur extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status } }

const TABLES = [
  'create table if not exists trades (id text primary key, date text not null, doc text not null)',
  'create index if not exists trades_date on trades (date desc)',
  'create table if not exists reglages (id integer primary key check (id = 1), doc text not null)',
  'create table if not exists options (cle text primary key, doc text not null)',
  'create table if not exists sessions (id text primary key, fin integer not null)',
  'create table if not exists compteurs (cle text primary key, total integer not null, fin integer not null)',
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

// Le mot de passe entre dans l'empreinte : le changer ferme toutes les sessions.
const idSession = (jeton, env) => hache(jeton + '.' + env.MOT_DE_PASSE).toString('hex');
const jetonDe = req => (req.headers.get('Cookie') || '').match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{64})`))?.[1];
const cookie = (v, age) => ({ 'Set-Cookie': `${COOKIE}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict` });

async function connexion(req, env) {
  if (!env.MOT_DE_PASSE || env.MOT_DE_PASSE.length < 12) throw new Erreur('configuration', 500);
  const t = Date.now(), ip = req.headers.get('CF-Connecting-IP') || 'local', h = Math.floor(t / 3600e3);
  if (!await compter(env.BASE, `essai:${ip}:${h}`, 10, t + 3600e3)) throw new Erreur('essais', 429);
  const { motDePasse } = await req.json().catch(() => ({}));
  if (typeof motDePasse !== 'string' || !timingSafeEqual(hache(motDePasse), hache(env.MOT_DE_PASSE))) throw new Erreur('mot_de_passe', 403);
  const jeton = randomBytes(32).toString('hex');
  await env.BASE.batch([
    env.BASE.prepare('delete from sessions where fin < ?').bind(t),
    env.BASE.prepare('delete from compteurs where fin < ?').bind(t),
    env.BASE.prepare('insert into sessions (id, fin) values (?, ?)').bind(idSession(jeton, env), t + JOURS * 864e5),
  ]);
  return json({ ok: true }, 200, cookie(jeton, JOURS * 86400));
}

const texte = (v, max) => String(v ?? '').slice(0, max);
const nombre = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const choix = (v, l) => { if (!l.includes(v)) throw new Erreur('requete'); return v };
function trade(t) {
  if (!t || typeof t !== 'object' || !texte(t.actif, 60).trim() || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(t.date) || (t.photo && !PHOTO.test(t.photo))) throw new Erreur('requete');
  return {
    actif: texte(t.actif, 60).trim(), sens: choix(t.sens, ['achat', 'vente']), ut: texte(t.ut, 10), strat: texte(t.strat, 100),
    entree: nombre(t.entree), sl: nombre(t.sl), tp: nombre(t.tp), date: t.date, resu: choix(t.resu, ['ouvert', 'gagne', 'perdu', 'neutre']),
    pnl: nombre(t.pnl), com: texte(t.com, 5000), photo: t.photo || null, sig: texte(t.sig, 700),
    avis: t.avis ? { titre: texte(t.avis.titre, 60), n: nombre(t.avis.n), taux: nombre(t.avis.taux) } : null,
  };
}
// Réussi ou Perdant : le trade est définitif
const MODIFIABLE = "json_extract(trades.doc, '$.resu') not in ('gagne', 'perdu')";
const borne = (v, a, b) => { if (!Number.isInteger(v) || v < a || v > b) throw new Erreur('requete'); return v };

// Réglages de l'IA. Les clés API sont chiffrées avec une clé tirée du mot de passe et ne ressortent jamais du serveur.
const coffre = env => crypto.subtle.importKey('raw', hache('cles-ia.' + env.MOT_DE_PASSE), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function chiffrer(env, s) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return Buffer.concat([iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await coffre(env), new TextEncoder().encode(s)))]).toString('base64');
}
async function dechiffrer(env, s) {
  const b = Buffer.from(s, 'base64');
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, await coffre(env), b.subarray(12))) } catch { return null } // mot de passe changé
}
const LIMITE = 60, NOMS = Object.keys(IA), jourAnalyse = () => 'analyse:' + new Date().toISOString().slice(0, 10);
async function lireIA(B) { const r = await B.prepare("select doc from options where cle = 'ia'").first(); return r ? JSON.parse(r.doc) : { fournisseur: 'aucune', limite: LIMITE } }
const ecrireIA = (B, d) => B.prepare("insert into options (cle, doc) values ('ia', ?1) on conflict (cle) do update set doc = ?1").bind(JSON.stringify(d)).run();
async function vueIA(B, env) {
  const d = await lireIA(B), u = await B.prepare('select total from compteurs where cle = ?').bind(jourAnalyse()).first(), v = { fournisseur: d.fournisseur, limite: d.limite, utilise: u?.total || 0 };
  for (const n of NOMS) { const c = d[n]?.cle ? await dechiffrer(env, d[n].cle) : null; v[n] = { cle: c ? '…' + c.slice(-4) : null, modele: d[n]?.modele || IA[n].defaut } }
  return v;
}
const cleValide = v => { const c = String(v ?? '').trim(); if (!/^[\x21-\x7e]{20,300}$/.test(c)) throw new Erreur('cle'); return c };

async function api(req, env, url) {
  const m = req.method, [, , quoi, id] = url.pathname.split('/'), B = env.BASE;
  // Refuse les écritures venant d'un autre site
  if (m !== 'GET' && req.headers.get('Origin') !== url.origin) throw new Erreur('requete', 403);
  await preparer(B);
  if (m === 'POST' && quoi === 'connexion') return connexion(req, env);

  const jeton = jetonDe(req), sid = jeton && env.MOT_DE_PASSE && idSession(jeton, env);
  if (!sid || !await B.prepare('select 1 as ok from sessions where id = ? and fin > ?').bind(sid, Date.now()).first()) throw new Erreur('session', 401);

  if (m === 'POST' && quoi === 'deconnexion') { await B.prepare('delete from sessions where id = ?').bind(sid).run(); return json({ ok: true }, 200, cookie('', 0)) }
  if (m === 'GET' && quoi === 'donnees') {
    const [t, r] = await B.batch([B.prepare('select id, doc from trades order by date desc, id'), B.prepare('select doc from reglages where id = 1')]), ia = await vueIA(B, env);
    return json({ trades: t.results.map(x => ({ ...JSON.parse(x.doc), id: x.id })), regles: r.results[0] ? JSON.parse(r.results[0].doc) : null, ia });
  }
  if (quoi === 'trades' && UUID.test(id || '')) {
    if (m === 'PUT') {
      const d = trade(await req.json().catch(() => null));
      if (!await B.prepare(`insert into trades (id, date, doc) values (?1, ?2, ?3) on conflict (id) do update set date = ?2, doc = ?3 where ${MODIFIABLE} returning id`).bind(id, d.date, JSON.stringify(d)).first()) throw new Erreur('verrouille', 409);
      return json({ ok: true });
    }
    if (m === 'PATCH') { // description du graphique
      const { sig } = await req.json().catch(() => ({}));
      await B.prepare("update trades set doc = json_set(doc, '$.sig', ?) where id = ?").bind(texte(sig, 700), id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await B.prepare(`delete from trades where id = ? and ${MODIFIABLE}`).bind(id).run();
      if (await B.prepare('select 1 as ok from trades where id = ?').bind(id).first()) throw new Erreur('verrouille', 409);
      return json({ ok: true });
    }
  }
  if (m === 'PUT' && quoi === 'regles') {
    const r = await req.json().catch(() => ({}));
    await B.prepare('insert into reglages (id, doc) values (1, ?1) on conflict (id) do update set doc = ?1').bind(JSON.stringify({ sim: borne(r.sim, 30, 95), n: borne(r.n, 1, 100), win: borne(r.win, 1, 100), dev: texte(r.dev, 6) || '$', capital: typeof r.capital === 'number' && r.capital >= 0 && r.capital <= 1e12 ? r.capital : null })).run();
    return json({ ok: true });
  }
  if (quoi === 'ia') {
    if (m === 'POST' && id === 'test') { // vérifie la clé et donne les modèles disponibles
      const { fournisseur, cle } = await req.json().catch(() => ({})); choix(fournisseur, NOMS);
      const d = await lireIA(B), c = cle ? cleValide(cle) : d[fournisseur]?.cle ? await dechiffrer(env, d[fournisseur].cle) : null;
      if (!c) throw new Erreur('cle_absente');
      return json({ modeles: await IA[fournisseur].modeles(c, Erreur) });
    }
    if (m === 'PUT' && !id) {
      const x = await req.json().catch(() => ({})), d = await lireIA(B), f = choix(x.fournisseur, ['aucune', ...NOMS]);
      d.fournisseur = f; d.limite = borne(x.limite, 1, 1000);
      if (f !== 'aucune') {
        if (!/^[a-z0-9][a-z0-9.-]{2,79}$/.test(x.modele)) throw new Erreur('modele');
        d[f] = { cle: x.cle ? await chiffrer(env, cleValide(x.cle)) : d[f]?.cle, modele: x.modele };
        if (!d[f].cle || !await dechiffrer(env, d[f].cle)) throw new Erreur('cle_absente');
      }
      await ecrireIA(B, d); return json(await vueIA(B, env));
    }
    if (m === 'DELETE' && NOMS.includes(id)) {
      const d = await lireIA(B); delete d[id]; if (d.fournisseur === id) d.fournisseur = 'aucune';
      await ecrireIA(B, d); return json(await vueIA(B, env));
    }
  }
  if (quoi === 'photos') {
    if (m === 'POST' && !id) {
      if (Number(req.headers.get('Content-Length')) > 3e6) throw new Erreur('image', 413);
      const o = new Uint8Array(await req.arrayBuffer());
      if (o.length > 3e6 || o[0] !== 0xff || o[1] !== 0xd8) throw new Erreur('image');
      const nom = randomUUID() + '.jpg';
      await env.PHOTOS.put(nom, o);
      return json({ id: nom });
    }
    if (PHOTO.test(id || '')) {
      if (m === 'DELETE') { await env.PHOTOS.delete(id); return json({ ok: true }) }
      if (m === 'GET') {
        const o = await env.PHOTOS.get(id, 'stream'); if (!o) throw new Erreur('image', 404);
        return new Response(o, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
      }
    }
  }
  if (m === 'POST' && quoi === 'analyse') {
    const d = await lireIA(B); if (d.fournisseur === 'aucune') throw new Erreur('ia_absente');
    const ia = { fournisseur: d.fournisseur, modele: d[d.fournisseur].modele, cle: await dechiffrer(env, d[d.fournisseur].cle) };
    if (!ia.cle) throw new Erreur('cle_absente');
    const f = await req.formData().catch(() => { throw new Erreur('requete') }), images = [];
    // Une image est soit un nouveau fichier, soit le nom d'une photo déjà enregistrée
    for (const x of f.getAll('image').slice(0, 6)) {
      let o;
      if (typeof x === 'string') { if (!PHOTO.test(x)) throw new Erreur('image'); o = await env.PHOTOS.get(x, 'arrayBuffer'); if (!o) throw new Erreur('photo_absente', 404) } else o = await x.arrayBuffer();
      const b = Buffer.from(o); if (b.length > 3e6 || b[0] !== 0xff || b[1] !== 0xd8) throw new Erreur('image');
      images.push(b.toString('base64'));
    }
    let candidats; try { candidats = JSON.parse(f.get('candidats') || '[]') } catch { throw new Erreur('requete') }
    const autorise = () => compter(B, jourAnalyse(), d.limite, Date.now() + 2 * 864e5);
    return json(await analyser(ia, String(f.get('mode')), images, Array.isArray(candidats) ? candidats : [], autorise, Erreur));
  }
  throw new Erreur('requete', 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname === '/.well-known/assetlinks.json') { // lie le site à l'application Android
        const e = (env.EMPREINTE_APK || '').trim();
        return json(e ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'app.journal.trading', sha256_cert_fingerprints: [e] } }] : []);
      }
      if (url.pathname.startsWith('/api/')) return await api(req, env, url);
      return new Response('Introuvable', { status: 404 });
    } catch (e) {
      if (e instanceof Erreur) return json({ erreur: e.code }, e.status);
      console.error(e);
      return json({ erreur: 'inconnu' }, 500);
    }
  },
};
