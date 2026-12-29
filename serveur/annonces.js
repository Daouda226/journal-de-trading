// Annonces économiques importantes, lues chez Finance Calendar (offre gratuite : 100 réponses par mois, 10 par jour, 3 pays par demande).
// Chaque compte utilise sa propre clé. Deux demandes par jour suffisent : le résultat du jour est gardé dans la base.
const ADRESSE = 'https://www.financecalendar.com/wp-json/fc/v1/calendar';
const GROUPES = ['US,EU,GB', 'CH,DE,FR'], DEVISE = { US: 'USD', EU: 'EUR', DE: 'EUR', FR: 'EUR', GB: 'GBP', CH: 'CHF' };
const jour = (n = 0) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

async function demander(cle, pays, Erreur) {
  let r;
  try { r = await fetch(`${ADRESSE}?country=${pays}&impact=high&from=${jour()}&to=${jour(1)}`, { headers: { 'X-API-Key': cle, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(20_000) }) } catch (e) { console.error(e); throw new Erreur('annonces', 502) }
  const j = await r.json().catch(() => null);
  if (r.status === 401 || r.status === 403) throw new Erreur('cle', 502);
  if (r.status === 429) throw new Erreur('annonces_quota', 502);
  if (!r.ok || !Array.isArray(j?.events)) { console.error('Finance Calendar', r.status, j?.code, j?.error); throw new Erreur('annonces', 502) }
  const events = j.events.filter(e => e?.impact === 'high' && DEVISE[e.country] && !/cancel|postpon/i.test(e.status || '')).map(e => {
    const t = e.all_day ? NaN : Date.parse(e.release_at_utc || '');
    return { nom: String(e.name || '').slice(0, 120), devise: DEVISE[e.country], date: String(e.date).slice(0, 10), heure: Number.isFinite(t) ? new Date(t).toISOString() : null };
  });
  return { jour: jour(), events, tronque: !!j.truncated };
}
// Complète les groupes qui ne sont pas du jour. d : { cle, groupes, erreur }
export async function actualiser(d, cle, Erreur) {
  d.groupes ||= {}; d.erreur = null;
  for (const g of GROUPES) if (d.groupes[g]?.jour !== jour()) try { d.groupes[g] = await demander(cle, g, Erreur) } catch (e) { d.erreur = e.code || 'annonces'; break }
  return d;
}
export const aJour = d => GROUPES.every(g => d.groupes?.[g]?.jour === jour());
export function vue(d, fin) {
  const l = GROUPES.map(g => d?.groupes?.[g]).filter(g => g?.jour === jour());
  return { cle: fin || null, jour: jour(), complet: !!d && aJour(d) && !l.some(g => g.tronque), erreur: d?.erreur || null, events: l.flatMap(g => g.events).sort((a, b) => (a.heure || a.date).localeCompare(b.heure || b.date)) };
}
