{
const $=i=>document.getElementById(i), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const F=['actif','sens','ut','date','resu','pnl','com'], RES={ouvert:'En cours',gagne:'Réussi',perdu:'Perdant',neutre:'Neutre'};
const B=window.Backend,imgMax=5,CLE='journal:',ONGLETS=['trade','histo','bilan','regl'],NOM={gemini:'Gemini',claude:'Claude'};
let ia=null,moi=null;
let enLigne=false,uid=null,trades=[],loaded=false,rules={sim:60,n:5,win:55,dev:'$'},edit=null,photo=null,photoId=null,sig='',avis=null,shown=40,ctl=null,run=0,saving=false,prevUrl='';
const num=v=>{const n=parseFloat(String(v??'').replace(/[\s\u202f]/g,'').replace(',','.'));return Number.isFinite(n)?n:null};
const money=n=>(n>0?'+':n<0?'−':'')+Math.abs(n).toLocaleString('fr-FR',{maximumFractionDigits:2})+' '+rules.dev;
const cls=n=>n>0?'win':n<0?'loss':'';
const p2=n=>String(n).padStart(2,'0'), now=()=>{const d=new Date();return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`};
const day=s=>{const d=new Date(s);return isNaN(d)?'':d.toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'})};
// Un trade Réussi ou Perdant est définitif : ni modification, ni suppression.
const fige=t=>t?.resu==='gagne'||t?.resu==='perdu';
const closed=()=>trades.filter(t=>t.resu!=='ouvert');
const pic=id=>id?`<img src="${esc(B.lien(id))}" data-p="${esc(id)}" alt="Graphique" loading="lazy">`:'<div></div>';
const say=t=>{$('note').hidden=!t;$('noteT').textContent=t||''};
// Taux de réussite : les trades neutres ne comptent ni comme gagnés ni comme perdus.
// Chaque trade est classé par devise : « eurusd », « EUR-USD » et « EUR/USD » donnent la même catégorie.
const ALIAS={OR:'XAUUSD',GOLD:'XAUUSD',XAU:'XAUUSD',ARGENT:'XAGUSD',SILVER:'XAGUSD',XAG:'XAGUSD',BTC:'BTCUSD',BITCOIN:'BTCUSD',BTCUSDT:'BTCUSD',ETH:'ETHUSD',ETHEREUM:'ETHUSD',ETHUSDT:'ETHUSD'};
const CODES='EUR USD GBP JPY CHF AUD NZD CAD XAU XAG BTC ETH ZAR SGD HKD NOK SEK DKK PLN MXN TRY CNH XOF'.split(' '),COURANTES='EUR/USD GBP/USD USD/JPY USD/CHF AUD/USD NZD/USD USD/CAD EUR/GBP EUR/JPY GBP/JPY XAU/USD BTC/USD'.split(' '),PLUS={'XAU/USD':' (or)','XAG/USD':' (argent)','BTC/USD':' (bitcoin)'};
const classer=v=>{const s=String(v??'').trim().toUpperCase(),b=s.replace(/[^A-Z0-9]/g,''),k=ALIAS[b]||b||s;return k.length===6&&CODES.includes(k.slice(0,3))&&CODES.includes(k.slice(3))?k.slice(0,3)+'/'+k.slice(3):k};
let cat='';
const devises=()=>{const n={};for(const t of trades)n[t.actif]=(n[t.actif]||0)+1;return Object.entries(n).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))};
function listerDevises(v=$('actif').value){
  const mes=devises().map(x=>x[0]);if(v&&v!=='autre'&&!mes.includes(v)&&!COURANTES.includes(v))mes.push(v);
  const o=x=>`<option value="${esc(x)}">${esc(x+(PLUS[x]||''))}</option>`,c=COURANTES.filter(x=>!mes.includes(x));
  $('actif').innerHTML='<option value="">Choisir…</option>'+(mes.length?`<optgroup label="Vos devises">${mes.map(o).join('')}</optgroup>`:'')+(c.length?`<optgroup label="Courantes">${c.map(o).join('')}</optgroup>`:'')+'<option value="autre">Autre…</option>';
  $('actif').value=v;$('autreL').hidden=v!=='autre';
}
// La date est celle du jour, sauf si on la change. Elle suit le jour même si la page reste ouverte.
let dateChoisie=false;
const dater=v=>{dateChoisie=!!v;$('date').value=(v||now()).slice(0,10)};
$('date').addEventListener('input',()=>{dateChoisie=!!$('date').value});
$('date').addEventListener('change',()=>{if(!$('date').value)dater()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!dateChoisie)dater()});
const poser=(i,v)=>{if(i==='date')dater(v);else if(i==='actif')listerDevises(v==='autre'?'autre':classer(v));else $(i).value=v};
const finirAutre=()=>{const v=classer($('autre').value);if($('actif').value==='autre'&&v){$('autre').value='';listerDevises(v);gate()}};
const stats=a=>{const g=a.filter(t=>t.resu==='gagne').length,p=a.filter(t=>t.resu==='perdu').length,v=a.filter(t=>typeof t.pnl==='number');return{g,p,n:g+p,rate:g+p?Math.round(g/(g+p)*100):null,sum:v.reduce((s,t)=>s+t.pnl,0),nv:v.length}};

function tab(n){for(const x of ONGLETS){$('p-'+x).hidden=x!==n;$('t-'+x).setAttribute('aria-current',x===n)}if(n==='bilan')drawBilan();if(n==='regl'){voirIA();voirMoi();voirComptes()}}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));

// Photo
// Accepte tous les formats que le navigateur sait lire, puis réduit l'image sous la limite de poids.
async function decoder(file){
  const svg=/svg/.test(file.type)||/\.svg$/i.test(file.name||'');
  if(!svg)try{return await createImageBitmap(file)}catch{}
  const u=URL.createObjectURL(svg&&!file.type?new Blob([file],{type:'image/svg+xml'}):file);
  try{const i=new Image();i.src=u;await i.decode();if(svg)i.agrandir=true;return i}finally{setTimeout(()=>URL.revokeObjectURL(u),5000)}
}
async function encoder(im,max,limite){
  const w=im.naturalWidth||im.width||1600,h=im.naturalHeight||im.height||900,c=document.createElement('canvas'),x=c.getContext('2d');
  const faire=(t,q)=>new Promise(ok=>c.toBlob(ok,t,q));
  for(let m=max;m>300;m*=.8){
    const k=im.agrandir?m/Math.max(w,h):Math.min(1,m/Math.max(w,h));c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);
    for(const q of[.9,.8,.7,.55]){let b=await faire('image/webp',q);if(b?.type!=='image/webp')b=await faire('image/jpeg',q);if(b&&b.size<=limite)return b}
  }
  throw Error('image');
}
async function shrink(file){const im=await decoder(file),g=await encoder(im,2560,1e6);g.petite=await encoder(im,1200,12e4);if(g.petite.type!==g.type)throw Error('image');return g}
function showPhoto(u){if(u)$('drop').classList.remove('on');$('prev').hidden=!u;$('dropT').hidden=!!u;$('bClr').hidden=!u;if(u)$('prev').src=u;else $('prev').removeAttribute('src');gate()}
let confirme=false;
const deconfirmer=()=>{if(!confirme)return;confirme=false;$('bSave').textContent=edit?'Enregistrer les changements':'Enregistrer le trade';$('fMsg').textContent=''};
for(const e of['input','change'])$('p-trade').addEventListener(e,deconfirmer);
function resetCmp(){deconfirmer();run++;ctl?.abort();sig='';avis=null;$('res').hidden=true;$('res').innerHTML=''}
async function take(file){
  if(!file)return;
  try{const b=await shrink(file);resetCmp();photo=b;photoId=null;if(prevUrl)URL.revokeObjectURL(prevUrl);prevUrl=URL.createObjectURL(b);showPhoto(prevUrl)}
  catch{$('cmpT').textContent=/hei[cf]/i.test(file.type+' '+file.name)?'Ce navigateur ne lit pas le format HEIC. Utilisez « Prendre une photo », une capture d’écran, ou enregistrez la photo en JPG.':'Cette image ne peut pas être lue. Essayez en JPG, PNG ou WebP.'}
}
$('bCam').onclick=()=>$('cam').click();$('bPick').onclick=()=>$('pick').click();
for(const i of['cam','pick'])$(i).onchange=e=>{take(e.target.files[0]);e.target.value=''};
$('bClr').onclick=()=>{resetCmp();photo=photoId=null;showPhoto('')};
addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));if(f&&!$('p-trade').hidden){e.preventDefault();take(f)}});
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('on')};$('drop').ondragleave=()=>$('drop').classList.remove('on');
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('on');take(e.dataTransfer.files[0])};
for(const i of['sens','actif','ut'])$(i).addEventListener('change',()=>{$('autreL').hidden=$('actif').value!=='autre';if(i==='actif'&&$('actif').value==='autre')$('autre').focus();if(avis||ctl){const s=sig;resetCmp();sig=s}gate()});
$('autre').addEventListener('change',finirAutre);

// Comparaison
function gate(){
  const has=!!(photo||photoId)&&!!$('actif').value&&$('actif').value!=='autre'&&!!$('ut').value;$('bCmp').disabled=!(has&&enLigne&&loaded&&NOM[ia?.fournisseur])||!!ctl;$('bSave').disabled=!enLigne||!loaded||saving;for(const i of['bRules','bCap','ia-save','ia-test'])$(i).disabled=!enLigne||!loaded;
  if(!ctl&&!avis)$('cmpT').textContent=!enLigne?'Connexion Internet nécessaire pour comparer et enregistrer.':!NOM[ia?.fournisseur]?'Pour comparer, choisissez une IA dans l’onglet Réglages.':!has?(photo||photoId?($('ut').value?'Choisissez la devise pour lancer la comparaison.':'Choisissez l’unité de temps pour lancer la comparaison.'):'Ajoutez une photo, puis choisissez la devise.'):NOM[ia.fournisseur]+' cherche les trades semblables sans connaître leur résultat.';
}
const ERR={limite:'La limite d’appels du jour est atteinte. Vous pouvez la changer dans Réglages.',quota:'Quota Gemini atteint. Réessayez dans une minute ; si le message revient, attendez demain ou choisissez un modèle Flash-Lite dans Réglages.',modele:'Ce modèle n’est pas disponible. Testez la clé dans Réglages, puis choisissez-en un autre.',pays:'Google refuse la demande depuis la région du serveur. Réessayez plus tard ou choisissez Claude.',ia_absente:'Choisissez une IA dans Réglages.',cle_absente:'Ajoutez une clé API dans Réglages.',occupe:'L’IA est très sollicitée. Réessayez dans une minute.',credits:'Votre crédit API Claude est épuisé. Rechargez-le dans la console Claude.',cle:'La clé API est refusée. Vérifiez-la dans Réglages.',photo_absente:'Une ancienne photo est introuvable dans le stockage.',session:'Votre session a expiré. Reconnectez-vous.',reseau:'Connexion impossible. Vérifiez votre accès Internet.',image:'Cette image ne peut pas être lue. Essayez une autre photo.',refus:'L’IA n’a pas pu traiter cette image.',arret:'Comparaison arrêtée.'};
async function describeMissing(signal){
  const a=[];
  for(const t of closed().filter(t=>t.photo&&!t.sig&&t.id!==edit&&t.sens===$('sens').value&&t.actif===$('actif').value&&t.ut===$('ut').value).slice(0,imgMax))a.push([t,t.photo]);
  if(!a.length)return;
  const out=(await B.analyse('decrire',a.map(x=>x[1]),[],signal)).descriptions;
  if(!Array.isArray(out)||out.length!==a.length)return;
  for(let i=0;i<a.length;i++){const s=String(out[i]).slice(0,700);a[i][0].sig=s;await B.signer(a[i][0].id,s)}
}
$('bStop').onclick=()=>ctl?.abort();
$('bCmp').onclick=async()=>{
  resetCmp();const me=++run,c=ctl=new AbortController(),sens=$('sens').value,act=$('actif').value,ut=$('ut').value;
  gate();$('bStop').hidden=false;const st=t=>{if(me===run)$('cmpT').textContent=t};
  try{
    st('Lecture du graphique…');
    const img=photo?photo.petite:photoId; // l'IA reçoit la petite copie, plus rapide
    await describeMissing(c.signal);
    const cand=closed().filter(t=>t.sig&&t.sens===sens&&t.actif===act&&t.ut===ut&&t.id!==edit).slice(0,150);
    st(`Recherche parmi ${cand.length} trade${cand.length>1?'s':''} ${act} ${ut} à ${sens==='achat'?'l’achat':'la vente'}…`);
    const r=await B.analyse('chercher',[img],cand.map(t=>t.sig),c.signal);
    if(me!==run)return;
    if(!r||r.lisible===false)throw{code:'illisible'};
    sig=String(r.description||'').slice(0,700);
    const seen=new Set();let m=(Array.isArray(r.semblables)?r.semblables:[]).filter(x=>x&&Number.isInteger(x.i)&&cand[x.i]&&Number.isFinite(+x.score)&&!seen.has(x.i)&&seen.add(x.i)).map(x=>({t:cand[x.i],s:Math.max(0,Math.min(100,Math.round(+x.score))),why:String(x.raison||''),eye:false})).sort((a,b)=>b.s-a.s);
    // Deuxième regard, image contre image, sur les plus proches
    const top=[];for(const x of m.slice(0,Math.min(4,imgMax-1)))if(x.t.photo)top.push([x,x.t.photo]);
    if(top.length){
      st('Vérification visuelle des plus proches…');
      const v=(await B.analyse('verifier',[img,...top.map(x=>x[1])],[],c.signal)).comparaisons;
      if(Array.isArray(v))for(const y of v){const x=top[y?.n-1]?.[0];if(x&&Number.isFinite(+y.score)){x.s=Math.max(0,Math.min(100,Math.round(+y.score)));x.why=String(y.commun||'')+(y.difference?' Différence : '+y.difference:'');x.eye=true}}
    }
    if(me!==run)return;
    verdict(m.sort((a,b)=>b.s-a.s),cand.length);st('Comparaison terminée.');
  }catch(e){if(me===run)st(e?.code==='illisible'?'L’IA ne reconnaît pas de graphique lisible. Reprenez la photo de face, sans reflet.':ERR[e?.code]||'La comparaison a échoué. Réessayez.')}
  finally{if(ctl===c){ctl=null;$('bStop').hidden=true;const t=$('cmpT').textContent;gate();$('cmpT').textContent=t}}
};
function verdict(m,total){
  const k=m.filter(x=>x.s>=rules.sim),s=stats(k.map(x=>x.t)),ctx=`${$('actif').value} ${$('ut').value} à ${$('sens').value==='achat'?'l’achat':'la vente'}`;let c='',h,p;
  if(s.n<rules.n){h='Pas assez d’historique';p=s.n?`Il faut au moins ${rules.n} trades semblables clôturés pour décider. Aucune décision ne peut s’appuyer sur ces données.`:total?`Aucun trade semblable parmi vos ${total} trade${total>1?'s':''} ${ctx}.`:`Aucun trade ${ctx} clôturé à comparer.`}
  else if(s.rate>=rules.win&&(!s.nv||s.sum>0)){c='ok';h='Conforme à vos règles';p='Entrée possible selon votre plan, si votre stop et votre risque sont fixés.'}
  else{c='no';h='À éviter selon vos règles';p=s.rate<rules.win?`Le taux de réussite est sous votre seuil de ${rules.win} %.`:'Ces trades ne vous ont pas rapporté au total.'}
  avis={titre:h,n:s.n,taux:s.rate};
  const tuile=(v,l,d,b)=>`<div><b>${v}</b><span>${l}</span><small><i aria-hidden="true">${b?'✓':'✗'}</i>${d}</small></div>`;
  const chif=s.n?`<div class="chif">${tuile(s.rate+' %','de réussite',`seuil ${rules.win} %`,s.rate>=rules.win)}${tuile(`${s.g} / ${s.n}`,'réussis',`minimum ${rules.n}`,s.n>=rules.n)}${s.nv?tuile(esc(money(s.sum)),'résultat cumulé',s.sum>0?'positif':'pas positif',s.sum>0):''}</div>`:'';
  const carte=x=>{const r=x.t.resu,v=x.t.pnl;return `<li class="m${x.s<rules.sim?' hors':''}">${pic(x.t.photo)}<div><div class="mh"><span class="pill${r==='gagne'?' g':r==='perdu'?' p':''}">${RES[r]||''}</span>${typeof v==='number'?`<b class="${v>0?'win':v<0?'loss':''}">${esc(money(v))}</b>`:''}</div><div class="sim"><div class="bar"><i style="width:${x.s}%"></i></div><b>${x.s} %</b></div><p class="mute">${esc(day(x.t.date))} · ${esc(x.t.actif)} · ${x.eye?'vérifié sur image':'d’après la description'}</p>${x.why?`<p>${esc(x.why)}</p>`:''}${x.t.com?`<p class="note">${esc(x.t.com)}</p>`:''}</div></li>`};
  const pris=k.slice(0,6),hors=m.filter(x=>x.s<rules.sim).slice(0,4);
  $('res').innerHTML=`<div id="verdict" class="${c}"><b>${h}</b><p>${esc(p)}</p>${chif}</div><p class="mute" style="margin-top:8px">Calculé sur vos trades ${esc(ctx)} passés. Un résultat passé ne garantit pas le suivant. La décision vous revient.</p>${pris.length?`<h3>Trades pris en compte${k.length>pris.length?` (${pris.length} sur ${k.length})`:` (${k.length})`}</h3><ul class="ms">${pris.map(carte).join('')}</ul>`:''}${hors.length?`<details${pris.length?'':' open'}><summary>Moins semblables, non comptés (${hors.length})</summary><p class="mute">Sous votre seuil de ressemblance de ${rules.sim} %.</p><ul class="ms">${hors.map(carte).join('')}</ul></details>`:''}`;
  $('res').hidden=false;
}

// Enregistrement
function clearForm(){edit=null;$('f').reset();dater();$('autreL').hidden=true;resetCmp();photo=photoId=null;showPhoto('');$('fT').textContent='Nouveau trade';$('bSave').textContent='Enregistrer le trade';$('bCancel').hidden=true;try{sessionStorage.removeItem(CLE+'brouillon')}catch{}}
$('bCancel').onclick=()=>{clearForm();$('fMsg').textContent=''};
$('f').onsubmit=async e=>{
  e.preventDefault();if(saving||!enLigne||!loaded)return;
  // Seul un ancien trade déjà sans photo peut être modifié sans en ajouter une
  if(!photo&&!photoId&&!(edit&&!trades.find(t=>t.id===edit)?.photo)){$('fMsg').textContent=$('cmpT').textContent='Ajoutez la photo du graphique : elle est obligatoire pour enregistrer.';$('drop').classList.add('on');$('drop').scrollIntoView({block:'center'});return}
  finirAutre();if($('actif').value==='autre'){$('fMsg').textContent='Indiquez le nom de la devise.';$('autre').focus();return}
  const v=Object.fromEntries(F.map(i=>[i,$(i).value.trim()])),msg=$('fMsg');
  for(const i of['pnl']){const n=num(v[i]);if(v[i]&&n===null){msg.textContent='Vérifiez les montants : un champ ne contient pas un nombre.';$(i).focus();return}v[i]=n}
  if(v.resu==='ouvert')v.pnl=null;else if(v.pnl!==null)v.pnl=v.resu==='perdu'?-Math.abs(v.pnl):v.resu==='gagne'?Math.abs(v.pnl):v.pnl;
  if(edit&&fige(trades.find(t=>t.id===edit))){clearForm();msg.textContent='Ce trade est déjà clôturé : il ne peut plus être modifié.';return}
  if(fige(v)&&!v.pnl){msg.textContent=`Indiquez le montant ${v.resu==='gagne'?'gagné':'perdu'} : il ne pourra plus être ajouté ensuite.`;$('pnl').focus();return}
  if(fige(v)&&!confirme){confirme=true;$('bSave').textContent=`Confirmer : ${RES[v.resu]} ${money(v.pnl)}`;msg.textContent='Vérifiez bien : une fois enregistré, ce trade ne pourra plus être modifié ni supprimé.';return}
  confirme=false;
  const vieux=edit&&trades.find(t=>t.id===edit),jour=dateChoisie&&v.date||now().slice(0,10);
  v.date=vieux?.date?.slice(0,10)===jour?vieux.date:jour===now().slice(0,10)?now():jour+'T00:00';saving=true;gate();msg.textContent='Enregistrement…';let up=null;
  try{
    const old=edit&&trades.find(t=>t.id===edit);
    if(photo){up=await B.envoyerPhoto(photo)}
    const id=up||photoId||null,same=old&&old.photo===id;
    const anciens=Object.fromEntries(['strat','entree','sl','tp'].filter(k=>old?.[k]!=null).map(k=>[k,old[k]])); // champs retirés, gardés s'ils existent
    const doc={...anciens,...v,photo:id,sig:sig||(same?old.sig||'':''),avis:avis||(same?old.avis||null:null)};
    await B.enregistrer(edit,doc);
    if(old?.photo&&old.photo!==id)B.supprimerPhoto(old.photo).catch(()=>{});
    up=null;clearForm();msg.textContent='Trade enregistré.';await charger();
  }catch(x){
    if(up)B.supprimerPhoto(up).catch(()=>{});
    msg.textContent=x?.code==='verrouille'?'Ce trade est déjà clôturé : il ne peut plus être modifié.':({photos_jour:'Vous avez atteint la limite de 100 photos par jour.',quota_compte:'Votre espace photos est plein. Demandez à l’administrateur de l’augmenter.',stockage_plein:'Le stockage de l’application est plein. Prévenez l’administrateur.',stockage:'Le stockage des photos ne répond pas. Réessayez plus tard.'})[x?.code]||('Le trade n’a pas été enregistré. Vérifiez votre connexion, puis réessayez.');
  }finally{saving=false;gate()}
};
function load(id){
  const t=trades.find(t=>t.id===id);if(!t||fige(t))return;clearForm();edit=id;
  for(const i of F)poser(i,i==='pnl'&&typeof t.pnl==='number'?String(t.resu==='perdu'?Math.abs(t.pnl):t.pnl):t[i]??'');
  photoId=t.photo||null;showPhoto(photoId?B.lien(photoId):'');
  $('fT').textContent='Modifier le trade';$('bSave').textContent='Enregistrer les changements';$('bCancel').hidden=false;$('fMsg').textContent='';tab('trade');scrollTo(0,0);
}

// Historique
const pool=()=>{const q=$('q').value.toLowerCase(),r=$('fr').value;return trades.filter(t=>(!cat||t.actif===cat)&&(!$('fu').value||t.ut===$('fu').value)&&(!r||t.resu===r)&&(!q||[t.actif,t.com].join(' ').toLowerCase().includes(q)))};
function drawList(){
  const a=pool();
  $('list').innerHTML=a.length?a.slice(0,shown).map(t=>`<div class="t">${pic(t.photo)}<div><h3>${esc(t.actif+(PLUS[t.actif]||''))} · ${t.sens==='vente'?'Vente':'Achat'}${t.ut?' · '+esc(t.ut):''}</h3><p class="mute">${esc(day(t.date))}</p>${t.com?`<p style="margin-top:6px"><b>Commentaires</b><br>${esc(t.com)}</p>`:''}${t.avis?`<p class="mute">Avis avant l’entrée : ${esc(t.avis.titre)}</p>`:''}${fige(t)?'':`<div class="row"><button data-ed="${esc(t.id)}">${t.resu==='ouvert'?'Clôturer ou modifier':'Modifier'}</button><button data-rm="${esc(t.id)}">Supprimer</button></div>`}</div><div class="amt ${t.resu==='gagne'?'win':t.resu==='perdu'?'loss':''}">${RES[t.resu]||''}${typeof t.pnl==='number'?'<br>'+esc(money(t.pnl)):''}</div></div>`).join('')
    :`<div class="empty"><h3>${trades.length?'Aucun trade ne correspond':loaded?'Votre historique est vide':'Chargement…'}</h3>${loaded&&!trades.length?'<p>Commencez par saisir vos anciens trades avec leur photo : la comparaison devient utile à partir de quelques dizaines de trades clôturés.</p>':''}</div>`;
  $('more').hidden=a.length<=shown;
}
$('q').oninput=$('fr').onchange=$('fu').onchange=()=>{shown=40;drawList()};$('cats').onclick=e=>{const b=e.target.closest('[data-cat]');if(!b)return;cat=b.dataset.cat;shown=40;for(const x of $('cats').children)x.setAttribute('aria-pressed',x===b);drawList()};
$('more').onclick=()=>{shown+=40;drawList()};
$('list').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;if(b.dataset.ed)return load(b.dataset.ed);
  if(!b.dataset.ok){b.dataset.ok=1;b.textContent='Confirmer la suppression';b.classList.add('loss');setTimeout(()=>{if(b.isConnected&&!b.disabled){delete b.dataset.ok;b.textContent='Supprimer';b.classList.remove('loss')}},5000);return}
  b.disabled=true;const t=trades.find(t=>t.id===b.dataset.rm);if(fige(t))return drawList();
  try{await B.supprimer(b.dataset.rm);if(t?.photo)B.supprimerPhoto(t.photo).catch(()=>{});if(edit===b.dataset.rm)clearForm();await charger()}catch{b.disabled=false;b.textContent='Échec, réessayer'}
};
document.addEventListener('click',e=>{if(e.target.matches?.('img[data-p]')){$('zImg').src=B.grande(e.target.dataset.p);$('zoom').showModal()}});$('zClose').onclick=()=>$('zoom').close();
$('bCsv').onclick=()=>{
  const c=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s)&&!/^-?[\d,]+$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'},k=['date','actif','sens','ut','resu','pnl','com'];
  const texte='\ufeff'+[['Date','Devise','Sens','Unité','Résultat','Gain ou perte','Commentaires'].map(c).join(';'),...pool().map(t=>k.map(x=>c(x==='resu'?RES[t.resu]:typeof t[x]==='number'?String(t[x]).replace('.',','):t[x])).join(';'))].join('\r\n'),l=document.createElement('a');l.href=URL.createObjectURL(new Blob([texte],{type:'text/csv'}));l.download='journal-trading.csv';l.click();setTimeout(()=>URL.revokeObjectURL(l.href),5000)
};

// Bilan
const iso=d=>`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`,somme=v=>Math.round(v.reduce((s,t)=>s+t.pnl,0)*100)/100,plat=n=>money(n).replace('+','');
let per='mois',recul=0,toutVoir=false;
// Bornes de la période, k périodes en arrière. La semaine commence le lundi.
function periode(p,k=0){
  const d=new Date(),f=(x,o)=>x.toLocaleDateString('fr-FR',o),Y=d.getFullYear(),M=d.getMonth(),J=d.getDate();let a,b,n;
  if(p==='tout')return{a:'',b:'9999',n:'Tout l’historique'};
  if(p==='semaine'){const l=J-(d.getDay()+6)%7-7*k;a=new Date(Y,M,l);b=new Date(Y,M,l+7);n=`Du ${f(a,{day:'numeric',month:'short'})} au ${f(new Date(Y,M,l+6),{day:'numeric',month:'short',year:'numeric'})}`}
  else if(p==='mois'){a=new Date(Y,M-k,1);b=new Date(Y,M-k+1,1);n=f(a,{month:'long',year:'numeric'});n=n[0].toUpperCase()+n.slice(1)}
  else{a=new Date(Y-k,0,1);b=new Date(Y-k+1,0,1);n='Année '+(Y-k)}
  return{a:iso(a),b:iso(b),n};
}
const dans=(v,p)=>v.filter(t=>{const j=String(t.date).slice(0,10);return j>=p.a&&j<p.b});
const etatDe=(v,n)=>!v.length?'Aucun trade':n>0?'Gagnant':n<0?'Perdant':'À l’équilibre';
function drawCapital(){
  const c=rules.capital,v=closed().filter(t=>typeof t.pnl==='number'),n=somme(v),ok=typeof c==='number';
  $('capA').textContent=ok?plat(c+n):'–';$('capP').className=ok?cls(n):'mute';
  $('capP').textContent=!ok?'Saisissez votre capital pour suivre son évolution.':money(n)+(c>0?` (${n>0?'+':n<0?'−':''}${Math.abs(n/c*100).toLocaleString('fr-FR',{maximumFractionDigits:1})} %) depuis le départ`:'');
}
function historiques(v){
  const p=periode(per,recul),w=dans(v,p).slice().reverse(),g=w.filter(t=>t.pnl>0),l=w.filter(t=>t.pnl<0),n=somme(w);
  const col=(titre,a,c)=>`<div><h3>${titre}</h3><div class="gp tot ${c}"><span>Total (${a.length} trade${a.length>1?'s':''})</span><b>${esc(money(somme(a)))}</b></div>${(toutVoir?a:a.slice(0,20)).map(t=>`<div class="gp"><span>${esc(t.actif)}${t.ut?' '+esc(t.ut):''}<br><span class="mute">${esc(day(t.date))} · ${t.sens==='vente'?'Vente':'Achat'}</span></span><b class="${c}">${esc(money(t.pnl))}</b></div>`).join('')||'<p class="mute" style="margin-top:10px">Rien sur cette période.</p>'}</div>`;
  return `<h3 style="margin-top:30px">Historique des gains et des pertes</h3><div class="row seg">${[['semaine','Semaine'],['mois','Mois'],['annee','Année'],['tout','Tout']].map(([k,x])=>`<button data-per="${k}" aria-pressed="${k===per}">${x}</button>`).join('')}</div>
  <div class="nav">${per==='tout'?'':'<button data-va="1" aria-label="Période précédente">←</button>'}<b>${esc(p.n)}<br><span class="${cls(n)}">${etatDe(w,n)}${w.length?' : '+esc(money(n)):''}</span></b>${per==='tout'?'':`<button data-va="-1" aria-label="Période suivante" ${recul?'':'disabled'}>→</button>`}</div>
  <div class="two">${col('Gains',g,'win')}${col('Pertes',l,'loss')}</div>${!toutVoir&&Math.max(g.length,l.length)>20?'<button data-tout style="margin-top:14px">Afficher tous les trades</button>':''}`;
}
$('bil').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.per){per=d.per;recul=0;toutVoir=false}else if(d.va)recul=Math.max(0,recul+ +d.va);else if('tout'in d)toutVoir=true;drawBilan();$('bil').querySelector(d.per?`[data-per=${d.per}]`:d.va?`[data-va="${d.va}"]`:'x')?.focus({preventScroll:true})};
function drawBilan(){
  drawCapital();
  const a=closed(),v=a.filter(t=>typeof t.pnl==='number').sort((x,y)=>String(x.date).localeCompare(y.date));
  if(!a.length){$('bil').innerHTML='<div class="empty"><h3>Pas encore de trade clôturé</h3><p>La courbe de vos résultats apparaîtra ici.</p></div>';return}
  const gs=v.filter(t=>t.pnl>0),ps=v.filter(t=>t.pnl<0),sg=gs.reduce((s,t)=>s+t.pnl,0),sp=-ps.reduce((s,t)=>s+t.pnl,0);
  const cap=typeof rules.capital==='number'?rules.capital:0,sans=a.length-v.length;
  $('bil').innerHTML=`<div class="per">${[['semaine','Cette semaine'],['mois','Ce mois-ci'],['annee','Cette année']].map(([k,x])=>{const w=dans(v,periode(k)),n=somme(w);return `<article><span class="mute">${x}</span><b class="${cls(n)}">${etatDe(w,n)}${w.length?'<br>'+esc(money(n)):''}</b><span class="mute">${w.length?`${w.length} trade${w.length>1?'s':''} · gains ${esc(money(somme(w.filter(t=>t.pnl>0))))} · pertes ${esc(money(somme(w.filter(t=>t.pnl<0))))}`:'Rien à compter'}</span></article>`}).join('')}</div>${sans?`<p class="mute" style="margin-top:10px">${sans} trade${sans>1?'s clôturés sans montant ne sont pas comptés':' clôturé sans montant n’est pas compté'}.</p>`:''}${historiques(v)}${v.length>1?`<h3 style="margin-top:34px">${cap?'Évolution du capital':'Résultat cumulé'}</h3>`+'<svg id="curve" role="img" aria-label="Courbe du résultat cumulé"></svg>':''}<p style="margin-top:10px">${gs.length?`Gain moyen <b class="win">${esc(money(sg/gs.length))}</b>. `:''}${ps.length?`Perte moyenne <b class="loss">${esc(money(-sp/ps.length))}</b>. `:''}${sp&&sg?`Pour 1 ${esc(rules.dev)} perdu, vous gagnez <b>${(sg/sp).toLocaleString('fr-FR',{maximumFractionDigits:2})} ${esc(rules.dev)}</b>.`:''}</p>`;
  const el=$('curve');if(!el)return;const W=el.clientWidth,H=260;if(!W)return;
  let s=cap;const y=[cap,...v.map(t=>s+=t.pnl)],lo=Math.min(...y),hi=Math.max(...y),Y=n=>18+(hi-n)/((hi-lo)||1)*(H-36),X=i=>4+i/(y.length-1)*(W-8);
  el.setAttribute('viewBox',`0 0 ${W} ${H}`);
  el.innerHTML=`<line x1="0" x2="${W}" y1="${Y(cap)}" y2="${Y(cap)}" stroke="var(--line)"/><polyline fill="none" stroke="var(--link)" stroke-width="3" stroke-linejoin="round" points="${y.map((n,i)=>X(i)+','+Y(n)).join(' ')}"/><circle cx="${X(y.length-1)}" cy="${Y(s)}" r="5" fill="var(--link)"/><text x="4" y="13" font-size="13" fill="var(--mute)">Plus haut ${esc((cap?plat:money)(hi))}</text><text x="4" y="${H-3}" font-size="13" fill="var(--mute)">Plus bas ${esc((cap?plat:money)(lo))}</text>`;
}
addEventListener('resize',()=>{if(!$('p-bilan').hidden)drawBilan()});
$('fCap').onsubmit=async e=>{
  e.preventDefault();const s=$('capital').value.trim(),n=num(s),dit=x=>{$('capP').className='mute';$('capP').textContent=x};
  if(s&&(n===null||n<0))return dit('Le capital doit être un nombre positif.');
  const r={...rules,capital:s?n:null};$('bCap').disabled=true;
  try{await B.enregistrerRegles(r);rules=r;$('capital').blur();showRules();draw()}catch{dit('Échec de l’enregistrement. Réessayez.')}finally{gate()}
};
function showRules(){$('r-sim').value=rules.sim;$('r-n').value=rules.n;$('r-win').value=rules.win;$('r-dev').value=rules.dev;if(document.activeElement!==$('capital'))$('capital').value=typeof rules.capital==='number'?String(rules.capital).replace('.',','):''}
$('bRules').onclick=async()=>{
  const c=(i,a,b,d)=>{const n=Math.round(num($(i).value)??d);return Math.max(a,Math.min(b,n))},r={sim:c('r-sim',30,95,60),n:c('r-n',1,100,5),win:c('r-win',1,100,55),dev:$('r-dev').value.trim()||'$',capital:rules.capital??null};
  try{await B.enregistrerRegles(r);rules=r;showRules();draw();$('rMsg').textContent='Règles enregistrées.'}catch{$('rMsg').textContent='Échec de l’enregistrement. Réessayez.'}
};
// Réglages de l'IA
const AIDE={gemini:'<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Créer une clé gratuite dans Google AI Studio</a>. Avec l’offre gratuite, Google peut utiliser vos images pour améliorer ses produits : masquez votre nom, votre solde et votre numéro de compte.',claude:'<a href="https://platform.claude.com" target="_blank" rel="noopener">Créer une clé dans la console Claude</a>. Il faut d’abord acheter du crédit par carte.'};
const choisie=()=>document.querySelector('[name=ia]:checked')?.value||'aucune',modeles={};
function voirChoix(){
  const f=choisie(),d=ia?.[f],on=!!NOM[f];$('ia-detail').hidden=$('ia-aide').hidden=$('ia-test').hidden=!on;$('ia-suppr').hidden=!d?.cle;$('ia-cle').value='';
  if(!on)return;$('ia-aide').innerHTML=AIDE[f];$('ia-etat').textContent=d?.cle?`Clé enregistrée : ${d.cle}. Laissez vide pour la garder.`:'Aucune clé enregistrée';listerModeles(f);
}
function listerModeles(f,garde=ia?.[f]?.modele){
  const l=modeles[f]||[],tous=l.some(m=>m.id===garde)||!garde?l:[{id:garde,nom:garde},...l];
  $('ia-modele').innerHTML=tous.map(m=>`<option value="${esc(m.id)}">${esc(m.nom)}</option>`).join('');if(garde)$('ia-modele').value=garde;
  $('ia-note').textContent=!modeles[f]?'Testez la clé pour voir tous les modèles.':f==='gemini'?'L’offre gratuite concerne les modèles Flash et Flash-Lite.':'';
}
function voirIA(){if(!ia)return;const r=$('ia-'+ia.fournisseur);if(r)r.checked=true;$('ia-limite').value=ia.limite;$('ia-usage').textContent=`${ia.utilise} utilisé${ia.utilise>1?'s':''} aujourd’hui. Une comparaison en demande 2 ou 3.`;voirChoix()}
document.querySelectorAll('[name=ia]').forEach(r=>r.onchange=()=>{voirChoix();$('ia-msg').textContent=''});
async function agirIA(texte,f){
  const b=['ia-save','ia-test','ia-suppr'];for(const i of b)$(i).disabled=true;$('ia-msg').textContent=texte;
  try{$('ia-msg').textContent=await f()}catch(x){$('ia-msg').textContent=ERR[x?.code]||'L’opération a échoué. Réessayez.'}
  finally{for(const i of b)$(i).disabled=!enLigne}
}
async function tester(f,cle){const v=$('ia-modele').value;modeles[f]=(await B.testerIA(f,cle)).modeles;listerModeles(f,v)}
$('ia-test').onclick=()=>agirIA('Test de la clé…',async()=>{const f=choisie();await tester(f,$('ia-cle').value.trim());return `La clé fonctionne : ${modeles[f].length} modèles disponibles.${$('ia-cle').value?' Pensez à enregistrer.':''}`});
$('ia-save').onclick=()=>agirIA('Enregistrement…',async()=>{
  const f=choisie(),cle=$('ia-cle').value.trim(),limite=Math.max(1,Math.min(1000,Math.round(num($('ia-limite').value)??60)));
  if(NOM[f]&&cle)await tester(f,cle);
  ia=await B.ia({fournisseur:f,limite,modele:$('ia-modele').value,cle:cle||undefined});voirIA();gate();return NOM[f]?`Enregistré. ${NOM[f]} servira pour vos comparaisons.`:'Enregistré. La comparaison est désactivée.'});
$('ia-suppr').onclick=()=>agirIA('Suppression…',async()=>{const f=choisie();ia=await B.supprimerCle(f);delete modeles[f];voirIA();gate();return `Clé ${NOM[f]} supprimée.`});
function draw(){
  const s=stats(closed());$('k1').textContent=closed().length;$('k2').textContent=s.rate===null?'–':s.rate+' %';$('k3').textContent=s.nv?money(s.sum):'–';$('k4').textContent=trades.length-closed().length;
  const ds=devises();if(!ds.some(x=>x[0]===cat))cat='';listerDevises();
  $('cats').hidden=!ds.length;$('cats').innerHTML=[['',trades.length],...ds].map(([d,n])=>`<button type="button" data-cat="${esc(d)}" aria-pressed="${d===cat}">${esc(d||'Toutes')} (${n})</button>`).join('');
  drawList();if(!$('p-bilan').hidden)drawBilan();gate();
}

// Brouillon : Android peut recharger la page pendant la prise de photo.
const brouillon=()=>{try{sessionStorage.setItem(CLE+'brouillon',JSON.stringify({f:Object.fromEntries(F.map(i=>[i,i==='date'&&!dateChoisie?null:$(i).value])),edit}))}catch{}};
$('f').addEventListener('input',brouillon);for(const i of['sens','actif','ut','autre'])$(i).addEventListener('change',brouillon);
function reprendre(){
  let d;try{d=JSON.parse(sessionStorage.getItem(CLE+'brouillon'))}catch{}
  if(!d?.f)return;if(d.edit){if(!trades.some(t=>t.id===d.edit))return;load(d.edit)}
  for(const i of F)if(d.f[i]!=null)poser(i,d.f[i]);
}

// Données : serveur Cloudflare, avec une copie locale pour consulter l'historique hors connexion.
async function charger(){
  const avant=uid;
  try{
    const {trades:t,regles:r,ia:i,moi:m}=await B.donnees();if(avant!==uid)return;ia=i;moi=m;uid=m.id;trades=t.map(x=>({...x,actif:classer(x.actif)}));if(r)rules={...rules,...r};enLigne=true;loaded=true;say('');
    try{localStorage.setItem(CLE+uid,JSON.stringify({trades,rules}));localStorage.setItem(CLE+'dernier',uid)}catch{}
  }catch(x){
    if(avant!==uid)return;if(x?.code==='session')return quitter();enLigne=false;
    if(!loaded)try{const c=JSON.parse(localStorage.getItem(CLE+uid));if(c){trades=c.trades;rules={...rules,...c.rules};loaded=true}}catch{}
    say(loaded?'Serveur injoignable. Vous consultez la dernière copie de vos trades.':'Impossible de charger vos trades. Vérifiez votre connexion Internet.');
  }
  if(!$('p-regl').contains(document.activeElement)){showRules();voirIA();voirMoi()}draw();
}
function accueil(){
  $('tete').hidden=$('bOut').hidden=true;$('vide').hidden=false;for(const x of ONGLETS)$('p-'+x).hidden=true;$('p-login').hidden=false;say('');modeEntree('entrer');
  B.etat().then(e=>{$('bMode').hidden=e.installe&&e.inscriptions==='fermees';inscr=e.inscriptions;if(!e.installe)modeEntree('installer')}).catch(x=>{$('inMsg').textContent=ERREUR[x?.code]||''});
}
async function ouvrir(id){
  uid=id;$('p-login').hidden=true;$('tete').hidden=$('bOut').hidden=false;$('vide').hidden=true;tab('trade');say('Chargement de votre historique…');await charger();reprendre();
}
function quitter(){
  try{for(const k of Object.keys(localStorage))if(k.startsWith(CLE))localStorage.removeItem(k);sessionStorage.removeItem(CLE+'brouillon')}catch{}
  uid=null;trades=[];rules={sim:60,n:5,win:55,dev:'$'};loaded=enLigne=false;ia=moi=null;$('ia-cle').value='';$('a-bloc').hidden=$('s-bloc').hidden=true;$('s-form').reset();$('s-msg').textContent='';$('a-liste').innerHTML=$('a-msg').textContent=$('a-code').textContent=$('c-msg').textContent='';$('c-form').reset();for(const k in modeles)delete modeles[k];clearForm();draw();accueil();
}
// Comptes
const ERREUR={identifiants:'Identifiant ou mot de passe incorrect.',mot_de_passe:'Le mot de passe actuel est incorrect.',essais:'Trop d’essais. Réessayez dans une heure.',configuration:'La clé du serveur est introuvable. Remettez CLE_SECRETE dans Cloudflare, avec sa valeur d’origine.',reseau:'Connexion impossible. Vérifiez votre accès Internet.',identifiant:'L’identifiant doit avoir 3 à 30 caractères : lettres sans accent, chiffres, point, tiret.',identifiant_pris:'Cet identifiant est déjà pris.',recuperation:'Cet identifiant n’est pas administrateur, ou le code est incorrect.',code_invitation:'Code d’invitation incorrect.',code_installation:'Code d’installation incorrect.',inscriptions_fermees:'La création de compte est fermée.',session:'Votre session a expiré. Reconnectez-vous.'};
const MIN=10,souci=(m,m2,nom)=>m.length<MIN?`Le mot de passe doit avoir au moins ${MIN} caractères.`:m.toLowerCase()===nom?'Le mot de passe doit être différent de l’identifiant.':m!==m2?'Les deux mots de passe sont différents.':'';
let entree='entrer',inscr='code';
function modeEntree(m){
  entree=m;const neuf=m!=='entrer',cs=m==='installer'||m==='recuperer';$('inMsg').textContent='';$('mdp').value=$('mdp2').value='';
  $('inT').textContent=m==='recuperer'?'Mot de passe oublié':m==='installer'?'Créer le compte administrateur':neuf?'Créer un compte':'Connexion';$('bIn').textContent=m==='recuperer'?'Changer le mot de passe':neuf?'Créer le compte':'Se connecter';
  $('mdp2L').hidden=!neuf;$('mdp').autocomplete=neuf?'new-password':'current-password';
  $('codeL').hidden=!(cs||neuf&&inscr==='code');$('code').value='';$('code').type=m==='recuperer'?'password':'text';$('codeT').textContent=m==='installer'?'Code d’installation':cs?'CLE_SECRETE':'Code d’invitation';
  $('inAide').hidden=!neuf;$('inAide').textContent=m==='recuperer'?'Utilisateur : demandez un mot de passe provisoire à l’administrateur. Administrateur : ajoutez d’abord un secret CLE_SECRETE dans Cloudflare (20 caractères minimum), puis saisissez-le ici.':m==='installer'?'C’est le premier compte de l’application. Il gère les autres utilisateurs.':'Chaque compte a son propre journal. Notez bien votre mot de passe : seul l’administrateur peut le réinitialiser.';
  $('bMode').textContent=neuf?'J’ai déjà un compte':'Créer un compte';$('bOubli').hidden=neuf;if(m==='installer')$('bMode').hidden=true;else if(neuf)$('bMode').hidden=false;
}
$('bMode').onclick=()=>{modeEntree(entree==='entrer'?'creer':'entrer');if(entree==='entrer')$('bMode').hidden=inscr==='fermees'};
$('bOubli').onclick=()=>modeEntree('recuperer');
$('login').onsubmit=async e=>{
  e.preventDefault();const nom=$('ident').value.trim().toLowerCase(),m=$('mdp').value,neuf=entree!=='entrer',s=neuf&&souci(m,$('mdp2').value,nom);
  if(s){$('inMsg').textContent=s;return}
  $('bIn').disabled=true;$('inMsg').textContent=neuf?'Un instant…':'Connexion…';
  try{const id=entree==='recuperer'?await B.recuperation(nom,m,$('code').value):neuf?await B.inscription(nom,m,$('code').value):await B.connexion(nom,m);$('login').reset();$('inMsg').textContent='';await ouvrir(id)}
  catch(x){$('inMsg').textContent=ERREUR[x?.code]||'Le serveur a rencontré une erreur. Réessayez.'}
  finally{$('bIn').disabled=false}
};
const mo=o=>o>=1e9?(o/1e9).toLocaleString('fr-FR',{maximumFractionDigits:1})+' Go':(o/1e6).toLocaleString('fr-FR',{maximumFractionDigits:1})+' Mo';
function voirMoi(){if(!moi)return;$('c-nom').textContent=$('c-user').value=moi.identifiant;$('c-prov').hidden=!moi.provisoire;$('c-del').hidden=moi.admin;$('c-esp').textContent=`Photos : ${mo(moi.octets)} sur ${mo(moi.limite)}`}
$('c-form').onsubmit=async e=>{
  e.preventDefault();const n=$('c-new').value,s=souci(n,$('c-new2').value,moi.identifiant);if(s){$('c-msg').textContent=s;return}
  $('c-save').disabled=true;$('c-msg').textContent='Changement…';
  try{await B.changerMotDePasse(moi.identifiant,$('c-old').value,n);$('c-form').reset();moi.provisoire=false;voirMoi();$('c-msg').textContent='Mot de passe changé. Vos autres appareils sont déconnectés.'}
  catch(x){$('c-msg').textContent=ERREUR[x?.code]||'Échec. Réessayez.'}finally{$('c-save').disabled=false}
};
const deuxFois=(b,t)=>{if(b.dataset.ok)return true;const a=b.textContent;b.dataset.ok=1;b.textContent=t;b.classList.add('loss');setTimeout(()=>{if(b.isConnected){delete b.dataset.ok;b.textContent=a;b.classList.remove('loss')}},6000);return false};
$('c-del').onclick=async()=>{
  if(!$('c-old').value){$('c-msg').textContent='Saisissez d’abord votre mot de passe actuel.';$('c-old').focus();return}
  if(!deuxFois($('c-del'),'Tout effacer définitivement'))return;$('c-msg').textContent='Suppression…';
  try{await B.supprimerMonCompte(moi.identifiant,$('c-old').value);quitter();$('inMsg').textContent='Votre compte et votre journal sont supprimés.'}catch(x){$('c-msg').textContent=ERREUR[x?.code]||'Échec. Réessayez.'}
};
// Administration
let comptes=[];
function voirInscriptions(r){$('a-mode').value=r.mode;$('a-code').textContent=r.code;$('a-codeB').hidden=r.mode!=='code'}
async function voirComptes(){
  $('a-bloc').hidden=$('s-bloc').hidden=!moi?.admin;if(!moi?.admin||!enLigne)return;
  try{const r=await B.comptes();comptes=r.comptes;voirStockage(r.stockage);voirInscriptions(r.inscriptions);
    $('a-liste').innerHTML=comptes.map(c=>`<li><span><b>${esc(c.identifiant)}</b>${c.admin?' (administrateur)':''}<br><span class="mute">Créé le ${esc(new Date(c.cree).toLocaleDateString('fr-FR'))} · ${c.trades} trade${c.trades>1?'s':''} · ${mo(c.octets)}</span></span>${c.admin?'':`<span class="row" style="margin:0"><button data-reinit="${esc(c.id)}">Réinitialiser le mot de passe</button><button data-suppr="${esc(c.id)}">Supprimer</button></span>`}</li>`).join('')}
  catch{$('a-msg').textContent='Impossible de charger les comptes.'}
}
// Stockage des photos (administrateur)
function voirStockage(s){
  const max=s.b2?10e9:1e9;$('s-etat').textContent=`${s.photos} photo${s.photos>1?'s':''} · ${mo(s.octets)} utilisés`;$('s-bar').style.width=Math.min(100,s.octets/max*100)+'%';
  $('s-lieu').textContent=s.b2?`Grandes photos : Backblaze, bucket « ${s.b2} » (10 Go gratuits).`:'Grandes photos : Cloudflare (1 Go gratuit). Connectez Backblaze pour passer à 10 Go.';
  $('s-lim').value=s.limiteMo;$('s-dep').hidden=!s.aDeplacer;$('s-dep').textContent=`Déplacer ${s.aDeplacer} photo${s.aDeplacer>1?'s':''} vers Backblaze`;$('s-ok').textContent=s.b2?'Remplacer la clé':'Connecter Backblaze';
}
const ERRST={b2_cle:'Backblaze refuse ces clés. Vérifiez keyID et applicationKey.',b2_bucket:'Cette clé doit être limitée à un seul bucket. Créez-en une nouvelle en choisissant votre bucket.',b2_droits:'Cette clé doit autoriser la lecture et l’écriture (Read and Write).',b2_autre:'Des photos sont déjà dans un autre bucket. Utilisez une clé de ce même bucket.',stockage_plein:'La limite de Backblaze est atteinte.',stockage:'Backblaze ne répond pas correctement. Réessayez plus tard.'};
async function agirST(texte,f){for(const i of['s-ok','s-dep','s-limB'])$(i).disabled=true;$('s-msg').textContent=texte;try{$('s-msg').textContent=await f()}catch(x){$('s-msg').textContent=ERRST[x?.code]||'Échec. Réessayez.'}finally{for(const i of['s-ok','s-dep','s-limB'])$(i).disabled=false}}
$('s-form').onsubmit=e=>{e.preventDefault();agirST('Essai de connexion à Backblaze…',async()=>{voirStockage(await B.connecterB2($('s-id').value,$('s-cle').value));$('s-form').reset();return 'Backblaze est connecté. Les nouvelles photos y seront enregistrées.'})};
$('s-dep').onclick=()=>agirST('Déplacement des photos…',async()=>{let s;do{s=await B.deplacerPhotos();voirStockage(s);$('s-msg').textContent=`Encore ${s.aDeplacer} à déplacer…`}while(s.aDeplacer);return 'Toutes les photos sont sur Backblaze.'});
$('s-limB').onclick=()=>agirST('Enregistrement…',async()=>{voirStockage(await B.limiteStockage(Math.max(10,Math.min(1e6,Math.round(num($('s-lim').value)??500)))));return 'Limite enregistrée.'});
const regler=async(mode,neuf)=>{try{voirInscriptions(await B.inscriptions(mode,neuf));$('a-msg').textContent='Enregistré.'}catch{$('a-msg').textContent='Échec. Réessayez.'}};
$('a-mode').onchange=()=>regler($('a-mode').value,false);$('a-renouv').onclick=()=>regler('code',true);
$('a-liste').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;const c=comptes.find(c=>c.id===(b.dataset.reinit||b.dataset.suppr));if(!c)return;
  if(b.dataset.reinit){
    if(!deuxFois(b,'Confirmer'))return;const l='abcdefghjkmnpqrstuvwxyz23456789ABC',o=crypto.getRandomValues(new Uint8Array(15)),p=[...o].map(x=>l[x&31]).join('').replace(/(.{5})(?=.)/g,'$1-');b.disabled=true;
    try{await B.reinitialiser(c.id,c.identifiant,p);$('a-msg').textContent=`Mot de passe provisoire de ${c.identifiant} : ${p} . Transmettez-le de façon privée, il ne sera plus affiché.`}catch{$('a-msg').textContent='Échec. Réessayez.'}b.disabled=false
  }else{
    if(!deuxFois(b,'Effacer son journal'))return;b.disabled=true;$('a-msg').textContent='Suppression…';
    try{await B.supprimerCompte(c.id);$('a-msg').textContent=`Le compte ${c.identifiant} est supprimé.`;await voirComptes()}catch{$('a-msg').textContent='Échec. Réessayez.';b.disabled=false}
  }
};
$('bOut').onclick=async()=>{await B.deconnexion().catch(()=>{});quitter()};
addEventListener('online',()=>uid&&charger());
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&uid&&!ctl&&!saving)charger()});
let inst;addEventListener('beforeinstallprompt',e=>{e.preventDefault();inst=e;$('bInst').hidden=false});
$('bInst').onclick=async()=>{$('bInst').hidden=true;await inst?.prompt()};
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
showRules();dater();gate();
(async()=>{
  try{const d=localStorage.getItem(CLE+'dernier');await ouvrir(d||(await B.donnees()).moi.id)}catch{accueil()}
})();
}
