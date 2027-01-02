// Tous les échanges avec le serveur Cloudflare.
window.Backend = (() => {
  async function appel(methode, chemin, corps, { compte, ...options } = {}) {
    let r;
    const brut = corps instanceof Blob || corps instanceof FormData;
    try {
      r = await fetch('/api/' + chemin, { method: methode, credentials: 'same-origin', body: corps === undefined || brut ? corps : JSON.stringify(corps), headers: { ...(corps === undefined || brut ? {} : { 'Content-Type': 'application/json' }), ...(compte ? { 'X-Compte': compte } : {}) }, ...options });
    } catch (e) { throw { code: e?.name === 'AbortError' ? 'arret' : 'reseau' } }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw { code: j?.erreur || 'inconnu' };
    return j;
  }
  // Le mot de passe reste dans le navigateur : seule cette preuve, très coûteuse à deviner, est envoyée.
  async function preuve(identifiant, mdp) {
    const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(mdp.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: e.encode('journal-de-trading:' + identifiant.trim().toLowerCase()) }, k, 256);
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  const effacer = async (chemin, corps) => { while (!(await appel('DELETE', chemin, corps)).fini); };
  return {
    etat: () => appel('GET', 'etat'),
    connexion: async (identifiant, mdp) => (await appel('POST', 'connexion', { identifiant, preuve: await preuve(identifiant, mdp) })).id,
    inscription: async (identifiant, mdp, code) => (await appel('POST', 'inscription', { identifiant, preuve: await preuve(identifiant, mdp), code })).id,
    recuperation: async (identifiant, mdp, code) => (await appel('POST', 'recuperation', { identifiant, preuve: await preuve(identifiant, mdp), code })).id,
    changerMotDePasse: async (identifiant, ancien, nouveau) => appel('PUT', 'moi', { actuelle: await preuve(identifiant, ancien), preuve: await preuve(identifiant, nouveau) }),
    supprimerMonCompte: async (identifiant, mdp) => effacer('moi', { actuelle: await preuve(identifiant, mdp) }),
    comptes: () => appel('GET', 'comptes'),
    inscriptions: (mode, renouveler) => appel('PUT', 'inscriptions', { mode, renouveler }),
    reinitialiser: async (id, identifiant, mdp) => appel('PUT', 'comptes/' + id, { preuve: await preuve(identifiant, mdp) }),
    supprimerCompte: id => effacer('comptes/' + id),
    deconnexion: () => appel('POST', 'deconnexion'),
    donnees: () => appel('GET', 'donnees'),
    enregistrer: (id, t, compte) => appel('PUT', 'trades/' + id, t, { compte }),
    signer: (id, sig) => appel('PATCH', 'trades/' + id, { sig }),
    supprimer: id => appel('DELETE', 'trades/' + id),
    enregistrerRegles: r => appel('PUT', 'regles', r),
    mt5: () => appel('GET', 'mt5?tz=' + -new Date().getTimezoneOffset()),
    lancerLabo: () => appel('POST', 'mt5/labo', {}),
    arreterLabo: () => appel('DELETE', 'mt5/labo'),
    lancerRejeu: x => appel('POST', 'mt5/rejeu', x),
    arreterRejeu: () => appel('DELETE', 'mt5/rejeu/arret'),
    effacerRejeu: () => appel('DELETE', 'mt5/rejeu'),
    lierMt5: () => appel('POST', 'mt5/lien'),
    delierMt5: () => appel('DELETE', 'mt5'),
    ordreMt5: (o, compte) => appel('POST', 'mt5/ordre', o, { compte }),
    demanderPhotoMt5: x => appel('POST', 'mt5/photo', x),
    // L'image si elle est prête, sinon { etat: 'attente' } ou { etat: 'erreur', raison }
    async lirePhotoMt5(id) {
      const r = await fetch('/api/mt5/photo/' + id, { credentials: 'same-origin' }).catch(() => { throw { code: 'reseau' } });
      if (r.ok && r.headers.get('Content-Type') === 'image/png') return r.blob();
      const j = await r.json().catch(() => null); if (!r.ok || !j) throw { code: j?.erreur || 'inconnu' }; return j;
    },
    annonces: () => appel('GET', 'annonces'),
    cleAnnonces: cle => appel('PUT', 'annonces', { cle }),
    supprimerAnnonces: () => appel('DELETE', 'annonces'),
    ia: r => appel('PUT', 'ia', r),
    testerIA: (fournisseur, cle) => appel('POST', 'ia/test', { fournisseur, cle }),
    supprimerCle: f => appel('DELETE', 'ia/' + f),
    lien: id => '/api/photos/' + encodeURIComponent(id),
    grande: id => '/api/photos/' + encodeURIComponent(id) + '/grande',
    async envoyerPhoto(p, compte) { const f = new FormData(); f.append('grande', p.grande); f.append('petite', p.petite); return (await appel('POST', 'photos', f, { compte })).id },
    async lirePhoto(id) { const r = await fetch(this.grande(id), { credentials: 'same-origin' }).catch(() => { throw { code: 'reseau' } }); if (!r.ok) throw { code: 'photo' }; return r.blob() },
    ajouterMouvement: (m, id = crypto.randomUUID()) => appel('PUT', 'mouvements/' + id, m),
    reunir: (id, autre, distinct) => appel('POST', `trades/${id}/reunir`, { autre, distinct }),
    noterAvis: x => appel('POST', 'mt5/avis', x),
    completer: (id, x, compte) => appel('POST', `trades/${id}/completer`, x, { compte }),
    notifications: () => appel('GET', 'notifications'),
    abonner: point => appel('POST', 'notifications', { point }),
    desabonner: point => appel('DELETE', 'notifications', { point }),
    essaiNotification: () => appel('POST', 'notifications/essai', {}),
    supprimerMouvement: id => appel('DELETE', 'mouvements/' + id),
    limiteStockage: limiteMo => appel('PUT', 'stockage', { limiteMo }),
    connecterB2: (id, cle) => appel('POST', 'stockage/b2', { id, cle }),
    deplacerPhotos: () => appel('POST', 'stockage/deplacer'),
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
