// node tests/fonction.mjs : teste la fonction serveur avec une fausse API Claude
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stripTypeScriptTypes } from 'node:module'
import assert from 'node:assert'
const src = readFileSync(new URL('../supabase/functions/analyse/index.ts', import.meta.url), 'utf8').replace(/^import .*$/m, 'const withSupabase = (_o, f) => (r) => f(r, globalThis.CTX)')
const f = join(mkdtempSync(join(tmpdir(), 'fn-')), 'f.mjs'); writeFileSync(f, stripTypeScriptTypes(src))
const env = { ANTHROPIC_API_KEY: 'test' }; globalThis.Deno = { env: { get: (k) => env[k] } }
let permis = true, envoi, rep = { status: 200, j: {} }
globalThis.CTX = { userClaims: { id: 'u' }, supabaseAdmin: { rpc: async () => ({ data: permis, error: null }) } }
globalThis.fetch = async (_u, o) => { envoi = JSON.parse(o.body); return new Response(JSON.stringify(rep.j), { status: rep.status }) }
console.error = () => {}
const { default: { fetch: fn } } = await import(f)
const go = async (b) => { const r = await fn(new Request('http://x', { method: 'POST', body: JSON.stringify(b) })); return [r.status, await r.json()] }
const img = '/9j/abc'
rep.j = { content: [{ type: 'thinking' }, { type: 'text', text: '{"lisible":true,"description":"d","semblables":[]}' }] }
assert.deepEqual(await go({ mode: 'chercher', images: [img], candidats: ['a\nb'] }), [200, { lisible: true, description: 'd', semblables: [] }])
assert.match(envoi.messages[0].content[1].text, /\[0\] a b/); assert.equal(envoi.messages[0].content[0].source.data, img)
assert.equal((await go({ mode: 'chercher', images: ['<svg>'] }))[1].erreur, 'image')
assert.equal((await go({ mode: 'autre', images: [img] }))[1].erreur, 'requete')
assert.equal((await go({ mode: 'verifier', images: [img] }))[1].erreur, 'requete')
rep = { status: 400, j: { error: { message: 'Your credit balance is too low' } } }; assert.equal((await go({ mode: 'decrire', images: [img] }))[1].erreur, 'credits')
rep = { status: 401, j: {} }; assert.equal((await go({ mode: 'decrire', images: [img] }))[1].erreur, 'cle')
rep = { status: 200, j: { stop_reason: 'refusal', content: [] } }; assert.equal((await go({ mode: 'decrire', images: [img] }))[1].erreur, 'refus')
permis = false; assert.deepEqual(await go({ mode: 'decrire', images: [img] }), [429, { erreur: 'limite' }])
console.log('Fonction : tests réussis')
