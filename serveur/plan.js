// Plan de trading inséré une seule fois dans le compte administrateur. Il se modifie ensuite dans Réglages > Discipline.
const CONDITIONS = [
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
const ERREURS = ['Contre la tendance H4', 'Entré avant la clôture de la bougie', 'Bandes pas assez resserrées', 'RSI hors zone', 'Hors horaires', 'Entré avant une annonce', 'Trop de risque', 'Stop déplacé', 'Sorti trop tôt'];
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
