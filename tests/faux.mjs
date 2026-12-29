// Imite Cloudflare pour les tests : D1 sur SQLite, KV en mémoire, API Claude simulée
import { DatabaseSync } from 'node:sqlite';
export function environnement(extra = {}) {
  const db = new DatabaseSync(':memory:');
  const prep = (sql, a = []) => {
    const q = () => db.prepare(sql), all = () => (/^\s*(select)|returning/i.test(sql) ? q().all(...a) : (q().run(...a), []));
    return { bind: (...b) => prep(sql, b), all: async () => ({ results: all() }), first: async () => all()[0] ?? null, run: async () => { all() }, _all: all };
  };
  const kv = new Map();
  return {
    MOT_DE_PASSE: 'mot-de-passe-de-test', ANTHROPIC_API_KEY: 'test', _kv: kv, _db: db,
    BASE: { prepare: s => prep(s), batch: async l => l.map(x => ({ results: x._all() })) },
    PHOTOS: { put: async (k, v) => { kv.set(k, new Uint8Array(v)) }, delete: async k => { kv.delete(k) }, get: async (k, type) => !kv.has(k) ? null : type === 'stream' ? new Blob([kv.get(k)]).stream() : kv.get(k).slice().buffer },
    ...extra,
  };
}
export const appels = [];
export const claude = { reponse: null };
const reel = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  if (!String(u).startsWith('https://api.anthropic.com/')) return reel(u, o);
  const c = JSON.parse(o.body).messages[0].content, n = c.length - 1, t = c[n].text; appels.push({ n, t, c });
  if (claude.reponse) return new Response(JSON.stringify(claude.reponse.corps), { status: claude.reponse.status });
  const x = t.startsWith('La première') ? { comparaisons: [1, 2, 3, 4].map(n => ({ n, score: 90 - n * 5, commun: 'Rejet <b>net</b>.', difference: 'Volatilité.' })) }
    : t.startsWith("L'image") ? { lisible: true, description: 'Tendance haussière, repli', semblables: [0, 1, 2, 3, 4, 5, 6, 99].map(i => ({ i, score: 78 - i * 4, raison: 'Même structure.' })) }
    : { descriptions: Array(n).fill('Tendance haussière') };
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(x) }] }));
};
