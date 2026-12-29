// Grandes photos sur Backblaze B2 (API native v3). La clé doit être limitée à un seul bucket privé.
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';

const sessions = new Map();
const appel = async (u, o, Erreur) => {
  let r; try { r = await fetch(u, { signal: AbortSignal.timeout(60_000), ...o }) } catch (e) { console.error(e); throw new Erreur('stockage', 502) }
  return r;
};
async function echec(r, Erreur) {
  const j = await r.json().catch(() => ({})); console.error('B2', r.status, j.code, j.message);
  return new Erreur(/cap_exceeded/.test(j.code || '') ? 'stockage_plein' : 'stockage', 502);
}
export async function ouvrir(cfg, Erreur, neuf = false) {
  const s = sessions.get(cfg.id); if (!neuf && s && s.cle === cfg.cle && s.fin > Date.now()) return s;
  const r = await appel('https://api.backblazeb2.com/b2api/v3/b2_authorize_account', { headers: { Authorization: 'Basic ' + Buffer.from(cfg.id + ':' + cfg.cle).toString('base64') } }, Erreur);
  if (r.status === 401) throw new Erreur('b2_cle', 502);
  if (!r.ok) throw await echec(r, Erreur);
  const j = await r.json(), a = j.apiInfo?.storageApi || {};
  if (!a.bucketId || !a.bucketName) throw new Erreur('b2_bucket');
  if (!['readFiles', 'writeFiles', 'deleteFiles'].every(x => a.capabilities?.includes(x))) throw new Erreur('b2_droits');
  const n = { cle: cfg.cle, jeton: j.authorizationToken, api: a.apiUrl, tele: a.downloadUrl, bucketId: a.bucketId, bucket: a.bucketName, fin: Date.now() + 12 * 3600e3 };
  sessions.set(cfg.id, n); return n;
}
// Un jeton peut expirer plus tôt que prévu : on se reconnecte une fois
async function avecSession(cfg, Erreur, f) {
  let r = await f(await ouvrir(cfg, Erreur)); if (r.status === 401) r = await f(await ouvrir(cfg, Erreur, true));
  return r;
}
export async function envoyer(cfg, nom, octets, type, Erreur) {
  const sha = createHash('sha1').update(octets).digest('hex'); let r;
  // Backblaze demande de reprendre une nouvelle adresse d'envoi après un échec
  for (let i = 0; i < 2; i++) {
    const u = await avecSession(cfg, Erreur, s => appel(`${s.api}/b2api/v3/b2_get_upload_url?bucketId=${s.bucketId}`, { headers: { Authorization: s.jeton } }, Erreur));
    if (!u.ok) throw await echec(u, Erreur);
    const { uploadUrl, authorizationToken } = await u.json();
    r = await appel(uploadUrl, { method: 'POST', body: octets, headers: { Authorization: authorizationToken, 'X-Bz-File-Name': nom, 'Content-Type': type, 'X-Bz-Content-Sha1': sha } }, Erreur);
    if (r.ok) return (await r.json()).fileId;
    if (r.status !== 401 && r.status !== 408 && r.status < 500) break;
  }
  throw await echec(r, Erreur);
}
export const lire = (cfg, nom, Erreur) => avecSession(cfg, Erreur, s => appel(`${s.tele}/file/${s.bucket}/${nom}`, { headers: { Authorization: s.jeton } }, Erreur));
export async function supprimer(cfg, nom, fileId, Erreur) {
  const r = await avecSession(cfg, Erreur, s => appel(s.api + '/b2api/v3/b2_delete_file_version', { method: 'POST', headers: { Authorization: s.jeton, 'Content-Type': 'application/json' }, body: JSON.stringify({ fileName: nom, fileId }) }, Erreur));
  if (r.ok) return;
  const j = await r.clone().json().catch(() => ({})); if (j.code !== 'file_not_present') throw await echec(r, Erreur);
}
