// Critères de ressemblance. Cinq viennent de l'IA (photos), cinq de MT5 (chiffres). Aucun accès à la page : testé par tests/criteres.mjs
// mes = [force de la tendance H4, taille de la cassure, heure GMT, distance du stop en ATR, espace libre], null si inconnu
window.Criteres = (() => {
  const NOMS = ['Force de la tendance H4', 'Taille de la cassure', 'Heure d’entrée', 'Distance du stop', 'Espace libre'];
  const DEPART = [15, 12, 10, 8, 15], PART = 60, MIN_REF = 20, SEUIL = 60;
  const ok = v => typeof v === 'number' && Number.isFinite(v), moy = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const propre = m => Array.isArray(m) && m.length === 5 ? m.map((v, k) => !ok(v) ? null : k === 4 ? Math.min(v, 3) : v) : null; // au-delà de 3 fois l'objectif, le chemin est libre
  // Deux valeurs se ressemblent si elles ont un rang voisin parmi vos trades. L'heure se compare directement.
  function echelle(liste) {
    const col = NOMS.map((_, k) => liste.map(m => propre(m)?.[k]).filter(ok).sort((a, b) => a - b));
    const borne = (a, v, haut) => { let i = 0, j = a.length; while (i < j) { const m = (i + j) >> 1; if (haut ? a[m] <= v : a[m] < v) i = m + 1; else j = m } return i };
    return { n: col[0].length, rang: (k, v) => !ok(v) ? null : k === 2 ? v / 8 : (borne(col[k], v, false) + borne(col[k], v, true)) / 2 / Math.max(1, col[k].length) };
  }
  const rangs = (e, m) => { const p = propre(m); return p && p.map((v, k) => e.rang(k, v)) };
  const proche = (a, b) => a === null || b === null ? null : Math.max(0, 1 - 2 * Math.abs(a - b));
  // Note de 0 à 100 ; null s'il manque trop de mesures
  function noter(e, a, b, poids = DEPART) {
    const x = rangs(e, a), y = rangs(e, b); if (!x || !y) return null;
    let s = 0, p = 0; for (let k = 0; k < 5; k++) { const v = proche(x[k], y[k]); if (v !== null) { s += v * poids[k]; p += poids[k] } }
    return p >= PART / 2 ? s / p * 100 : null;
  }
  const estimer = (g, n, base) => (g + base * 10) / (n + 10); // peu de trades : on reste près du taux habituel
  // z d'une différence moyenne, puis de deux taux
  const zMoy = a => { const m = moy(a), v = a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1); return v > 0 ? m / Math.sqrt(v / a.length) : 0 };
  const zTaux = (g1, n1, g2, n2) => { const p = (g1 + g2) / (n1 + n2), v = p * (1 - p) * (1 / n1 + 1 / n2); return v > 0 ? (g1 / n1 - g2 / n2) / Math.sqrt(v) : 0 };
  const arrondir = w => { const t = w.reduce((a, b) => a + b, 0), x = w.map(v => v / t * PART), r = x.map(Math.floor); x.map((v, k) => [v - r[k], k]).sort((a, b) => b[0] - a[0]).slice(0, PART - r.reduce((a, b) => a + b, 0)).forEach(([, k]) => r[k]++); return r };
  // Cherche les points sur les 70 % les plus anciens de la période, puis les contrôle sur le reste. trades : { groupe, date, fin, gagne, mes }
  async function optimiser(trades, pause = async () => {}) {
    const l = trades.filter(t => propre(t.mes)?.every(ok)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0), n = l.length;
    if (n < 200) return { etat: 'peu', n };
    const t0 = Date.parse(l[0].date), t1 = Date.parse(l[n - 1].date), coupe = t0 + (t1 - t0) * .7, e = echelle(l.map(t => t.mes)), R = l.map(t => rangs(e, t.mes)), av = l.map(t => Date.parse(t.date) < coupe);
    // Pour chaque trade : les 150 derniers du même groupe déjà terminés à ce moment-là, comme dans une vraie comparaison
    const cas = [], groupes = new Map();
    for (let i = 0; i < n; i++) {
      const g = groupes.get(l[i].groupe) || []; groupes.set(l[i].groupe, g); const c = g.filter(j => l[j].fin <= l[i].date).slice(-150);
      if (c.length >= 20) { const s = new Float32Array(c.length * 5), y = new Uint8Array(c.length); c.forEach((j, q) => { y[q] = l[j].gagne ? 1 : 0; for (let k = 0; k < 5; k++) s[q * 5 + k] = proche(R[i][k], R[j][k]) }); cas.push({ s, y, v: l[i].gagne ? 1 : 0, av: av[i], base: estimer(y.reduce((a, b) => a + b, 0), c.length, .5) }) }
      g.push(i);
    }
    const appr = cas.filter(c => c.av), ctrl = cas.filter(c => !c.av); if (appr.length < 80 || ctrl.length < 50) return { etat: 'peu', n };
    const erreurs = (w, liste) => { const t = w.reduce((a, b) => a + b, 0), min = SEUIL / 100 * t - 1e-6; return liste.map(c => { let g = 0, m = 0; for (let q = 0, z = 0; q < c.y.length; q++, z += 5) if (c.s[z] * w[0] + c.s[z + 1] * w[1] + c.s[z + 2] * w[2] + c.s[z + 3] * w[3] + c.s[z + 4] * w[4] >= min) { m++; g += c.y[q] } return (estimer(g, m, c.base) - c.v) ** 2 }) };
    let mieux = null, k = 0; const vus = new Set();
    for (let c = 1; c < 1024; c++) {
      const w = [0, 1, 2, 3, 4].map(k => c >> 2 * k & 3), cle = arrondir(w).join(); if (vus.has(cle)) continue; vus.add(cle);
      const m = moy(erreurs(w, appr)); if (!mieux || m < mieux.m) mieux = { w, m }; if (!(++k % 20)) await pause(k / 800);
    }
    const poids = arrondir(mieux.w), sans = ctrl.map(c => (c.base - c.v) ** 2), neuf = erreurs(poids, ctrl), dep = erreurs(DEPART, ctrl);
    const gain = zMoy(sans.map((x, i) => x - neuf[i])), gainDepart = zMoy(sans.map((x, i) => x - dep[i]));
    return { etat: gain > 1.645 && moy(neuf) < moy(dep) ? 'mieux' : 'rien', n, avant: av.filter(Boolean).length, coupe: new Date(coupe).toISOString().slice(0, 10), poids, departUtile: gainDepart > 1.645, criteres: NOMS.map((nom, k) => tiers(l, k, av)) };
  }
  // Un critère seul : taux de réussite quand il est bas, moyen ou haut ; confirmé si l'écart du début se retrouve à la fin
  function tiers(l, k, av) {
    const v = l.map(t => propre(t.mes)[k]), o = [...v].sort((a, b) => a - b), b1 = o[Math.floor(o.length / 3)], b2 = o[Math.floor(o.length * 2 / 3)], zone = x => x < b1 ? 0 : x < b2 ? 1 : 2, T = [0, 1].map(() => [0, 1, 2].map(() => [0, 0]));
    l.forEach((t, i) => { const c = T[av[i] ? 0 : 1][zone(v[i])]; c[1]++; if (t.gagne) c[0]++ });
    let z = 0, p = null; for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) if (T[0][a][1] > 14 && T[0][b][1] > 14) { const x = zTaux(...T[0][a], ...T[0][b]); if (Math.abs(x) > Math.abs(z)) z = x, p = [a, b] }
    const ctl = p && T[1][p[0]][1] > 9 && T[1][p[1]][1] > 9 ? zTaux(...T[1][p[0]], ...T[1][p[1]]) * Math.sign(z) : 0;
    return { nom: NOMS[k], bornes: [b1, b2], zones: [0, 1, 2].map(q => [T[0][q][0] + T[1][q][0], T[0][q][1] + T[1][q][1]]), confirme: Math.abs(z) > 2.24 && ctl > 1.28 };
  }
  // Laboratoire : règles fixées d'avance. L'examen porte sur 2016-2022, puis les années suivantes doivent gagner aussi.
  // Cases [trades, réussis, somme, somme des carrés] : année depuis 2016 x achats, ventes
  function jugerNuit(l, frais) {
    const bilan = a => { const [n, g, s, q] = a.reduce((x, y) => x.map((z, i) => z + y[i]), [0, 0, 0, 0]), m = n ? s / n - frais : 0, v = n > 1 ? Math.max(0, (q - s * s / n) / (n - 1)) : 0; return { n, g, net: s - n * frais, m, z: v > 0 ? m / Math.sqrt(v / n) : 0 } };
    const de = f => bilan(l.filter((_, k) => f(2016 + (k >> 1), k % 2))), a = de(y => y < 2023), b = de(y => y > 2022);
    return { examen: a, recent: b, total: de(() => true), achats: de((y, v) => !v), ventes: de((y, v) => v), annees: l.map((_, k) => 2016 + (k >> 1)).filter((y, k) => !(k % 2)).map(y => [y, de(x => x === y)]).filter(x => x[1].n), verdict: a.n < 100 || b.n < 50 ? 'peu' : a.z > 1.645 && b.m > 0 ? 'passe' : a.m > 0 && b.m > 0 ? 'suivre' : 'perd' };
  }
  // Taille d'une position. inverse : la devise du compte est la première de la paire (USD/CHF), un mouvement vaut alors plus quand le prix baisse
  function taille({ achat, prix, stop, objectif, somme, lot, inverse }) {
    const d = achat ? prix - stop : stop - prix, un = p => lot.v * (inverse ? lot.p / p : 1); if (!(d > 0)) return { erreur: 'stop' };
    const g = objectif ? (achat ? objectif - prix : prix - objectif) : null; if (g !== null && !(g > 0)) return { erreur: 'objectif' };
    const perte = d * un(stop), n = Math.floor(Math.min(somme / perte, lot.max) / lot.pas + 1e-9), lots = +(n * lot.pas).toFixed(6), petit = lots < lot.min, l = petit ? lot.min : lots;
    return { lots: l, petit, limite: somme / perte > lot.max, perte: l * perte, gain: g === null ? null : l * g * un(objectif), ratio: g === null ? null : g * un(objectif) / perte, distance: d };
  }
  // Sans MT5 : lot standard, 100 000 unités ou 100 onces d'or. Compte en dollars seulement
  function lotStandard(n) {
    const t = { min: .01, pas: .01, max: 1000 }; if (n === 'XAU/USD') return { v: 100, p: 1, ...t };
    return /^(EUR|GBP|AUD|NZD)\/USD$/.test(n) ? { v: 1e5, p: 1, ...t } : /^USD\/[A-Z]{3}$/.test(n) ? { v: 1e5, p: 1, ...t } : null;
  }
  // Doublons possibles : un trade noté par MT5 et un trade saisi à la main, même devise, même sens, même jour ou moins de 2 heures d'écart.
  // Deux résultats contraires sont deux trades. Chaque trade ne sert qu'une fois, le plus proche dans le temps d'abord
  function doublons(trades) {
    const h = t => Date.parse(t.date + 'Z'), signe = t => t.resu === 'gagne' ? 1 : t.resu === 'perdu' ? -1 : 0, M = trades.filter(t => t.mt5 && !t.rejeu), paires = [], pris = new Set();
    for (const b of trades) if (!b.mt5 && !b.rejeu) for (const a of M) {
      const e = Math.abs(h(a) - h(b)); if (a.actif !== b.actif || a.sens !== b.sens || !(e <= 72e5 || a.date.slice(0, 10) === b.date.slice(0, 10)) || signe(a) * signe(b) < 0 || a.mt5.distincts?.includes(b.id)) continue;
      paires.push([e, a, b]);
    }
    return paires.sort((x, y) => x[0] - y[0]).filter(([, a, b]) => !pris.has(a.id) && !pris.has(b.id) && pris.add(a.id) && pris.add(b.id)).map(([, a, b]) => [a, b]);
  }
  return { doublons, taille, lotStandard, jugerNuit, NOMS, DEPART, PART, MIN_REF, echelle, noter, optimiser, propre, ok };
})();
