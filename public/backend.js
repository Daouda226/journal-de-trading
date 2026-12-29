// Tous les échanges avec Supabase : connexion, trades, photos, règles et analyse.
window.Backend = (() => {
  const { url, cle } = window.CONFIG || {};
  const configure = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || '') && !!cle && !cle.includes('VOTRE');
  const sb = configure && window.supabase ? window.supabase.createClient(url, cle) : null;
  const COL = 'id,actif,sens,ut,strat,entree,sl,tp,date,resu,pnl,com,photo,sig,avis,cree';
  const ok = ({ data, error }) => { if (error) throw error; return data };
  const liens = new Map(); // photo -> { url, fin }
  let uid = null;

  return {
    configure, pret: !!sb,
    async session() {
      const { data } = await sb.auth.getSession();
      uid = data.session?.user.id || null;
      return uid;
    },
    async connexion(email, password) { const d = ok(await sb.auth.signInWithPassword({ email, password })); uid = d.user.id; return uid },
    async deconnexion() { await sb.auth.signOut({ scope: 'local' }); uid = null; liens.clear() },
    quandDeconnecte(f) { sb.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') setTimeout(f) }) },

    async trades() {
      const tout = [];
      for (let i = 0; ; i += 1000) {
        const p = ok(await sb.from('trades').select(COL).order('date', { ascending: false }).order('id').range(i, i + 999));
        tout.push(...p.map(t => ({ ...t, date: String(t.date).slice(0, 16) })));
        if (p.length < 1000) return tout;
      }
    },
    async enregistrer(id, t) {
      if (!id) return ok(await sb.from('trades').insert(t).select('id').single()).id;
      return ok(await sb.from('trades').update(t).eq('id', id).select('id').single()).id;
    },
    async supprimer(id) { ok(await sb.from('trades').delete().eq('id', id)) },
    async regles() { return ok(await sb.from('regles').select('sim,n,win,dev').maybeSingle()) },
    async enregistrerRegles(r) { ok(await sb.from('regles').upsert({ user_id: uid, ...r })) },

    async envoyerPhoto(blob) {
      const p = `${uid}/${crypto.randomUUID()}.jpg`;
      ok(await sb.storage.from('graphiques').upload(p, blob, { contentType: 'image/jpeg' }));
      return p;
    },
    async supprimerPhoto(p) { ok(await sb.storage.from('graphiques').remove([p])); liens.delete(p) },
    async photo(p) { return ok(await sb.storage.from('graphiques').download(p)) },
    // Liens temporaires d'une heure : le dossier de photos reste privé.
    async liens(ps) {
      const t = Date.now(), manque = [...new Set(ps)].filter(p => !(liens.get(p)?.fin > t));
      if (manque.length) for (const x of ok(await sb.storage.from('graphiques').createSignedUrls(manque, 3600))) if (x.signedUrl) liens.set(x.path, { url: x.signedUrl, fin: t + 3300e3 });
      return new Map(ps.map(p => [p, liens.get(p)?.url]));
    },

    async analyse(mode, images, extra, signal) {
      const b64 = b => new Promise((bon, ko) => { const r = new FileReader(); r.onload = () => bon(r.result.split(',')[1]); r.onerror = ko; r.readAsDataURL(b) });
      const { data } = await sb.auth.getSession();
      if (!data.session) throw { code: 'session' };
      let r;
      try {
        r = await fetch(`${url}/functions/v1/analyse`, {
          method: 'POST', signal,
          headers: { 'Content-Type': 'application/json', apikey: cle, Authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify({ mode, images: await Promise.all(images.map(b64)), ...extra }),
        });
      } catch (e) { throw { code: e?.name === 'AbortError' ? 'arret' : 'reseau' } }
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) throw { code: j?.erreur || (r.status === 401 ? 'session' : r.status === 404 ? 'fonction' : 'inconnu') };
      return j;
    },
  };
})();
