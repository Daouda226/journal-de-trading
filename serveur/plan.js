// Plan de trading inséré une seule fois dans le compte administrateur. Il se modifie ensuite dans Réglages > Discipline.
const CONDITIONS = [
  'H4 : RSI, clôture et bande du milieu vont dans le même sens',
  'M30 : le signal va dans le sens de la tendance H4',
  'M30 : bandes resserrées pendant les 5 bougies avant la cassure',
  'M30 : première clôture hors de la bande',
  'M30 : bougie de cassure assez grande, avec un corps d’au moins la moitié',
  'M30 : RSI entre 50 et 70 pour un achat, 30 et 50 pour une vente',
  'Entre 7h et 14h GMT, sans annonce 3 étoiles 30 minutes avant ou après',
  'Stop au-delà de la compression, objectif à 1 fois le risque au moins',
  'Je risque 2 % de mon capital au maximum',
  'Limites respectées : trades ouverts, 2 pertes par jour, 3 par semaine',
];
// Première version du plan, et la condition qui remplace chacune de ses lignes
const ANCIENNES = [
  'H4 : la tendance est claire (RSI 34 + Bollinger), pas de range',
  'M30 : le signal va dans le sens de la tendance H4',
  'M30 : bandes resserrées pendant au moins 5 bougies avant la cassure',
  'M30 : la bougie a clôturé hors de la bande',
  'M30 : RSI entre 50 et 60 pour un achat, 40 et 50 pour une vente',
  'Il est entre 7h et 14h GMT',
  'Pas d’annonce 3 étoiles dans les 30 prochaines minutes',
  'Le marché est assez volatil',
  'Mon stop est placé et je vise au moins 2 fois mon risque',
  'Je respecte mon risque maximum par trade',
];
const REMPLACE = [0, 1, 2, 3, 5, 6, 6, 4, 7, 8];
const ERREURS = ['Contre la tendance H4', 'Entré avant la clôture de la bougie', 'Bandes pas assez resserrées', 'RSI hors zone', 'Hors horaires', 'Entré trop près d’une annonce', 'Trop de risque', 'Stop déplacé', 'Sorti trop tôt', 'Limites dépassées'];
const ANCIENNES_ERREURS = ['Contre la tendance H4', 'Entré avant la clôture de la bougie', 'Bandes pas assez resserrées', 'RSI hors zone', 'Hors horaires', 'Entré avant une annonce', 'Trop de risque', 'Stop déplacé', 'Sorti trop tôt'];
// Liste proposée au départ par l'application (public/app.js)
const DEPART = ['Entré trop tôt', 'Entré trop tard', 'Contre la tendance', 'Trop de risque', 'Stop déplacé', 'Sorti trop tôt', 'Sans plan', 'Émotion'];

export async function planAdmin(B, moi) {
  // Le repère « plan » garantit une seule insertion, même si l'administrateur vide ses listes ensuite
  if (!await B.prepare("insert into preferences (compte, cle, doc) values (?, 'plan', '1') on conflict (compte, cle) do nothing returning cle").bind(moi).first()) return;
  const v = await B.prepare("select doc from preferences where compte = ? and cle = 'regles'").bind(moi).first(), d = v ? JSON.parse(v.doc) : { sim: 60, n: 5, win: 55, dev: '$', capital: null };
  // Les listes déjà personnalisées ne sont pas remplacées
  if (!d.conditions?.length) d.conditions = CONDITIONS;
  if (!d.erreurs?.length || String(d.erreurs) === String(DEPART)) d.erreurs = ERREURS;
  await B.prepare("insert into preferences (compte, cle, doc) values (?1, 'regles', ?2) on conflict (compte, cle) do update set doc = ?2").bind(moi, JSON.stringify(d)).run();
}

// Plan révisé : remplace une seule fois les lignes de la première version. Les lignes écrites par l'utilisateur restent.
export async function planRevise(B, moi) {
  if (!await B.prepare("insert into preferences (compte, cle, doc) values (?, 'plan2', '1') on conflict (compte, cle) do nothing returning cle").bind(moi).first()) return;
  const v = await B.prepare("select doc from preferences where compte = ? and cle = 'regles'").bind(moi).first(), d = v && JSON.parse(v.doc); if (!d) return;
  const c = d.conditions || []; let n = c;
  if (String(c) === String(ANCIENNES)) n = CONDITIONS;
  else if (c.some(x => ANCIENNES.includes(x))) { n = [...new Set(c.map(x => { const i = ANCIENNES.indexOf(x); return i < 0 ? x : CONDITIONS[REMPLACE[i]] }))]; if (n.length < 10) n.push(CONDITIONS[9]) }
  d.conditions = n; if (String(d.erreurs) === String(ANCIENNES_ERREURS)) d.erreurs = ERREURS;
  await B.prepare("update preferences set doc = ? where compte = ? and cle = 'regles'").bind(JSON.stringify(d), moi).run();
}

// Objectif passé de 2 fois à 1 fois le risque : seule cette ligne change, une seule fois
const ANCIEN_OBJECTIF = 'Stop au-delà de la compression, objectif à 2 fois le risque';
export async function objectifRevise(B, moi) {
  if (!await B.prepare("insert into preferences (compte, cle, doc) values (?, 'plan3', '1') on conflict (compte, cle) do nothing returning cle").bind(moi).first()) return;
  const v = await B.prepare("select doc from preferences where compte = ? and cle = 'regles'").bind(moi).first(), d = v && JSON.parse(v.doc); if (!d?.conditions?.includes(ANCIEN_OBJECTIF)) return;
  d.conditions = d.conditions.map(x => x === ANCIEN_OBJECTIF ? CONDITIONS[7] : x);
  await B.prepare("update preferences set doc = ? where compte = ? and cle = 'regles'").bind(JSON.stringify(d), moi).run();
}
