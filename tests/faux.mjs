// Imite Cloudflare pour les tests : D1 sur SQLite, KV en mémoire, API Gemini et Claude simulées
import { DatabaseSync } from 'node:sqlite';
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
globalThis.fetch = async (u, o = {}) => {
  u = String(u); const g = u.startsWith('https://generativelanguage.googleapis.com/'), a = u.startsWith('https://api.anthropic.com/');
  if (!g && !a) return reel(u, o);
  const rep = (x, status = 200) => new Response(JSON.stringify(x), { status }), h = o.headers;
  if ((g ? h['x-goog-api-key'] : h['x-api-key']) !== CLE[g ? 'gemini' : 'claude']) return g ? rep({ error: { message: 'API key not valid. Please pass a valid API key.' } }, 400) : rep({ error: { message: 'invalid x-api-key' } }, 401);
  if (!o.method) return g ? rep({ models: [['gemini-3.8-flash', 'Gemini 3.8 Flash'], ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite'], ['gemini-3.1-flash-image', 'Image'], ['gemma-4', 'Gemma']].map(([n, d]) => ({ name: 'models/' + n, displayName: d, supportedGenerationMethods: ['generateContent'] })) }) : rep({ data: [{ id: 'claude-sonnet-5-6', display_name: 'Claude Sonnet 5.6' }] });
  const b = JSON.parse(o.body), p = g ? b.contents[0].parts : b.messages[0].content, t = p.at(-1).text, n = p.length - 1;
  appels.push({ n, t, u, b, images: p.slice(0, -1).map(x => g ? x.inline_data.data : x.source.data) });
  if (ia.reponse) return rep(ia.reponse.corps, ia.reponse.status);
  const x = JSON.stringify(t.startsWith('La première') ? { comparaisons: [1, 2, 3, 4].map(n => ({ n, score: 90 - n * 5, commun: 'Rejet <b>net</b>.', difference: 'Volatilité.' })) }
    : t.startsWith("L'image") ? { lisible: true, description: 'Tendance haussière, repli', semblables: [0, 1, 2, 3, 4, 5, 6, 99].map(i => ({ i, score: 78 - i * 4, raison: 'Même structure.' })) }
    : { descriptions: Array(n).fill('Tendance haussière') });
  return rep(g ? { candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'réflexion' }, { text: x }] } }] } : { content: [{ type: 'text', text: x }] });
};
