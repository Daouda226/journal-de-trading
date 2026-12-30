// Imite Cloudflare pour les tests : D1 sur SQLite, KV en mémoire, API Gemini et Claude simulées
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
export function environnement(extra = {}) {
  const db = new DatabaseSync(':memory:');
  const prep = (sql, a = []) => {
    const q = () => db.prepare(sql), all = () => (/^\s*(select)|returning/i.test(sql) ? q().all(...a) : (q().run(...a), []));
    return { bind: (...b) => prep(sql, b), all: async () => ({ results: all() }), first: async () => all()[0] ?? null, run: async () => { all() }, _all: all };
  };
  const kv = new Map();
  return {
    CLE_SECRETE: 'cle-secrete-de-test-0123456789', _kv: kv, _db: db,
    BASE: { prepare: s => prep(s), batch: async l => l.map(x => ({ results: x._all() })) },
    PHOTOS: { list: async ({ prefix, limit }) => { const k = [...kv.keys()].filter(x => x.startsWith(prefix)); return { keys: k.slice(0, limit).map(name => ({ name })), list_complete: k.length <= limit } }, put: async (k, v) => { kv.set(k, new Uint8Array(v)) }, delete: async k => { kv.delete(k) }, get: async (k, type) => !kv.has(k) ? null : type === 'stream' ? new Blob([kv.get(k)]).stream() : kv.get(k).slice().buffer },
    ...extra,
  };
}
export const appels = [];
export const ia = { reponse: null };
export const CLE = { gemini: 'AIza-cle-de-test-gemini-0001', claude: 'sk-ant-cle-de-test-claude-0002' };
const reel = globalThis.fetch;
// Backblaze simulé
export const b2 = { fichiers: new Map(), bucket: 'photos-journal', bucketId: 'b1', droits: ['readFiles', 'writeFiles', 'deleteFiles'], panneEnvoi: 0, expire: false, appels: 0 };
export const CLE_B2 = { id: '005a1b2c3d4e5f60000000001', cle: 'K005abcdefghijklmnopqrstuvwxyz0' };
async function faussB2(u, o) {
  const rep = (x, status = 200) => new Response(JSON.stringify(x), { status }), a = o.headers?.Authorization; b2.appels++;
  if (u.endsWith('b2_authorize_account')) { if (a !== 'Basic ' + Buffer.from(CLE_B2.id + ':' + CLE_B2.cle).toString('base64')) return rep({ code: 'unauthorized' }, 401); b2.expire = false; return rep({ authorizationToken: 'jeton', apiInfo: { storageApi: { apiUrl: 'https://api001.backblazeb2.com', downloadUrl: 'https://f001.backblazeb2.com', bucketId: b2.bucketId, bucketName: b2.bucket, capabilities: b2.droits } } }) }
  if (u.startsWith('https://envoi.backblazeb2.com')) {
    if (b2.panneEnvoi-- > 0) return rep({ code: 'service_unavailable' }, 503);
    const c = Buffer.from(o.body), h = o.headers; if (createHash('sha1').update(c).digest('hex') !== h['X-Bz-Content-Sha1']) return rep({ code: 'bad_request' }, 400);
    const f = 'f' + b2.fichiers.size + Math.random(); b2.fichiers.set(h['X-Bz-File-Name'], { f, c }); return rep({ fileId: f });
  }
  if (a !== 'jeton' || b2.expire) return rep({ code: 'expired_auth_token' }, 401);
  if (u.includes('b2_get_upload_url?bucketId=' + b2.bucketId)) return rep({ uploadUrl: 'https://envoi.backblazeb2.com/x', authorizationToken: 'e' });
  if (u.includes('/file/' + b2.bucket + '/')) { const x = b2.fichiers.get(u.split('/file/' + b2.bucket + '/')[1]); return x ? new Response(x.c) : rep({ code: 'not_found' }, 404) }
  if (u.endsWith('b2_delete_file_version')) { const { fileName, fileId } = JSON.parse(o.body); if (b2.fichiers.get(fileName)?.f !== fileId) return rep({ code: 'file_not_present' }, 400); b2.fichiers.delete(fileName); return rep({}) }
  return rep({ code: 'inattendu' }, 400);
}
// Service de notification simulé
export const push = { envois: [] };
// Finance Calendar simulé : une annonce dollar dans 20 minutes, une livre dans 3 heures, une allemande sans heure
export const cal = { cle: 'fc_cle-de-test-000000000001', appels: [], statut: 200 };
function fauxCalendrier(u, o) {
  const rep = (x, status = 200) => new Response(JSON.stringify(x), { status }), q = new URL(u).searchParams, j = new Date().toISOString().slice(0, 10); cal.appels.push(Object.fromEntries(q));
  if (o.headers['X-API-Key'] !== cal.cle) return rep({ code: 'x', error: 'x' }, 401); if (cal.statut !== 200) return rep({ code: 'x', error: 'x' }, cal.statut);
  const e = (name, country, min, x) => ({ id: name, series_code: 'x', name, country, category: 'economic-indicators', impact: 'high', date: j, release_at_utc: new Date(Date.now() + min * 6e4).toISOString().replace('.000Z', '+00:00'), time_precision: 'exact', all_day: false, status: 'confirmed', ...x });
  const l = [e('Nonfarm <Payrolls>', 'US', 20), e('BoE Rate', 'GB', 180), e('Petite', 'US', 10, { impact: 'low' }), e('Annulée', 'EU', 5, { status: 'cancelled' }), e('CPI', 'DE', 0, { all_day: true, release_at_utc: null })].filter(x => q.get('country').split(',').includes(x.country));
  return rep({ from: q.get('from'), to: q.get('to'), count: l.length, total: l.length, truncated: false, events: l, generated_at: null, attribution: {}, free_developer: {} });
}
globalThis.fetch = async (u, o = {}) => {
  u = String(u); const g = u.startsWith('https://generativelanguage.googleapis.com/'), a = u.startsWith('https://api.anthropic.com/');
  if (/^https:\/\/fcm\.googleapis\.com\//.test(u)) { push.envois.push({ u, ...o }); return new Response('', { status: u.endsWith('/parti') ? 410 : 201 }) }
  if (u.startsWith('https://www.financecalendar.com/')) return fauxCalendrier(u, o);
  if (u.includes('backblazeb2.com')) return faussB2(u, o);
  if (!g && !a) return reel(u, o);
  const rep = (x, status = 200) => new Response(JSON.stringify(x), { status }), h = o.headers;
  if ((g ? h['x-goog-api-key'] : h['x-api-key']) !== CLE[g ? 'gemini' : 'claude']) return g ? rep({ error: { message: 'API key not valid. Please pass a valid API key.' } }, 400) : rep({ error: { message: 'invalid x-api-key' } }, 401);
  if (!o.method) return g ? rep({ models: [['gemini-3.8-flash', 'Gemini 3.8 Flash'], ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite'], ['gemini-3.1-flash-image', 'Image'], ['gemma-4', 'Gemma']].map(([n, d]) => ({ name: 'models/' + n, displayName: d, supportedGenerationMethods: ['generateContent'] })) }) : rep({ data: [{ id: 'claude-sonnet-5-6', display_name: 'Claude Sonnet 5.6' }] });
  const b = JSON.parse(o.body), p = g ? b.contents[0].parts : b.messages[0].content, t = p.at(-1).text, n = p.length - 1;
  appels.push({ n, t, u, b, images: p.slice(0, -1).map(x => g ? x.inline_data.data : x.source.data) });
  if (ia.panne?.[0].test(u)) return rep({ error: { message: 'high demand' } }, ia.panne[1]);
  if (ia.reponse) return rep(ia.reponse.corps, ia.reponse.status);
  const x = JSON.stringify(t.startsWith('La première') ? { comparaisons: [1, 2, 3, 4].map(n => ({ n, tendance: 4, volatilite: 4, declencheur: 4 - n % 2, position: 3, oscillateur: n === 4 ? -1 : 3, commun: 'Rejet <b>net</b>.', difference: 'Volatilité.' })) }
    : t.startsWith("L'image") ? { lisible: true, description: 'Tendance haussière, repli', semblables: [0, 1, 2, 3, 4, 5, 6, 99].map(i => ({ i, score: 78 - i * 4, raison: 'Même structure.' })) }
    : { descriptions: Array(n).fill('Tendance haussière') });
  return rep(g ? { candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'réflexion' }, { text: x }] } }] } : { content: [{ type: 'text', text: x }] });
};
