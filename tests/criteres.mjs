// Critères 6 à 10 : note de ressemblance, puis optimisation sur des trades au hasard (rien à trouver) et sur des trades où l'espace libre compte vraiment
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const window = {}; new Function('window', readFileSync(new URL('../public/criteres.js', import.meta.url), 'utf8'))(window); const C = window.Criteres;
let s = 11; const h = () => (s = (s * 48271) % 2147483647) / 2147483647;
const faire = (n, p) => Array.from({ length: n }, (_, i) => { const d = Date.UTC(2017, 0, 2) + i * 3650 / n * 864e5, mes = [.25 + h() * 3, 1 + h() * 2, 7 + h() * 7, 1.5 + h() * 3, h() < .2 ? 9.99 : h() * 3]; return { groupe: 'g' + i % 8, date: new Date(d).toISOString().slice(0, 16), fin: new Date(d + 36e5).toISOString().slice(0, 16), gagne: h() < p(mes), mes } });
assert.equal(C.DEPART.reduce((a, b) => a + b), C.PART);
{ const l = faire(400, () => .5), e = C.echelle(l.map(t => t.mes)), a = [1, 1.5, 9, 2, .5]; assert.equal(Math.round(C.noter(e, a, a)), 100); assert(C.noter(e, a, [3.2, 2.9, 13.8, 4.4, 9.99]) < 10); assert(C.noter(e, a, [1.1, 1.5, 9.5, 2.1, .6]) > 85);
  assert.equal(C.noter(e, a, null), null); assert.equal(C.noter(e, a, [1, null, null, null, null]), null); assert.equal(C.noter(e, [null, 1.5, 9, 2, .5], a) > 99, true); assert.equal(C.noter(e, [1, 1.5, 9, 2, 5], [1, 1.5, 9, 2, 9.99]), 100) }
assert.equal((await C.optimiser(faire(150, () => .5))).etat, 'peu');
let faux = 0, faux1 = 0, vrai = 0, vrai1 = 0; const N = 40;
for (let k = 0; k < N; k++) { const r = await C.optimiser(faire(800, () => .5)); faux += r.etat === 'mieux'; faux1 += r.criteres.filter(c => c.confirme).length; assert.equal(r.poids.reduce((a, b) => a + b), 60) }
for (let k = 0; k < 15; k++) { const r = await C.optimiser(faire(1200, m => m[4] < 1 ? .25 : .65)); vrai += r.etat === 'mieux' && r.poids[4] === Math.max(...r.poids); vrai1 += r.criteres[4].confirme }
assert(faux <= N * .125, 'trop de fausses découvertes : ' + faux); assert(faux1 <= N * 5 * .04, faux1); assert(vrai >= 12, vrai); assert(vrai1 >= 14, vrai1);
const t = Date.now(); await C.optimiser(faire(3000, () => .5)); console.log(`Critères : tests réussis (fausses découvertes ${faux}/${N}, critères confirmés à tort ${faux1}/${N * 5}, vrai effet trouvé ${vrai}/15 ; 3 000 trades en ${((Date.now() - t) / 1000).toFixed(1)} s)`);
