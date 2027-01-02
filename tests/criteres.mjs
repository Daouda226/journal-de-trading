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
// Laboratoire : règles uniques. Sans avantage elles passent rarement, un vrai avantage passe, un avantage récent seul ne passe pas
{ const cas = (n, p) => { let g = 0; for (let i = 0; i < n; i++) g += h() < p; return [n, g, g * 1.5 - (n - g), g * 2.25 + (n - g)] }, tout = f => Array.from({ length: 32 }, (_, k) => k < 22 ? cas(60, f(2016 + (k >> 1))) : [0, 0, 0, 0]); let passes = 0;
  for (let k = 0; k < 2000; k++) passes += C.jugerNuit(tout(() => .42), .05).verdict === 'passe'; assert(passes < 100, 'laboratoire trop indulgent : ' + passes);
  const bon = C.jugerNuit(tout(() => .5), .05); assert.equal(bon.verdict, 'passe'); assert.equal(bon.annees.length, 11); assert.equal(bon.examen.n, 840); assert.equal(bon.recent.n, 480); assert.equal(bon.achats.n + bon.ventes.n, bon.total.n);
  assert.equal(C.jugerNuit(tout(y => y > 2022 ? .55 : .36), .05).verdict, 'perd'); assert.equal(C.jugerNuit(tout(y => y > 2022 ? .3 : .55), .05).verdict, 'perd'); assert.equal(C.jugerNuit(tout(() => .5).map((x, k) => k < 14 ? [0, 0, 0, 0] : x), .05).verdict, 'peu'); console.log('Laboratoire : ' + passes + ' faux succès sur 2 000') }
// Taille : exemples calculés à la main, arrondi vers le bas, USD/CHF converti au prix du stop
{ const eu = C.lotStandard('EUR/USD'), or = C.lotStandard('XAU/USD'), T = x => C.taille({ achat: true, prix: 1.1, stop: 1.098, somme: 50, lot: eu, ...x }), pres = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' ' + b);
  let x = T({ objectif: 1.104 }); assert.equal(x.lots, .25); pres(x.perte, 50); pres(x.gain, 100); pres(x.ratio, 2); x = T({ somme: 200 }); assert.equal(x.lots, 1); x = T({ somme: 59 }); assert.equal(x.lots, .29); assert(x.perte <= 59);
  x = C.taille({ achat: false, prix: 2600, stop: 2605, somme: 50, lot: or }); assert.equal(x.lots, .1); x = T({ somme: 1 }); assert.equal(x.petit, true); pres(x.perte, 2); assert.equal(T({ stop: 1.1 }).erreur, 'stop'); assert.equal(T({ stop: 1.2 }).erreur, 'stop'); assert.equal(T({ objectif: 1.09 }).erreur, 'objectif'); assert.equal(T({ achat: false, stop: 1.102, objectif: 1.12 }).erreur, 'objectif');
  x = C.taille({ achat: true, prix: .8, stop: .79, somme: 2000, lot: { v: 1e5 / .792, p: .792, min: .01, pas: .01, max: 50 }, inverse: true }); pres(x.perte, x.lots * 1000 / .79); assert.equal(x.lots, 1.58); x = T({ somme: 1e9, lot: { ...eu, max: 50 } }); assert.deepEqual([x.lots, x.limite], [50, true]); assert.equal(C.lotStandard('EUR/GBP'), null);
  for (let k = 0; k < 3000; k++) { const s = 20 + h() * 500, d = .0005 + h() * .01, y = T({ somme: s, stop: 1.1 - d }); if (!y.petit) assert(y.perte <= s + 1e-6 && y.perte + .01 * d * 1e5 > s - 1e-6) } }
const t = Date.now(); await C.optimiser(faire(3000, () => .5)); console.log(`Critères : tests réussis (fausses découvertes ${faux}/${N}, critères confirmés à tort ${faux1}/${N * 5}, vrai effet trouvé ${vrai}/15 ; 3 000 trades en ${((Date.now() - t) / 1000).toFixed(1)} s)`);
