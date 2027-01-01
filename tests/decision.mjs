// Décision : seuil tiré des gains et pertes, marge d'erreur, trois réponses, et taux d'erreur mesuré sur des trades au hasard
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), bout = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert(i >= 0 && j > i, a); return src.slice(i, j) };
const faire = new Function(`let avis,trades=[],rejoues=[],rules={sim:60,n:5,win:55},res={hidden:true};const $=i=>i==='res'?res:{value:i==='vActif'?'EUR/USD':i==='vUt'?'M30':'achat'},esc=x=>x,money=x=>x+' $',pic=()=>'',day=x=>x,RES={},closed=()=>trades;
${bout('const stats=', '\n')}\n${bout('function fourchette(', "\nfunction verdict(")}\n${bout('function verdict(', '\n}\n')}\n}
return(sem,groupe,tous,r={})=>{rules={sim:60,n:5,win:55,...r};trades=tous;verdict(sem.map(t=>({t,s:80})),groupe);return[avis.titre,res.innerHTML]}`)();
const mk = (n, resu, pnl) => Array.from({ length: n }, () => ({ resu, pnl })), t = (g, p, G = 20, P = -10) => [...mk(g, 'gagne', G), ...mk(p, 'perdu', P)], reste = t(6, 6);
const voir = (sem, tous = [...sem, ...reste], r) => faire(sem, tous, tous, r);
for (const [sem, titre, seuil] of [[t(12, 8), 'Conforme', 33], [t(3, 2), 'Pas concluant', 33], [t(1, 24), 'À éviter', 33], [t(5, 0), 'Conforme', 33], [t(2, 1), 'Pas assez', 0]]) { const [a, h] = voir(sem); assert(a.startsWith(titre), a + h); if (seuil) assert(h.includes(`<dd>${seuil} %</dd>`), h) }
assert.match(voir(t(12, 8, 10, -20), t(12, 8, 10, -20))[1], /<dd>67 %<\/dd>/); assert(voir(t(12, 8, 10, -20), t(12, 8, 10, -20))[0].startsWith('Pas concluant'));
assert.match(voir(t(12, 8), undefined, { auto: false })[1], /<dd>55 %<\/dd>[^]*votre réglage/); assert.match(voir(t(3, 2, null, null), t(3, 2, null, null))[1], /votre réglage/);
{ const g = t(3, 2), [, h] = faire(g, g, [...g, ...reste]); assert.match(h, /tous trades confondus/) }
assert.equal(voir(t(19, 1, 1, -1000), t(19, 1, 1, -1000), { auto: false })[0], 'Pas concluant');
// Rejeu : 5 % de frais par trade, puis les montants ne comptent plus quand le risque est connu
const rj = (n, r, pnl) => Array.from({ length: n }, () => ({ resu: r > 0 ? 'gagne' : 'perdu', pnl, rejeu: { r } })), vrai1 = (n, r) => Array.from({ length: n }, () => ({ resu: r > 0 ? 'gagne' : 'perdu', pnl: r * 20, mt5: { risque: 20 } }));
{ const l = [...rj(40, 1, 200), ...rj(20, -1, -200)], [a, h] = voir(l, l); assert(a.startsWith('Conforme')); assert.match(h, /<dd>53 %<\/dd>/); assert.match(h, /\+17 fois le risque/); assert.match(h, /5 % de frais/); assert.match(voir(l, l, { frais: 0 })[1], /<dd>50 %<\/dd>/); }
{ const l = [...rj(30, 1, 200), ...vrai1(30, -1)], [, h] = voir(l, l); assert.match(h, /<dd>51 %<\/dd>/); assert(!/<dd>9 %/.test(h)) } // en argent : 20 / 220 = 9 %, faux
{ const l = [...rj(30, 1, 200), ...t(0, 30, 20, -20).map(x => ({ ...x, risque: 20 }))]; assert.match(voir(l, l)[1], /<dd>51 %<\/dd>/) } // saisis à la main avec leur somme risquée
{ const l = [...rj(6, 1, 200), ...t(6, 6, 20, -20).map(x => ({ ...x }))]; assert.match(voir(l, l)[1], /votre|moyens/) }
// Une stratégie sans avantage (33 % de réussite à 1/2) ne doit presque jamais être déclarée conforme
let x = 7; const hasard = () => (x = (x * 48271) % 2147483647) / 2147483647, taux = (n, p) => { let c = 0; for (let k = 0; k < 4000; k++) { const g = Array.from({ length: n }, () => hasard() < p).filter(Boolean).length; if (voir(t(g, n - g), t(50, 50))[0].startsWith('Conforme')) c++ } return c / 40 };
const faux = [5, 10, 20, 40].map(n => taux(n, 1 / 3)), vrai = [20, 40, 80].map(n => taux(n, .48)); assert(faux.every(v => v < 10), faux); assert(vrai[2] > 70, vrai);
console.log(`Décision : tests réussis (sans avantage : ${faux.map(v => v.toFixed(0) + ' %').join(', ')} ; bonne stratégie : ${vrai.map(v => v.toFixed(0) + ' %').join(', ')})`);
