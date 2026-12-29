// Tous les échanges avec le serveur Cloudflare.
window.Backend = (() => {
  async function appel(methode, chemin, corps, options = {}) {
    let r;
    const brut = corps instanceof Blob || corps instanceof FormData;
    try {
      r = await fetch('/api/' + chemin, { method: methode, credentials: 'same-origin', body: corps === undefined || brut ? corps : JSON.stringify(corps), headers: corps === undefined || brut ? {} : { 'Content-Type': 'application/json' }, ...options });
    } catch (e) { throw { code: e?.name === 'AbortError' ? 'arret' : 'reseau' } }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw { code: j?.erreur || 'inconnu' };
    return j;
  }
  return {
    connexion: motDePasse => appel('POST', 'connexion', { motDePasse }),
    deconnexion: () => appel('POST', 'deconnexion'),
    donnees: () => appel('GET', 'donnees'),
    enregistrer: (id, t) => appel('PUT', 'trades/' + (id || crypto.randomUUID()), t),
    signer: (id, sig) => appel('PATCH', 'trades/' + id, { sig }),
    supprimer: id => appel('DELETE', 'trades/' + id),
    enregistrerRegles: r => appel('PUT', 'regles', r),
    ia: r => appel('PUT', 'ia', r),
    testerIA: (fournisseur, cle) => appel('POST', 'ia/test', { fournisseur, cle }),
    supprimerCle: f => appel('DELETE', 'ia/' + f),
    lien: id => '/api/photos/' + encodeURIComponent(id),
    envoyerPhoto: async blob => (await appel('POST', 'photos', blob)).id,
    supprimerPhoto: id => appel('DELETE', 'photos/' + id),
    // images : fichiers neufs (Blob) ou noms de photos déjà enregistrées
    analyse(mode, images, candidats, signal) {
      const f = new FormData();
      f.append('mode', mode); f.append('candidats', JSON.stringify(candidats));
      for (const x of images) f.append('image', x);
      return appel('POST', 'analyse', f, { signal });
    },
  };
})();
