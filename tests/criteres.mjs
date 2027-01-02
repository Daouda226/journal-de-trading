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
// Laboratoire : 36 cases ; sans avantage une idée passe rarement, avec un vrai avantage elle passe, et le contrôle peut annuler un beau début
{ const cas = (n, p, fois) => { let g = 0; for (let i = 0; i < n; i++) g += h() < p; return [n, g, g * fois - (n - g), g * fois * fois + (n - g)] }, tout = f => Array.from({ length: 36 }, (_, k) => f(k / 6 | 0, (k % 6) >> 1, k % 2)); let passes = 0;
  for (let k = 0; k < 400; k++) passes += C.jugerLabo(tout((i, o, p) => cas(p ? 400 : 700, 1 / (2 + o / 2), 1 + o / 2)), .05).filter(x => x.verdict === 'passe').length; assert(passes <= 24, 'laboratoire trop indulgent : ' + passes + ' sur 2400');
  const bon = C.jugerLabo(tout((i, o, p) => cas(p ? 400 : 700, i === 2 ? .62 : .47, 1)), .05); assert.equal(bon[2].verdict, 'passe'); assert(bon.every((x, i) => i === 2 || x.verdict === 'perd')); const faux = C.jugerLabo(tout((i, o, p) => cas(p ? 400 : 700, p ? .45 : .62, 1)), .05); assert(faux.every(x => x.verdict === 'perd')); assert.equal(C.jugerLabo(tout(() => [0, 0, 0, 0]), .05)[0].verdict, 'peu'); console.log('Laboratoire : ' + passes + ' idées sans avantage acceptées sur 2 400') }
// Suivi de tendance : gains rares et gros. Sans avantage il passe rarement ; un réglage isolé ne suffit pas ; un vrai avantage passe
{ const cas = (n, p) => { let c = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { const r = h() < p ? 2 : -1; c = [c[0] + 1, c[1] + (r > 0), c[2] + r, c[3] + r * r] } return c }, tout = f => Array.from({ length: 96 }, (_, k) => cas(60, f((k >> 1) % 12, k % 2))); let passes = 0;
  for (let k = 0; k < 400; k++) passes += C.jugerTendance(tout(() => 1 / 3), .05).verdict === 'passe'; assert(passes <= 12, 'tendance trop indulgente : ' + passes);
  const bon = C.jugerTendance(tout(() => .5), .05); assert.equal(bon.verdict, 'passe'); assert.equal(bon.symboles.length, 4); assert(bon.gagnent >= 11); const seul = C.jugerTendance(tout(v => v === 5 ? .55 : .25), .05); assert.deepEqual([seul.entree, seul.sortie, seul.stop, seul.filtre, seul.verdict], [55, 20, 2, true, 'suivre']);
  assert.equal(C.jugerTendance(tout((v, p) => p ? .25 : .5), .05).verdict, 'perd'); console.log('Suivi de tendance : ' + passes + ' faux succès sur 400') }
const t = Date.now(); await C.optimiser(faire(3000, () => .5)); console.log(`Critères : tests réussis (fausses découvertes ${faux}/${N}, critères confirmés à tort ${faux1}/${N * 5}, vrai effet trouvé ${vrai}/15 ; 3 000 trades en ${((Date.now() - t) / 1000).toFixed(1)} s)`);
