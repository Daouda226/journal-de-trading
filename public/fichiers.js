// Trades gardés sur l'appareil en attendant Internet, fichier zip de sauvegarde et rapport PDF.
window.Attente = (() => {
  let base;
  const ouvrir = () => base ||= new Promise((ok, non) => {
    const r = indexedDB.open('journal-attente', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('trades', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => { base = null; non(r.error) };
  });
  const faire = async (mode, f) => {
    const b = await ouvrir();
    return new Promise((ok, non) => { const t = b.transaction('trades', mode), q = f(t.objectStore('trades')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => non(t.error) });
  };
  return {
    liste: async compte => (await faire('readonly', s => s.getAll())).filter(x => x.compte === compte).sort((a, b) => a.cree - b.cree),
    mettre: x => faire('readwrite', s => s.put(x)),
    oter: id => faire('readwrite', s => s.delete(id)),
  };
})();

// Zip sans compression : les photos sont déjà compressées
window.creerZip = () => {
  const table = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n });
  const parts = [], index = [], d = new Date(); let taille = 0;
  const heure = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
  const entete = (sig, n, champs) => { const v = new DataView(new ArrayBuffer(n)); v.setUint32(0, sig, true); let i = 4; for (const [t, x] of champs) { t === 2 ? v.setUint16(i, x, true) : v.setUint32(i, x, true); i += t } return v.buffer };
  return {
    async ajouter(nom, contenu) {
      const b = contenu instanceof Blob ? contenu : new Blob([contenu]), o = new Uint8Array(await b.arrayBuffer()), n = new TextEncoder().encode(nom);
      let c = -1; for (let i = 0; i < o.length; i++) c = table[(c ^ o[i]) & 255] ^ c >>> 8; c = ~c >>> 0;
      if (taille + o.length > 3.9e9 || index.length > 65000) throw { code: 'zip_plein' };
      const commun = [[2, 0x800], [2, 0], [2, heure], [2, date], [4, c], [4, o.length], [4, o.length], [2, n.length], [2, 0]];
      parts.push(entete(0x04034b50, 30, [[2, 20], ...commun]), n, b);
      index.push(entete(0x02014b50, 46, [[2, 20], [2, 20], ...commun, [2, 0], [2, 0], [2, 0], [4, 0], [4, taille]]), n);
      taille += 30 + n.length + o.length;
    },
    fin() { const n = index.length / 2, t = index.reduce((s, x) => s + x.byteLength, 0); return new Blob([...parts, ...index, entete(0x06054b50, 22, [[2, 0], [2, 0], [2, n], [2, n], [4, t], [4, taille], [2, 0]])], { type: 'application/zip' }) },
  };
};

// Relit un zip : ceux de l'application, ou refaits par le Mac ou Windows
window.lireZip = async f => {
  const vue = async (a, n) => new DataView(await f.slice(a, a + n).arrayBuffer()), debut = Math.max(0, f.size - 65557), q = await vue(debut, 65557); let i = q.byteLength - 22;
  while (i >= 0 && q.getUint32(i, true) !== 0x06054b50) i--; if (i < 0) throw { code: 'zip' };
  const n = q.getUint16(i + 10, true), d = await vue(q.getUint32(i + 16, true), q.getUint32(i + 12, true)), noms = new Map(); let p = 0;
  for (let k = 0; k < n; k++) {
    if (p + 46 > d.byteLength || d.getUint32(p, true) !== 0x02014b50) throw { code: 'zip' };
    const l = d.getUint16(p + 28, true), nom = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, l));
    noms.set(nom, { methode: d.getUint16(p + 10, true), taille: d.getUint32(p + 20, true), reel: d.getUint32(p + 24, true), pos: d.getUint32(p + 42, true) });
    p += 46 + l + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  // Un zip refait à la main met souvent tout dans un dossier
  const racine = [...noms.keys()].filter(x => /(^|\/)donnees\.json$/.test(x) && !x.startsWith('__MACOSX')).sort((a, b) => a.length - b.length)[0]; if (racine === undefined) throw { code: 'zip' };
  const base = racine.slice(0, -'donnees.json'.length);
  return async (nom, max) => {
    const e = noms.get(base + nom); if (!e) return null; if (e.reel > max || ![0, 8].includes(e.methode)) throw { code: 'zip' };
    const t = await vue(e.pos, 30), a = e.pos + 30 + t.getUint16(26, true) + t.getUint16(28, true), b = f.slice(a, a + e.taille);
    return e.methode ? new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() : b;
  };
};

// Petit PDF A4 : textes, traits et aplats. Coordonnées en points depuis le haut à gauche.
window.creerPdf = titre => {
  const L = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
  const CP = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, 'œ': 0x9c, 'Œ': 0x8c, '−': 0x2d, '\u202f': 0x20, '\u00a0': 0x20 };
  const code = c => CP[c] ?? (c.charCodeAt(0) < 256 && c.length === 1 ? c.charCodeAt(0) : 63);
  const pages = []; let p;
  const n = x => Math.round(x * 100) / 100, rvb = h => h.match(/\w\w/g).map(x => n(parseInt(x, 16) / 255)).join(' ');
  const largeur = (t, s, gras) => [...t].reduce((w, c) => { const k = code(c), b = k > 126 ? c.normalize('NFD').charCodeAt(0) : k; return w + (L[b - 32] ?? 556) * (gras ? 1.05 : 1) }, 0) * s / 1000;
  const pdf = {
    page() { p = []; pages.push(p); return pdf },
    largeur,
    texte(t, x, y, { taille = 10, gras = false, couleur = '#141413', droite = false } = {}) {
      t = String(t); if (droite) x -= largeur(t, taille, gras);
      const h = [...t].map(c => code(c).toString(16).padStart(2, '0')).join('');
      p.push(`BT /${gras ? 'G' : 'N'} ${taille} Tf ${rvb(couleur)} rg ${n(x)} ${n(842 - y)} Td <${h}> Tj ET`); return pdf;
    },
    trait(points, couleur, e = 1) { p.push(`${rvb(couleur)} RG ${e} w 1 j ` + points.map(([x, y], i) => `${n(x)} ${n(842 - y)} ${i ? 'l' : 'm'}`).join(' ') + ' S'); return pdf },
    aplat(x, y, l, h, couleur) { p.push(`${rvb(couleur)} rg ${n(x)} ${n(842 - y - h)} ${n(l)} ${n(h)} re f`); return pdf },
    fin() {
      const hex = '<feff' + [...String(titre)].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>', o = [];
      o[1] = '<< /Type /Catalog /Pages 2 0 R >>'; o[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => 6 + i * 2 + ' 0 R').join(' ')}] >>`;
      o[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'; o[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'; o[5] = `<< /Title ${hex} >>`;
      pages.forEach((c, i) => { const s = c.join('\n'); o[6 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /N 3 0 R /G 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`; o[7 + i * 2] = `<< /Length ${s.length} >>\nstream\n${s}\nendstream` });
      let s = '%PDF-1.4\n'; const pos = [];
      for (let i = 1; i < o.length; i++) { pos[i] = s.length; s += `${i} 0 obj\n${o[i]}\nendobj\n` }
      const x = s.length; s += `xref\n0 ${o.length}\n0000000000 65535 f \n` + pos.slice(1).map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${o.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${x}\n%%EOF`;
      return new Blob([s], { type: 'application/pdf' });
    },
  };
  return pdf.page();
};
