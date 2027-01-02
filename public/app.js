{
const $=i=>document.getElementById(i), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const F=['actif','sens','ut','date','resu','pnl','risque','com'], RES={ouvert:'En cours',gagne:'Réussi',perdu:'Perdant',neutre:'Neutre'};
const B=window.Backend,imgMax=5,CLE='journal:',ONGLETS=['trader','trade','taille','histo','bilan','regl'],NOM={gemini:'Gemini',claude:'Claude'};
let ia=null,moi=null;
let enLigne=false,uid=null,trades=[],rejoues=[],loaded=false,rules={sim:60,n:5,win:55,dev:'$'},edit=null,photo=null,photoId=null,photo2=null,photo2Id=null,mouv=[],base=[],attente=[],envoi=false,vPhoto=null,vUrl='',prep=null,sig='',avis=null,shown=40,ctl=null,run=0,saving=false,prevUrl='';
const num=v=>{const n=parseFloat(String(v??'').replace(/[\s\u202f]/g,'').replace(',','.'));return Number.isFinite(n)?n:null};
const money=n=>(n>0?'+':n<0?'−':'')+Math.abs(n).toLocaleString('fr-FR',{maximumFractionDigits:2})+' '+rules.dev;
const cls=n=>n>0?'win':n<0?'loss':'';
const p2=n=>String(n).padStart(2,'0'), now=()=>{const d=new Date();return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`};
const day=s=>{const d=new Date(s);return isNaN(d)?'':d.toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'})};
// Un trade Réussi ou Perdant est définitif : ni modification, ni suppression.
const fige=t=>t?.resu==='gagne'||t?.resu==='perdu';
const closed=()=>trades.filter(t=>t.resu!=='ouvert');
// Les trades d'un compte MT5 de démonstration ne comptent pas dans l'argent gagné ou perdu, sauf demande dans le Bilan
let demoAussi=false;const aCompter=(demo=demoAussi)=>closed().filter(t=>demo||!t.mt5?.demo);
// vue : photo encore sur l'appareil, pas encore envoyée
const pic=(id,vue)=>vue?`<img src="${vue}" data-v alt="Graphique">`:id?`<img src="${esc(B.lien(id))}" data-p="${esc(id)}" alt="Graphique" loading="lazy">`:'<div></div>';
const quand=t=>t.fin||t.date,ERREURS=['Entré trop tôt','Entré trop tard','Contre la tendance','Trop de risque','Stop déplacé','Sorti trop tôt','Sans plan','Émotion'];
const mesErreurs=()=>rules.erreurs||ERREURS,mesConds=()=>rules.conditions||[];
const say=t=>{$('note').hidden=!t;$('noteT').textContent=t||''};
// Taux de réussite : les trades neutres ne comptent ni comme gagnés ni comme perdus.
// Chaque trade est classé par devise : « eurusd », « EUR-USD » et « EUR/USD » donnent la même catégorie.
const ALIAS={OR:'XAUUSD',GOLD:'XAUUSD',XAU:'XAUUSD',ARGENT:'XAGUSD',SILVER:'XAGUSD',XAG:'XAGUSD',BTC:'BTCUSD',BITCOIN:'BTCUSD',BTCUSDT:'BTCUSD',ETH:'ETHUSD',ETHEREUM:'ETHUSD',ETHUSDT:'ETHUSD'};
const CODES='EUR USD GBP JPY CHF AUD NZD CAD XAU XAG BTC ETH ZAR SGD HKD NOK SEK DKK PLN MXN TRY CNH XOF'.split(' '),COURANTES='EUR/USD GBP/USD USD/JPY USD/CHF AUD/USD NZD/USD USD/CAD EUR/GBP EUR/JPY GBP/JPY XAU/USD BTC/USD'.split(' '),PLUS={'XAU/USD':' (or)','XAG/USD':' (argent)','BTC/USD':' (bitcoin)'};
const classer=v=>{const s=String(v??'').trim().toUpperCase(),b=s.replace(/[^A-Z0-9]/g,''),k=ALIAS[b]||b||s;return k.length===6&&CODES.includes(k.slice(0,3))&&CODES.includes(k.slice(3))?k.slice(0,3)+'/'+k.slice(3):k};
let cat='';
const devises=(l=trades)=>{const n={};for(const t of l)n[t.actif]=(n[t.actif]||0)+1;return Object.entries(n).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))};
// Même liste dans Trader et dans Mes trades ; une devise nouvelle ne s'ajoute que dans Mes trades
function listerDevises(v=$('actif').value){remplirDevises('actif',v,true);$('autreL').hidden=v!=='autre'}
const listerV=(v=$('vActif').value)=>remplirDevises('vActif',v,false);
function remplirDevises(id,v,autre){
  const mes=devises().map(x=>x[0]);if(v&&v!=='autre'&&!mes.includes(v)&&!COURANTES.includes(v))mes.push(v);
  const o=x=>`<option value="${esc(x)}">${esc(x+(PLUS[x]||''))}</option>`,c=COURANTES.filter(x=>!mes.includes(x));
  $(id).innerHTML='<option value="">Choisir…</option>'+(mes.length?`<optgroup label="Vos devises">${mes.map(o).join('')}</optgroup>`:'')+(c.length?`<optgroup label="Courantes">${c.map(o).join('')}</optgroup>`:'')+(autre?'<option value="autre">Autre…</option>':'');
  $(id).value=v;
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

function tab(n){for(const x of ONGLETS){$('p-'+x).hidden=x!==n;$('t-'+x).setAttribute('aria-current',x===n)}if((n==='trader'||n==='taille')&&mt?.lie)chargerMt();if(n==='taille')voirTaille();if(n==='bilan')drawBilan();if(n==='regl'){voirNotif();voirIA();voirMoi();voirComptes()}}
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
async function shrink(file){const im=await decoder(file),g=await encoder(im,2560,1e6),petite=await encoder(im,1200,12e4);if(petite.type!==g.type)throw Error('image');return{grande:g,petite}}
function showPhoto(u){if(u)$('drop').classList.remove('on');$('prev').hidden=!u;$('dropT').hidden=!!u;$('bClr').hidden=!u;if(u)$('prev').src=u;else $('prev').removeAttribute('src');gate()}
let confirme=false;
const deconfirmer=()=>{if(!confirme)return;confirme=false;$('bSave').textContent=edit?'Enregistrer les changements':'Enregistrer le trade';$('fMsg').textContent=''};
for(const e of['input','change'])$('p-trade').addEventListener(e,deconfirmer);
// Dans Mes trades, l'avis préparé ne vaut plus si la photo, la devise, le sens ou l'unité changent
function oublier(photoAussi){deconfirmer();if(prep){prep.avis=prep.mes=null;if(photoAussi)prep.sig='';voirPrep()}}
function voirPrep(){
  const c=prep?.conditions;$('prepT').hidden=!prep;if(prep)$('prepT').textContent=`Préparé dans Trader.${c?` Conditions cochées : ${c.n-c.manque.length} sur ${c.n}.`:''}${prep.avis?` Avis : ${prep.avis.titre}.`:''}`;
}
// Mesures de MT5 sur la dernière bougie M30 clôturée, pour la devise et le sens choisis
function critMt5(){const s=$('vUt').value==='M30'&&mt?.connecte&&enLigne&&Date.now()-mtLe<9e4&&mt.etat?.symboles.find(s=>s.n===$('vActif').value);return s&&($('vSens').value==='achat'?s.ca:s.cv)||null}
const points=()=>rules.poids||Criteres.DEPART,echelleMes=()=>{const e=Criteres.echelle([...closed(),...rejoues].filter(t=>t.mes&&t.ut==='M30').map(t=>t.mes));return e.n>=Criteres.MIN_REF?e:null};
// L'avis et les conditions cochées partent au serveur : il les joint au trade ouvert ensuite dans MT5
let avisLe=0,avisT=0;
function noterAvis(){
  clearTimeout(avisT);avisT=setTimeout(()=>{
    const f=coches('conds'),c=mesConds(),actif=$('vActif').value;if(!uid||!enLigne||!mt?.lie||!actif||!(avis||f.length))return;
    B.noterAvis({actif,sens:$('vSens').value,avis,conditions:c.length?{n:c.length,manque:c.filter(x=>!f.includes(x))}:null,age:avis?Date.now()-avisLe:0}).catch(()=>{});
  },400);
}
function resetCmp(){run++;ctl?.abort();sig='';avis=null;$('res').hidden=true;$('res').innerHTML=''}
async function take(file){
  if(!file)return;
  try{const b=await shrink(file);oublier(true);photo=b;photoId=null;if(prevUrl)URL.revokeObjectURL(prevUrl);prevUrl=URL.createObjectURL(b.grande);showPhoto(prevUrl)}
  catch{$('fMsg').textContent=illisible(file)}
}
// Photo de l'onglet Trader
function voirV(u){if(u)$('vDrop').classList.remove('on');$('vPrev').hidden=$('vClr').hidden=!u;$('vDropT').hidden=!!u;if(u)$('vPrev').src=u;else $('vPrev').removeAttribute('src');gate()}
async function prendreV(file){
  if(!file)return;
  try{const b=await shrink(file);resetCmp();vPhoto=b;if(vUrl)URL.revokeObjectURL(vUrl);vUrl=URL.createObjectURL(b.grande);voirV(vUrl)}catch{$('cmpT').textContent=illisible(file)}
}
function viderTrader(){resetCmp();vPhoto=null;voirV('');puces('conds',mesConds(),[])}
// Sur ordinateur, « Prendre une photo » devient une capture d'écran chargée aussitôt
const ordi=!!navigator.mediaDevices?.getDisplayMedia&&matchMedia('(hover:hover) and (pointer:fine)').matches&&!/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const COLLER=/Mac/i.test(navigator.platform)?'Fenêtre introuvable ? Appuyez sur Contrôle + Commande + Maj + 4, entourez le graphique, puis revenez ici et faites Commande + V.':'Fenêtre introuvable ? Appuyez sur Windows + Maj + S, entourez le graphique, puis revenez ici et faites Ctrl + V.';
// Relié à MT5, le bouton demande la photo du graphique au programme MT5 : aucune fenêtre à choisir
const mtPhotoOk=()=>ordi&&enLigne&&!!mt?.connecte&&!!mt.etat?.photo;
const CAPTEURS=['vCamB','bCam','bCam2','phCap'];let captureEnCours=false;
function nomCapture(){if(ordi&&!captureEnCours)for(const i of CAPTEURS){const t=mtPhotoOk()?'Capturer MT5':'Capturer l’écran';if($(i).textContent!==t)$(i).textContent=t}}
const ERRPH={mt5_absent:'MT5 ne répond plus. Ouvrez-le sur votre ordinateur avec le programme actif.',mt5_symbole:'Cette devise n’est pas dans le paramètre Symboles du programme MT5.',mt5_ancien:'Installez le nouveau programme MT5, depuis Réglages.',session:'Votre session a expiré. Reconnectez-vous.',reseau:'Connexion coupée. Réessayez.'};
async function capturerMt(bouton,dire,charger,choix){
  const qui=uid;if(captureEnCours)return;if(!choix.ut||!choix.symbole&&!choix.devise)return dire('Choisissez d’abord la devise et l’unité de temps.');
  dire('');captureEnCours=true;for(const i of CAPTEURS)$(i).disabled=true;bouton.textContent='Photo en cours…';
  try{
    const{id}=await B.demanderPhotoMt5(choix),fin=Date.now()+50000;let r=null;
    while(Date.now()<fin){await new Promise(ok=>setTimeout(ok,1000));if(uid!==qui)return;try{r=await B.lirePhotoMt5(id)}catch(e){if(e?.code!=='reseau')throw e;continue}if(r instanceof Blob||r.etat==='erreur')break}
    if(r instanceof Blob)await charger(new File([r],'mt5.png',{type:'image/png'}));
    else dire(r?.etat==='erreur'?r.raison+'.':'MT5 n’a pas envoyé la photo. Vérifiez que le programme est actif, puis réessayez.');
  }catch(e){if(e?.code==='mt5_absent'&&mt)mt.connecte=false;dire(ERRPH[e?.code]||'La photo n’a pas abouti. Réessayez.')}
  finally{captureEnCours=false;for(const i of CAPTEURS)$(i).disabled=false;nomCapture()}
}
const choixTrade=()=>({devise:$('actif').value,ut:$('ut').value});
async function capturer(bouton,dire,charger,choix){
  if(mtPhotoOk())return capturerMt(bouton,dire,charger,choix);
  let flux;dire('');bouton.disabled=true;
  try{
    const o={video:{displaySurface:'window',cursor:'never',width:{max:3840},height:{max:2400}},audio:false,selfBrowserSurface:'exclude',monitorTypeSurfaces:'include',surfaceSwitching:'exclude'};
    // Garde le journal au premier plan après le choix de la fenêtre
    try{if(window.CaptureController?.prototype.setFocusBehavior){const c=new CaptureController();c.setFocusBehavior('no-focus-change');o.controller=c}}catch{}
    flux=await navigator.mediaDevices.getDisplayMedia(o);
    const v=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=flux;
    await Promise.race([new Promise((ok,non)=>{v.onloadeddata=ok;v.onerror=non;v.play().catch(()=>{})}),new Promise((_,non)=>setTimeout(()=>non(Error('image')),10000))]);
    // La première image peut encore montrer la fenêtre de choix du navigateur
    await new Promise(ok=>setTimeout(ok,500));
    const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;if(!c.width)throw Error('image');
    c.getContext('2d').drawImage(v,0,0);flux.getTracks().forEach(t=>t.stop());
    const b=await new Promise(ok=>c.toBlob(ok,'image/png'));if(!b)throw Error('image');
    await charger(new File([b],'capture.png',{type:'image/png'}));
  }catch(e){
    if(e?.name==='NotAllowedError'&&!/system/i.test(e.message))return dire(COLLER+(mt?.connecte&&!mt.etat?.photo?' Mieux : installez le nouveau programme MT5 (Réglages), et ce bouton prendra le graphique directement.':''));
    dire(e?.name==='NotAllowedError'||e?.name==='NotFoundError'||e?.name==='NotReadableError'?'Votre ordinateur bloque la capture d’écran. Sur Mac : Réglages Système, Confidentialité et sécurité, Enregistrement de l’écran, activez votre navigateur, puis relancez-le. Ou : '+COLLER:'La capture n’a pas abouti. '+COLLER);
  }finally{flux?.getTracks().forEach(t=>t.stop());bouton.disabled=false}
}
if(ordi){
  for(const i of CAPTEURS)$(i).textContent='Capturer l’écran';
  $('vDropT').querySelector('p').textContent='Capturez la fenêtre de votre graphique, choisissez une image, ou collez-la ici.';
  $('dropT').querySelector('p').firstChild.textContent='Obligatoire. Capturez la fenêtre de votre graphique, choisissez une image, ou collez-la ici.';
}
$('vCamB').onclick=()=>{if(ordi)return capturer($('vCamB'),t=>{$('cmpT').textContent=t;if(!t)gate()},prendreV,{devise:$('vActif').value,symbole:$('vActif').value?'':mtSym,ut:$('vUt').value});brouillon();$('vCam').click()};$('vPickB').onclick=()=>$('vPick').click();
for(const i of['vCam','vPick'])$(i).onchange=e=>{prendreV(e.target.files[0]);e.target.value=''};
$('vClr').onclick=()=>{resetCmp();vPhoto=null;voirV('')};
$('vDrop').ondragover=e=>{e.preventDefault();$('vDrop').classList.add('on')};$('vDrop').ondragleave=()=>$('vDrop').classList.remove('on');
$('vDrop').ondrop=e=>{e.preventDefault();$('vDrop').classList.remove('on');prendreV(e.dataTransfer.files[0])};
for(const i of['vSens','vActif','vUt'])$(i).addEventListener('change',()=>{
  const s=sig;resetCmp();sig=s;if(i!=='vUt')decocher();if(i==='vSens')voirMt();if(i==='vActif'){const x=mt?.etat?.symboles.find(x=>x.n===$('vActif').value);if(x&&!mtEnvoi&&x.s!==mtSym){mtSym=x.s;$('mtP').value='';mtDit='';$('mtS').innerHTML=''}voirMt();voirNews()}gate();
});
// Reprend tout dans Mes trades pour l'enregistrement
$('vGo').onclick=()=>{
  if((photo||edit||$('com').value.trim())&&!deuxFois($('vGo'),'Remplacer la saisie en cours'))return;
  clearForm();const f=coches('conds'),c=mesConds();prep={sig:vPhoto?sig:'',avis,mes:critMt5(),conditions:c.length?{n:c.length,manque:c.filter(x=>!f.includes(x))}:null};
  if(vPhoto){photo=vPhoto;if(prevUrl)URL.revokeObjectURL(prevUrl);prevUrl=URL.createObjectURL(photo.grande);showPhoto(prevUrl)}
  poser('actif',$('vActif').value);$('sens').value=$('vSens').value;$('ut').value=$('vUt').value;$('fMsg').textContent='';voirPrep();viderTrader();tab('trade');brouillon();gate();scrollTo(0,0);
};
const illisible=file=>/hei[cf]/i.test(file.type+' '+file.name)?'Ce navigateur ne lit pas le format HEIC. Utilisez une capture d’écran, ou enregistrez la photo en JPG.':'Cette image ne peut pas être lue. Essayez en JPG, PNG ou WebP.';
// Photo de sortie, liste de contrôle et erreurs
let prev2Url='';
function voirSortie(u){$('prev2').hidden=$('bClr2').hidden=!u;if(u)$('prev2').src=u;else $('prev2').removeAttribute('src')}
async function prendreSortie(file){
  if(!file)return;
  try{const b=await shrink(file);deconfirmer();photo2=b;photo2Id=null;if(prev2Url)URL.revokeObjectURL(prev2Url);prev2Url=URL.createObjectURL(b.grande);voirSortie(prev2Url)}catch{$('fMsg').textContent=illisible(file)}
}
$('bCam2').onclick=()=>ordi?capturer($('bCam2'),t=>$('fMsg').textContent=t,prendreSortie,choixTrade()):$('cam2').click();$('bPick2').onclick=()=>$('pick2').click();
for(const i of['cam2','pick2'])$(i).onchange=e=>{prendreSortie(e.target.files[0]);e.target.value=''};
$('bClr2').onclick=()=>{deconfirmer();photo2=photo2Id=null;voirSortie('')};
const coches=i=>[...$(i).querySelectorAll('input:checked')].map(x=>x.value);
function puces(i,l,deja){$(i).lastElementChild.innerHTML=l.map(x=>`<label><input type="checkbox" value="${esc(x)}"${deja.includes(x)?' checked':''}><span>${esc(x)}</span></label>`).join('')}
function voirCloture(){
  const o=$('resu').value==='ouvert';$('cloture').hidden=o;$('finL').hidden=!edit;$('risqueL').hidden=!!edit&&trades.find(t=>t.id===edit)?.mt5?.risque>0;$('conds').hidden=!mesConds().length;
  if(!o&&edit&&!$('fin').value)$('fin').value=now().slice(0,10);
}
// Reprend les listes des réglages en gardant ce qui est déjà coché
function voirListes(c=coches('conds'),e=coches('errs')){puces('conds',mesConds(),c);puces('errs',[...new Set([...mesErreurs(),...e])],e);voirCloture()}
$('resu').addEventListener('change',voirCloture);
$('bCam').onclick=()=>{if(ordi)return capturer($('bCam'),t=>$('fMsg').textContent=t,take,choixTrade());brouillon();$('cam').click()};$('bPick').onclick=()=>$('pick').click();
for(const i of['cam','pick'])$(i).onchange=e=>{take(e.target.files[0]);e.target.value=''};
$('bClr').onclick=()=>{oublier(true);photo=photoId=null;showPhoto('')};
addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));if(f&&$('phot').open){e.preventDefault();montrerPhoto(f)}else if(f&&!$('p-trade').hidden){e.preventDefault();take(f)}else if(f&&!$('p-trader').hidden){e.preventDefault();prendreV(f)}});
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('on')};$('drop').ondragleave=()=>$('drop').classList.remove('on');
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('on');take(e.dataTransfer.files[0])};
for(const i of['sens','actif','ut'])$(i).addEventListener('change',()=>{$('autreL').hidden=$('actif').value!=='autre';if(i==='actif'&&$('actif').value==='autre')$('autre').focus();oublier(false);gate()});
$('autre').addEventListener('change',finirAutre);

// Comparaison
function gate(){
  const has=!!vPhoto&&!!$('vActif').value&&!!$('vUt').value;$('vGo').disabled=!loaded||!(vPhoto||$('vActif').value);$('bCmp').disabled=!(has&&enLigne&&loaded&&NOM[ia?.fournisseur])||!!ctl;$('bSave').disabled=!loaded||saving||(!enLigne&&!!edit);for(const i of['bRules','bCap','bMv','d-ok','n-ok','ia-save','ia-test'])$(i).disabled=!enLigne||!loaded;
  if(!ctl&&!avis)$('cmpT').textContent=!enLigne?(loaded?'Hors ligne : la comparaison demande une connexion. Vous pouvez enregistrer dans Mes trades, le trade partira au retour d’Internet.':'Connexion Internet nécessaire.'):!NOM[ia?.fournisseur]?'Pour comparer, choisissez une IA dans l’onglet Réglages.':!has?(vPhoto?($('vUt').value?'Choisissez la devise pour lancer la comparaison.':'Choisissez l’unité de temps pour lancer la comparaison.'):'Ajoutez une photo, puis choisissez la devise.'):NOM[ia.fournisseur]+' cherche les trades semblables sans connaître leur résultat.';
}
const ERR={limite:'La limite d’appels du jour est atteinte. Vous pouvez la changer dans Réglages.',quota:'Quota Gemini atteint. Réessayez dans une minute ; si le message revient, attendez demain ou choisissez un modèle Flash-Lite dans Réglages.',modele:'Ce modèle n’est pas disponible. Testez la clé dans Réglages, puis choisissez-en un autre.',pays:'Google refuse la demande depuis la région du serveur. Réessayez plus tard ou choisissez Claude.',ia_absente:'Choisissez une IA dans Réglages.',cle_absente:'Ajoutez une clé API dans Réglages.',occupe:'Les serveurs de l’IA sont surchargés, ce n’est pas votre clé. Réessayez plus tard ou choisissez un autre modèle dans Réglages.',credits:'Votre crédit API Claude est épuisé. Rechargez-le dans la console Claude.',cle:'La clé API est refusée. Vérifiez-la dans Réglages.',photo_absente:'Une ancienne photo est introuvable dans le stockage.',session:'Votre session a expiré. Reconnectez-vous.',reseau:'Connexion impossible. Vérifiez votre accès Internet.',image:'Cette image ne peut pas être lue. Essayez une autre photo.',refus:'L’IA n’a pas pu traiter cette image.',arret:'Comparaison arrêtée.'};
async function describeMissing(signal){
  const a=[];
  for(const t of closed().filter(t=>t.photo&&!t.sig&&t.id!==edit&&t.sens===$('vSens').value&&t.actif===$('vActif').value&&t.ut===$('vUt').value).slice(0,imgMax))a.push([t,t.photo]);
  if(!a.length)return;
  const out=(await B.analyse('decrire',a.map(x=>x[1]),[],signal)).descriptions;
  if(!Array.isArray(out)||out.length!==a.length)return;
  for(let i=0;i<a.length;i++){const s=String(out[i]).slice(0,700);a[i][0].sig=s;await B.signer(a[i][0].id,s)}
}
$('bStop').onclick=()=>ctl?.abort();
$('bCmp').onclick=async()=>{
  resetCmp();const me=++run,c=ctl=new AbortController(),sens=$('vSens').value,act=$('vActif').value,ut=$('vUt').value;
  gate();$('bStop').hidden=false;const st=t=>{if(me===run)$('cmpT').textContent=t};
  try{
    st('Lecture du graphique…');
    if(mt?.lie)await chargerMt();
    const img=vPhoto.petite,mes=critMt5(),ech=mes&&echelleMes(); // l'IA reçoit la petite copie, plus rapide
    await describeMissing(c.signal);
    const cand=[...closed(),...rejoues].sort((x,y)=>String(y.date).localeCompare(x.date)).filter(t=>t.sig&&t.sens===sens&&t.actif===act&&t.ut===ut&&t.id!==edit).slice(0,150);
    st(`Recherche parmi ${cand.length} trade${cand.length>1?'s':''} ${act} ${ut} à ${sens==='achat'?'l’achat':'la vente'}…`);
    const r=await B.analyse('chercher',[img],cand.map(t=>t.sig),c.signal);
    if(me!==run)return;
    if(!r||r.lisible===false)throw{code:'illisible'};
    sig=String(r.description||'').slice(0,700);
    const seen=new Set();let m=(Array.isArray(r.semblables)?r.semblables:[]).filter(x=>x&&Number.isInteger(x.i)&&cand[x.i]&&Number.isFinite(+x.score)&&!seen.has(x.i)&&seen.add(x.i))
      .map(x=>({t:cand[x.i],ia:Math.max(0,Math.min(100,Math.round(+x.score))),m:ech&&cand[x.i].mes?Criteres.noter(ech,mes,cand[x.i].mes,points()):null}));
    // Note finale : photos 40 points et mesures de MT5 60 points ; sans mesures, les photos seules
    const finir=()=>{for(const x of m)x.s=x.non?0:Math.round(x.m===null?x.ia:(x.ia*(100-Criteres.PART)+x.m*Criteres.PART)/100);m.sort((a,b)=>b.s-a.s)};finir();
    // Deuxième regard, image contre image, sur les plus proches
    // 16 photos au plus, par lots, deux lots à la fois
    const top=m.filter(x=>x.t.photo).slice(0,16),lots=[];for(let d=0;d<top.length;d+=imgMax-1)lots.push(top.slice(d,d+imgMax-1));
    for(let d=0,vues=0;d<lots.length;d+=2){
      const deux=lots.slice(d,d+2);vues+=deux.flat().length;st(`Vérification visuelle des plus proches, ${vues} sur ${top.length}…`);
      const rep=await Promise.allSettled(deux.map(lot=>B.analyse('verifier',[img,...lot.map(x=>x.t.photo)],[],c.signal))),rates=rep.filter(x=>x.status==='rejected');
      for(const x of rates)if(x.reason?.code==='arret')throw x.reason;
      if(!d&&rates.length===rep.length)throw rates[0].reason; // un lot vérifié suffit pour un avis
      rep.forEach((x,n)=>{const v=x.value?.comparaisons;if(Array.isArray(v))for(const y of v){const z=deux[n][y?.n-1];const n2=z&&z.m!==null&&Number.isFinite(+y.scoreMt5)?+y.scoreMt5:+y?.score;if(z&&Number.isFinite(n2)){z.ia=Math.max(0,Math.min(100,Math.round(n2)));z.non=!n2}}});
      if(rates.length)break;
    }
    if(me!==run)return;
    finir();verdict(m,cand);avisLe=Date.now();noterAvis();$('res').insertAdjacentHTML('beforeend',`<p class="mute" id="mesT">${esc(direMesures(mes,m.some(x=>x.m!==null),!m.length))}</p>`);st('Comparaison terminée.'+(r.secours?` Votre modèle était indisponible : ${r.secours} l’a remplacé.`:''));
  }catch(e){if(me===run)st(e?.code==='illisible'?'L’IA ne reconnaît pas de graphique lisible. Reprenez la photo de face, sans reflet.':ERR[e?.code]||'La comparaison a échoué. Réessayez.')}
  finally{if(ctl===c){ctl=null;$('bStop').hidden=true;const t=$('cmpT').textContent;gate();$('cmpT').textContent=t}}
};
const N1=(x,d=1)=>x.toLocaleString('fr-FR',{maximumFractionDigits:d});
// Trades du Rejeu sans mesures : au-delà de 5 %, le bouton de Réglages les complète. Quelques-uns peuvent sortir de la période relue
const sansMesures=()=>rejoues.filter(t=>!t.mes).length,aMesurer=()=>sansMesures()>rejoues.length*.05;
function pourquoiPhotos(){
  const n=[...closed(),...rejoues].filter(t=>t.mes&&t.ut==='M30').length,r=mt?.rejeu;
  return` Seules les photos ont compté : ${n>=Criteres.MIN_REF?'les trades trouvés n’ont pas ces mesures.':n?`${n} trade${n>1?'s':''} avec ces mesures pour l’instant, il en faut ${Criteres.MIN_REF}.`:'aucun ancien trade n’a encore ces mesures.'} ${REJ(r)?'Le Rejeu est en cours : elles s’ajouteront toutes seules.':aMesurer()?'Dans Réglages, cliquez sur « Ajouter les mesures des critères ».':n<Criteres.MIN_REF?'Un Rejeu plus long, dans Réglages, en ajoutera.':''}`;
}
function direMesures(m,servi,vide){
  if(!m)return'Ressemblance jugée sur les photos seules. Avec MT5 ouvert et un graphique M30, le journal compare aussi cinq mesures exactes.';
  const[f,t,,s,e]=m;return`MT5, dernière bougie M30 clôturée : pente H4 de ${N1(f)} ATR (${f>=.25?'hausse':f<=-.25?'baisse':'presque plate'}), bougie de ${N1(t)} ATR, stop à ${N1(s)} ATR, ${e===null?'espace libre inconnu':e>=9?'chemin libre devant le prix':e<1?`un niveau H4 se trouve avant l’objectif (espace ${N1(e)})`:`niveau H4 le plus proche à ${N1(e)} fois l’objectif`}.${servi?' Ces mesures comptent pour 60 points sur 100.':vide?' L’IA n’a trouvé aucun ancien trade semblable : ces mesures n’ont donc rien eu à comparer.':pourquoiPhotos()}`;
}
// Vrai taux de réussite possible pour g réussis sur n (intervalle de Wilson, 5 % de risque de chaque côté)
function fourchette(g,n){const z=1.645,p=g/n,d=1+z*z/n,c=(p+z*z/2/n)/d,h=z*Math.sqrt(p*(1-p)/n+z*z/4/n/n)/d;return[Math.max(0,c-h)*100,Math.min(1,c+h)*100]}
// Résultat en fois le risque. Le Rejeu ne connaît ni swap ni glissement : on retire des frais estimés. Un vrai trade MT5 les contient déjà.
const fraisR=()=>(rules.frais??5)/100,enR=t=>typeof t.rejeu?.r==='number'?t.rejeu.r-fraisR():(t.mt5?.risque||t.risque)>0&&typeof t.pnl==='number'?t.pnl/(t.mt5?.risque||t.risque):null;
// Taux à dépasser pour gagner de l'argent, d'après la taille moyenne des gains et des pertes. En fois le risque si possible, sinon en argent
function seuilRentable(groupe){
  const m=a=>a.reduce((x,y)=>x+y,0)/a.length,prix=t=>typeof t.pnl==='number'?t.pnl:null;
  if(rules.auto!==false)for(const[l,de]of[[groupe,'groupe'],[[...closed(),...rejoues],'tous']])for(const f of[enR,prix]){
    const v=(resu,s)=>l.filter(t=>t.resu===resu).map(f).filter(x=>x!==null).map(x=>Math.max(0,x*s)),g=v('gagne',1),p=v('perdu',-1);
    if(g.length>4&&p.length>4&&m(p)>0)return{v:Math.max(1,Math.min(99,m(p)/(m(p)+m(g))*100)),de,r:f===enR}
  }
  return{v:rules.win,de:'regle'};
}
function verdict(m,cand){
  const total=cand.length,tous=stats(cand),se=seuilRentable(cand),seuil=Math.round(se.v+1e-6),k=m.filter(x=>x.s>=rules.sim),s=stats(k.map(x=>x.t)),ctx=`${$('vActif').value} ${$('vUt').value} à ${$('vSens').value==='achat'?'l’achat':'la vente'}`,[bas,haut]=s.n?fourchette(s.g,s.n):[0,100];let c='',h,p;
  
  // Total après frais, en fois le risque quand tous les trades semblables le permettent
  const lr=k.filter(x=>x.t.resu!=='neutre').map(x=>enR(x.t)),totR=lr.length&&lr.every(x=>x!==null)?lr.reduce((x,y)=>x+y,0):null;
  if(s.n<rules.n){h='Pas assez d’historique';p=s.n?`Il faut au moins ${rules.n} trades semblables clôturés pour décider. Aucune décision ne peut s’appuyer sur ces données.`:total?`Aucun trade semblable parmi vos ${total} trade${total>1?'s':''} ${ctx}.`:`Aucun trade ${ctx} clôturé à comparer.`}
  else if(bas>se.v&&(totR!==null?totR>0:!s.nv||s.sum>0)){c='ok';h='Conforme à vos règles';p='L’écart est assez net pour ne pas être un simple hasard. Entrée possible si votre plan est respecté, avec votre stop et votre risque.'}
  else if(haut<se.v){c='no';h='À éviter selon vos règles';p=`Même avec la marge d’erreur, le taux de réussite reste sous les ${seuil} % nécessaires.`}
  else{h='Pas concluant';p=bas>se.v?'Le taux est bon, mais ces trades ne vous ont pas rapporté au total.':'Ces trades ne permettent pas de trancher : le résultat peut venir du hasard. Appuyez-vous sur votre plan, pas sur cet avis.'}
  const rj=k.filter(x=>x.t.rejeu&&x.t.resu!=='neutre').length;avis={titre:h,n:s.n,taux:s.rate};
  const ligne=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`;
  const chif=s.n?`<dl class="chif">${ligne('Trades semblables',`${s.n}${rj?`, dont ${rj} du Rejeu`:''}`)}${ligne('Réussis',`${s.g} sur ${s.n}, soit ${s.rate} %`)}${ligne('Taux nécessaire',seuil+' %')}${ligne('Vrai taux probable',`${Math.round(bas)} à ${Math.round(haut)} %`)}${totR!==null?ligne('Résultat cumulé',(totR>0?'+':totR<0?'−':'')+Math.abs(totR).toLocaleString('fr-FR',{maximumFractionDigits:1})+' fois le risque'):s.nv?ligne('Résultat cumulé',esc(money(s.sum))):''}${tous.n>s.n?ligne(`Tous vos trades ${esc(ctx)}`,`${tous.rate} % sur ${tous.n}`):''}</dl>`:'';
  const origine=!s.n?'':se.de==='regle'?'Le taux nécessaire est votre réglage. ':`Le taux nécessaire vient de vos gains et pertes moyens${se.de==='tous'?', tous trades confondus':''}${se.r?', en fois le risque':''}${rj&&fraisR()?`, avec ${(rules.frais??5).toLocaleString('fr-FR')} % de frais sur ceux du Rejeu`:''}. `;
  $('res').innerHTML=`<div id="verdict" class="${c}"><b>${h}</b><p>${esc(p)}</p>${chif}</div><p class="mute" style="margin-top:10px">${origine}Un résultat passé ne garantit pas le suivant. La décision vous revient.</p>`;
  $('res').hidden=false;
}

// Enregistrement
// Même trade déjà noté par MT5 : on le dit avant d'enregistrer, et on montre les doublons déjà présents
let dblChoix=null,dblVu='';
const heureDe=t=>{const[j,h]=t.date.split('T');return`le ${j.split('-').reverse().slice(0,2).join('/')}${h&&h!=='00:00'?' à '+h:''}`};
$('dblR').onclick=()=>{dblChoix={id:dblVu,distinct:false};$('f').requestSubmit()};$('dblN').onclick=()=>{dblChoix={id:dblVu,distinct:true};$('f').requestSubmit()};
function voirDoublons(){
  const l=voirRejoues?[]:Criteres.doublons(trades.filter(t=>!t.attente)).slice(0,5);$('dbls').hidden=!l.length;
  $('dbls').innerHTML=l.map(([a,b])=>`<div data-a="${a.id}" data-b="${b.id}"><b>Doublon possible : ${esc(a.actif)}, ${a.sens}</b><p>Noté par MT5 ${heureDe(a)}, et saisi à la main ${heureDe(b)}. Si c’est le même trade, il compte deux fois.</p><div class="row"><button type="button" data-un>Réunir en un seul trade</button><button type="button" data-deux>Ce sont deux trades</button></div><p class="mute" role="status"></p></div>`).join('');
}
$('dbls').onclick=async e=>{
  const b=e.target.closest('button'),d=b?.closest('[data-a]');if(!d||b.disabled)return;const deux='deux'in b.dataset;if(!deux&&!deuxFois(b,'Confirmer : réunir'))return;
  for(const x of d.querySelectorAll('button'))x.disabled=true;
  try{await B.reunir(d.dataset.a,d.dataset.b,deux);if(edit===d.dataset.b)clearForm();await charger()}catch{for(const x of d.querySelectorAll('button'))x.disabled=false;d.querySelector('[role=status]').textContent='Échec. Vérifiez votre connexion, puis réessayez.'}
};
function clearForm(){dblChoix=null;$('dbl').hidden=true;edit=null;$('f').reset();dater();$('autreL').hidden=true;deconfirmer();prep=null;voirPrep();photo=photoId=photo2=photo2Id=null;showPhoto('');voirSortie('');voirListes(undefined,[]);$('fT').textContent='Nouveau trade';$('bSave').textContent='Enregistrer le trade';$('bCancel').hidden=true;try{sessionStorage.removeItem(CLE+'brouillon')}catch{}}
$('bCancel').onclick=()=>{clearForm();$('fMsg').textContent=''};
$('f').onsubmit=async e=>{
  e.preventDefault();if(saving||!loaded||(!enLigne&&edit))return;
  // Seul un ancien trade déjà sans photo peut être modifié sans en ajouter une
  if(!photo&&!photoId&&!(edit&&!trades.find(t=>t.id===edit)?.photo)){$('fMsg').textContent='Ajoutez la photo du graphique : elle est obligatoire pour enregistrer.';$('drop').classList.add('on');$('drop').scrollIntoView({block:'center'});return}
  finirAutre();if($('actif').value==='autre'){$('fMsg').textContent='Indiquez le nom de la devise.';$('autre').focus();return}
  const v=Object.fromEntries(F.map(i=>[i,$(i).value.trim()])),msg=$('fMsg');
  for(const i of['pnl','risque']){const n=num(v[i]);if(v[i]&&n===null){msg.textContent='Vérifiez les montants : un champ ne contient pas un nombre.';$(i).focus();return}v[i]=n}
  if(v.risque!==null&&v.risque<=0){msg.textContent='La somme risquée doit être plus grande que zéro. Laissez la case vide si vous ne la connaissez pas.';$('risque').focus();return}
  if(v.resu==='ouvert')v.pnl=null;else if(v.pnl!==null)v.pnl=v.resu==='perdu'?-Math.abs(v.pnl):v.resu==='gagne'?Math.abs(v.pnl):v.pnl;
  if(edit&&fige(trades.find(t=>t.id===edit))){clearForm();msg.textContent='Ce trade est déjà clôturé : il ne peut plus être modifié.';return}
  if(fige(v)&&!v.pnl){msg.textContent=`Indiquez le montant ${v.resu==='gagne'?'gagné':'perdu'} : il ne pourra plus être ajouté ensuite.`;$('pnl').focus();return}
  const vieux=edit&&trades.find(t=>t.id===edit),auj=now().slice(0,10),jour=dateChoisie&&v.date||auj,dateDe=(j,avant)=>avant?.slice(0,10)===j?avant:j===auj?now():j+'T00:00';
  v.date=dateDe(jour,vieux?.date);v.fin=v.resu!=='ouvert'&&edit&&$('fin').value?dateDe($('fin').value,vieux?.fin):null;
  if(v.fin&&v.fin.slice(0,10)<v.date.slice(0,10)){msg.textContent='La date de clôture est avant la date du trade.';$('fin').focus();return}
  // Nouveau trade : MT5 l'a peut-être déjà noté
  if(!edit){
    if(enLigne&&mt?.lie){saving=true;gate();try{await chargerMt();await charger()}catch{}finally{saving=false;gate()}}
    const eux=new Set(Criteres.doublons(trades.filter(t=>!t.attente)).map(x=>x[0].id)),d=Criteres.doublons([...trades.filter(t=>t.mt5&&!eux.has(t.id)),{...v,id:'neuf'}])[0]?.[0];
    if(d&&dblChoix?.id!==d.id){dblVu=d.id;$('dblT').textContent=`${d.actif}, ${d.sens}, ${heureDe(d)}. Rien n’a été ajouté pour le moment.`;$('dbl').hidden=false;msg.textContent='';$('dbl').scrollIntoView({block:'center'});return}
    if(!d)dblChoix=null;$('dbl').hidden=true;
  }
  const direct=!edit&&jour===auj&&!(dblChoix&&!dblChoix.distinct),lim=direct&&v.resu==='ouvert'&&limites().find(l=>l.perte>=l.max),raisons=[];
  if(lim)raisons.push(`Votre limite de perte ${lim.nom} est atteinte.`);
  const pres=direct&&v.resu==='ouvert'?bientot(v.actif)[0]:null;if(pres)raisons.push(`Annonce importante ${pres.devise} à ${gmt(pres.heure)} : votre plan dit d’attendre.`);
  if(fige(v))raisons.push('Vérifiez bien : une fois enregistré, ce trade ne pourra plus être modifié ni supprimé.');
  if(raisons.length&&!confirme){confirme=true;$('bSave').textContent=fige(v)?`Confirmer : ${RES[v.resu]} ${money(v.pnl)}`:'Enregistrer quand même';msg.textContent=raisons.join(' ');return}
  confirme=false;saving=true;gate();msg.textContent='Enregistrement…';
  const id=photo?null:photoId,same=vieux&&!photo&&vieux.photo===id,ouvert=v.resu==='ouvert';
  const anciens=Object.fromEntries(['strat','entree','sl','tp'].filter(k=>vieux?.[k]!=null).map(k=>[k,vieux[k]])); // champs retirés, gardés s'ils existent
  const doc={...anciens,...v,photo:id||null,photo2:ouvert||photo2?null:photo2Id,erreurs:ouvert?[]:coches('errs'),conditions:edit?vieux?.conditions||null:prep?.conditions||null,sig:prep?.sig||(same?vieux.sig||'':''),avis:prep?.avis||(same?vieux.avis||null:null),mes:prep?.mes||(same?vieux.mes:null)||undefined};
  const a={id:edit||crypto.randomUUID(),compte:uid,cree:Date.now(),doc,photo,photo2:ouvert?null:photo2},neuf=!edit;
  // Sans réponse du serveur, un nouveau trade reste sur l'appareil et partira plus tard
  const garder=async()=>{await Attente.mettre(a);navigator.storage?.persist?.().catch(()=>{});clearForm();await lireAttente();draw();msg.textContent='Trade gardé sur cet appareil. Il partira au retour d’Internet.'};
  try{
    if(!enLigne)await garder();
    else{
      try{await pousser(a)}catch(x){if(x?.code!=='reseau'||!neuf)throw x;enLigne=false;await garder();return}
      for(const k of['photo','photo2'])if(vieux?.[k]&&doc[k]!==vieux[k])B.supprimerPhoto(vieux[k]).catch(()=>{});
      const choix=dblChoix;let fait='Trade enregistré.';if(choix)try{await B.reunir(choix.id,a.id,choix.distinct);if(!choix.distinct)fait='Votre saisie a été ajoutée au trade de MT5.'}catch{fait='Trade enregistré, mais pas encore réuni avec celui de MT5 : faites-le dans l’Historique.'}
      clearForm();msg.textContent=fait;await charger();
    }
  }catch(x){
    // Après une coupure, le serveur a peut-être tout reçu : on n'efface alors aucune photo
    if(x?.code&&x.code!=='reseau')for(const k of['photo','photo2'])if(a[k]&&doc[k])B.supprimerPhoto(doc[k]).catch(()=>{});
    msg.textContent=ENVOI[x?.code]||(x?.code?'Le trade n’a pas été enregistré. Vérifiez votre connexion, puis réessayez.':'Le trade n’a pas pu être gardé sur cet appareil. Notez-le et réessayez avec Internet.');
  }finally{saving=false;gate()}
};
const ENVOI={verrouille:'Ce trade est déjà clôturé : il ne peut plus être modifié.',photos_jour:'Vous avez atteint la limite de 100 photos par jour.',quota_compte:'Votre espace photos est plein. Demandez à l’administrateur de l’augmenter.',stockage_plein:'Le stockage de l’application est plein. Prévenez l’administrateur.',stockage:'Le stockage des photos ne répond pas. Réessayez plus tard.',session:'Votre session a expiré. Reconnectez-vous.'};
// Envoie les photos puis le trade. noter garde l'avancement d'un trade en attente.
async function pousser(a,noter){
  for(const k of['photo','photo2'])if(a[k]&&!a.doc[k]){if(uid!==a.compte)throw{code:'session'};a.doc[k]=await B.envoyerPhoto(a[k],a.compte);await noter?.()}
  if(uid!==a.compte)throw{code:'session'};await B.enregistrer(a.id,a.doc,a.compte);
}
// Trades en attente sur l'appareil
const vues=new Map();
const vueDe=(a,k)=>{if(!a[k])return'';const c=a.id+k;if(!vues.has(c))vues.set(c,URL.createObjectURL(a[k].grande));return vues.get(c)};
async function lireAttente(){
  const qui=uid;let l=[];try{l=await Attente.liste(qui)}catch{}if(uid!==qui)return;
  attente=l;for(const[c,u]of vues)if(!l.some(a=>c.startsWith(a.id))){URL.revokeObjectURL(u);vues.delete(c)}
  // Les trades rejoués servent à la comparaison, jamais au Bilan ni au capital
  rejoues=base.filter(t=>t.rejeu);
  trades=[...l.filter(a=>!base.some(t=>t.id===a.id)).map(a=>({...a.doc,id:a.id,attente:true,erreur:a.erreur,vue:vueDe(a,'photo'),vue2:vueDe(a,'photo2')})),...base.filter(t=>!t.rejeu)].sort((x,y)=>String(y.date).localeCompare(x.date));
}
async function envoyer(){
  if(envoi||!enLigne||!attente.length)return;envoi=true;const qui=uid;let n=0;
  const faire=async()=>{for(const a of await Attente.liste(qui)){
    if(uid!==qui)return;
    try{if(!base.some(t=>t.id===a.id))await pousser(a,()=>Attente.mettre(a))}
    catch(x){if(['reseau','session'].includes(x?.code))return;if(x?.code!=='verrouille'){a.erreur=x?.code||'inconnu';await Attente.mettre(a);continue}}
    await Attente.oter(a.id);n++;
  }};
  // Un seul onglet envoie à la fois
  try{if(navigator.locks)await navigator.locks.request('journal-envoi',{ifAvailable:true},v=>v&&faire());else await faire()}catch{}finally{envoi=false}
  if(uid!==qui)return;if(n)await charger();else{await lireAttente();draw()}
}
setInterval(()=>{if(attente.length&&uid&&!document.hidden&&!ctl&&!saving&&!envoi)charger()},60000);
function load(id){
  const t=trades.find(t=>t.id===id);if(!t||fige(t)||t.attente)return;clearForm();edit=id;
  for(const i of F)poser(i,i==='pnl'&&typeof t.pnl==='number'?String(t.resu==='perdu'?Math.abs(t.pnl):t.pnl):i==='risque'&&t.risque?String(t.risque).replace('.',','):t[i]??'');
  photoId=t.photo||null;showPhoto(photoId?B.lien(photoId):'');photo2Id=t.photo2||null;voirSortie(photo2Id?B.lien(photo2Id):'');$('fin').value=t.resu==='ouvert'?'':quand(t).slice(0,10);voirListes(undefined,t.erreurs||[]);
  $('fT').textContent='Modifier le trade';$('bSave').textContent='Enregistrer les changements';$('bCancel').hidden=false;$('fMsg').textContent='';tab('trade');scrollTo(0,0);
}

// Historique
let voirRejoues=false;
const ecartStop=t=>{const e=Math.abs(t.entree-t.sl),or=/XAU|GOLD|^or$/i.test(t.actif),n=x=>x.toLocaleString('fr-FR',{maximumFractionDigits:1});return or?n(e)+' $':n(e/(/JPY/.test(t.actif)?.01:.0001))+' pips'};
const pool=()=>{const q=$('q').value.toLowerCase(),r=$('fr').value;return(voirRejoues?rejoues:trades).filter(t=>(!cat||t.actif===cat)&&(!$('fu').value||t.ut===$('fu').value)&&(!r||t.resu===r)&&(!q||[t.actif,t.com,...(t.erreurs||[])].join(' ').toLowerCase().includes(q)))};
function drawList(){
  const a=pool();
  $('list').innerHTML=a.length?a.slice(0,shown).map(t=>`<div class="t"><div class="ph">${t.photo2||t.vue2?`<figure>${pic(t.photo,t.vue)}<figcaption>Entrée</figcaption></figure><figure>${pic(t.photo2,t.vue2)}<figcaption>Sortie</figcaption></figure>`:pic(t.photo,t.vue)}</div><div><h3>${esc(t.actif+(PLUS[t.actif]||''))} · ${t.sens==='vente'?'Vente':'Achat'}${t.ut?' · '+esc(t.ut):''}</h3>${t.rejeu?`<p class="mute">Rejeu du passé : ${t.rejeu.r>0?'+':'−'}${Math.abs(t.rejeu.r).toLocaleString('fr-FR',{maximumFractionDigits:1})} fois le risque${t.rejeu.lots?` · ${t.rejeu.lots.toLocaleString('fr-FR',{maximumFractionDigits:3})} lot · stop à ${ecartStop(t)}`:''}</p>`:''}${!t.rejeu&&enR(t)!==null?`<p class="mute">${enR(t)>0?'+':enR(t)<0?'−':''}${Math.abs(enR(t)).toLocaleString('fr-FR',{maximumFractionDigits:1})} fois le risque</p>`:''}${t.mt5?`<p class="mute">MT5${t.mt5.manuel?', ouvert à la main':''}${t.mt5.demo?', compte démo':''}${t.mt5.lots?` : ${t.mt5.lots.toLocaleString('fr-FR')} lot à ${t.mt5.prix.toLocaleString('fr-FR',{maximumFractionDigits:5})}`:''}${t.resu==='ouvert'&&t.mt5.ticket?'. Se clôture tout seul.':''}</p>`:''}<p class="mute">${esc(day(t.date))}${t.fin&&t.fin.slice(0,10)!==t.date.slice(0,10)?', clôturé le '+esc(day(t.fin)):''}</p>${t.attente?`<p class="${t.erreur?'loss':'mute'}">${t.erreur?'Pas encore envoyé. '+esc(ENVOI[t.erreur]||'Le serveur a refusé ce trade. Nouvel essai bientôt.'):'En attente d’Internet, gardé sur cet appareil'}</p>`:''}${t.com?`<p style="margin-top:6px"><b>Commentaires</b><br>${esc(t.com)}</p>`:''}${t.erreurs?.length?`<p style="margin-top:6px"><b>Erreurs</b><br>${esc(t.erreurs.join(', '))}</p>`:''}${t.conditions?`<p class="mute">Conditions respectées : ${t.conditions.n-t.conditions.manque.length} sur ${t.conditions.n}${t.conditions.manque.length?'. Manque : '+esc(t.conditions.manque.join(', ')):''}</p>`:''}${t.avis?`<p class="mute">Avis avant l’entrée : ${esc(t.avis.titre)}</p>`:''}${t.attente||!fige(t)?'':t.rejeu?'':(b=>b&&`<div class="row">${b}</div>`)((t.photo?'':`<button data-ph="photo" data-id="${esc(t.id)}">Ajouter la photo d’entrée</button>`)+(t.photo2?'':`<button data-ph="photo2" data-id="${esc(t.id)}">Ajouter la photo de sortie</button>`)+(t.mt5?.auto&&(!t.mt5.complete||sansRisque(t))?`<button data-cpl="${esc(t.id)}">${t.mt5.complete?'Ajouter la somme risquée':sansRisque(t)?'Ajouter risque, erreurs et commentaire':'Ajouter erreurs et commentaire'}</button>`:''))}${fige(t)&&!t.erreur?'':`<div class="row">${t.attente?'':`<button data-ed="${esc(t.id)}">${t.resu==='ouvert'?'Clôturer ou modifier':'Modifier'}</button>`}<button data-rm="${esc(t.id)}">Supprimer</button></div>`}</div><div class="amt ${t.resu==='gagne'?'win':t.resu==='perdu'?'loss':''}">${RES[t.resu]||''}${typeof t.pnl==='number'?'<br>'+esc(money(t.pnl)):''}</div></div>`).join('')
    :`<div class="empty"><h3>${trades.length?'Aucun trade ne correspond':loaded?'Votre historique est vide':'Chargement…'}</h3>${loaded&&!trades.length?'<p>Commencez par saisir vos anciens trades avec leur photo : la comparaison devient utile à partir de quelques dizaines de trades clôturés.</p>':''}</div>`;
  $('more').hidden=a.length<=shown;
}
$('q').oninput=$('fr').onchange=$('fu').onchange=()=>{shown=40;drawList()};$('cats').onclick=e=>{const b=e.target.closest('[data-cat]');if(!b)return;cat=b.dataset.cat;shown=40;for(const x of $('cats').children)x.setAttribute('aria-pressed',x===b);drawList()};
$('hRej').onchange=()=>{voirRejoues=$('hRej').checked;shown=40;draw()};
$('more').onclick=()=>{shown+=40;drawList()};
$('list').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;if(b.dataset.ed)return load(b.dataset.ed);if(b.dataset.ph){pourPhoto=b;return ordi?ouvrirPhoto(b):$('hPick').click()}if(b.dataset.cpl)return ouvrirCpl(b.dataset.cpl);
  if(!b.dataset.ok){b.dataset.ok=1;b.textContent='Confirmer la suppression';b.classList.add('loss');setTimeout(()=>{if(b.isConnected&&!b.disabled){delete b.dataset.ok;b.textContent='Supprimer';b.classList.remove('loss')}},5000);return}
  b.disabled=true;const t=trades.find(t=>t.id===b.dataset.rm);if(!t||fige(t)&&!t.erreur||t.attente&&envoi)return drawList();
  if(t.attente){await Attente.oter(t.id).catch(()=>{});for(const p of[t.photo,t.photo2])if(p)B.supprimerPhoto(p).catch(()=>{});await lireAttente();return draw()}
  try{await B.supprimer(b.dataset.rm);for(const p of[t.photo,t.photo2])if(p)B.supprimerPhoto(p).catch(()=>{});if(edit===b.dataset.rm)clearForm();await charger()}catch{b.disabled=false;b.textContent='Échec, réessayer'}
};
document.addEventListener('click',e=>{if(e.target.matches?.('img[data-p]')){$('zImg').src=B.grande(e.target.dataset.p);$('zoom').showModal()}else if(e.target.matches?.('img[data-v]')){$('zImg').src=e.target.src;$('zoom').showModal()}});$('zClose').onclick=()=>$('zoom').close();
// Compléter un trade clôturé, une seule fois : photo manquante, ou erreurs et commentaire d'un trade clôturé par MT5
let pourPhoto=null,cplId='';
const ERRC={verrouille:'Déjà ajouté : ce trade ne peut plus être complété.',photos_jour:'Vous avez atteint la limite de 100 photos par jour.',quota_compte:'Votre espace photos est plein.',session:'Votre session a expiré. Reconnectez-vous.',reseau:'Connexion Internet nécessaire.'};
const messageAjout=(x,f)=>ERRC[x?.code]||(x?.code==='image'?illisible(f):'');
async function ajouterPhoto(id,ph,f){
  let p=null;
  try{const x=await shrink(f).catch(()=>{throw{code:'image'}});p=await B.envoyerPhoto(x,uid);await B.completer(id,{[ph]:p},uid);await charger()}
  catch(x){if(p&&x?.code!=='reseau')B.supprimerPhoto(p).catch(()=>{});throw x}
}
$('hPick').onchange=async e=>{
  const f=e.target.files[0],b=pourPhoto;e.target.value='';if(!f)return;if($('phot').open)return montrerPhoto(f);if(!b)return;
  const t=b.textContent,dit=x=>{if(b.isConnected){b.textContent=x;b.disabled=false}};b.disabled=true;b.textContent='Envoi…';
  try{await ajouterPhoto(b.dataset.id,b.dataset.ph,f)}catch(x){dit(messageAjout(x,f)||'Échec, réessayer');setTimeout(()=>dit(t),6000)}
};
// Sur ordinateur : MT5, capture, fichier ou collage, avec un aperçu car la photo est définitive
let ajout=null,ajoutUrl='';
function ouvrirPhoto(b){
  const t=trades.find(t=>t.id===b.dataset.id);if(!t)return;ajout={id:t.id,ph:b.dataset.ph,devise:t.actif,ut:t.ut||'M30',f:null};
  $('fTitre').textContent=(ajout.ph==='photo2'?'Photo de sortie':'Photo d’entrée')+` · ${t.actif}${t.ut?' · '+t.ut:''}`;
  $('fPrev').hidden=true;$('fPrev').removeAttribute('src');$('fOk').disabled=true;$('fMsgP').textContent='';$('phot').showModal();voirAidePhoto();chargerMt();
}
function voirAidePhoto(){if($('phot').open)$('fAide').textContent=(mtPhotoOk()?`MT5 photographie le graphique ${ajout.devise} en ${ajout.ut} tel qu’il est maintenant.`:'Capturez la fenêtre du graphique, choisissez une image, ou collez-la ici.')+' Une fois enregistrée, la photo ne change plus.'}
async function montrerPhoto(f){
  const a=ajout;if(!a||!$('phot').open)return;const u=URL.createObjectURL(f);
  try{await decoder(f);if(a!==ajout||!$('phot').open)return URL.revokeObjectURL(u);a.f=f;if(ajoutUrl)URL.revokeObjectURL(ajoutUrl);ajoutUrl=u;$('fPrev').src=u;$('fPrev').hidden=false;$('fOk').disabled=false;$('fMsgP').textContent=''}
  catch{URL.revokeObjectURL(u);if(a===ajout)$('fMsgP').textContent=illisible(f)}
}
$('phCap').onclick=()=>{const a=ajout;capturer($('phCap'),t=>{if(a===ajout)$('fMsgP').textContent=t},f=>a===ajout?montrerPhoto(f):null,{devise:a.devise,ut:a.ut})};
$('fPick').onclick=()=>$('hPick').click();$('fNon').onclick=()=>$('phot').close();$('phot').onclose=()=>{ajout=null};
$('photF').onsubmit=async e=>{
  e.preventDefault();const a=ajout;if(!a?.f)return;$('fOk').disabled=true;$('fOk').textContent='Envoi…';
  try{await ajouterPhoto(a.id,a.ph,a.f);if(a===ajout)$('phot').close()}catch(x){if(a===ajout){$('fMsgP').textContent=messageAjout(x,a.f)||'Échec. Réessayez.';$('fOk').disabled=false}}finally{$('fOk').textContent='Enregistrer'}
};
const sansRisque=t=>!!t.mt5&&!(t.mt5.risque>0)&&!(t.risque>0);
function ouvrirCpl(id){const t=trades.find(t=>t.id===id);if(!t)return;cplId=id;$('cplT').textContent=`${t.actif} · ${money(t.pnl)}`;puces('cplE',mesErreurs(),[]);$('cplC').value=t.com||'';$('cplM').textContent='';$('cplR').value='';$('cplRL').hidden=!sansRisque(t);$('cplE').hidden=$('cplCL').hidden=$('cplU').hidden=!!t.mt5.complete;$('cpl').showModal()}
$('cplNon').onclick=()=>$('cpl').close();
$('cplF').onsubmit=async e=>{e.preventDefault();const r=num($('cplR').value),seul=$('cplE').hidden;if($('cplR').value.trim()&&!(r>0)||seul&&!(r>0)){$('cplM').textContent='La somme risquée doit être un nombre plus grand que zéro.';$('cplR').focus();return}
  $('cplOk').disabled=true;try{await B.completer(cplId,{...(seul?{}:{erreurs:coches('cplE'),com:$('cplC').value.trim()}),...(r>0?{risque:r}:{})},uid);$('cpl').close();await charger()}catch(x){$('cplM').textContent=ERRC[x?.code]||'Échec. Réessayez.'}finally{$('cplOk').disabled=false}};

function csv(l){
  const c=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s)&&!/^-?[\d,]+$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'},k=['date','fin','actif','sens','ut','resu','pnl','risque','com','erreurs'];
  return '\ufeff'+[['Date','Clôture','Devise','Sens','Unité','Résultat','Gain ou perte','Commentaires','Erreurs'].map(c).join(';'),...l.map(t=>k.map(x=>c(x==='resu'?RES[t.resu]:x==='erreurs'?(t.erreurs||[]).join(', '):typeof t[x]==='number'?String(t[x]).replace('.',','):t[x])).join(';'))].join('\r\n');
}
function telecharger(b,nom){const l=document.createElement('a');l.href=URL.createObjectURL(b);l.download=nom;l.click();setTimeout(()=>URL.revokeObjectURL(l.href),60000)}
$('bCsv').onclick=()=>telecharger(new Blob([csv(pool())],{type:'text/csv'}),'journal-trading.csv');
// Sauvegarde complète : trades, photos et page lisible sans l'application
let arretZip=false;
$('z-stop').onclick=()=>{arretZip=true};
$('z-ok').onclick=async()=>{
  const an=$('z-an').value,l=trades.filter(t=>!an||t.date.startsWith(an)),dit=x=>{$('z-msg').textContent=x},qui=uid;if(!l.length)return dit('Aucun trade sur cette période.');
  arretZip=false;$('z-ok').disabled=true;$('z-stop').hidden=false;
  try{
    const z=creerZip(),total=l.reduce((n,t)=>n+['photo','photo2'].filter(k=>t[k]||t[k==='photo'?'vue':'vue2']).length,0),noms={};let n=0,rate=0;
    for(const t of l)for(const[k,v,s]of[['photo','vue','entree'],['photo2','vue2','sortie']]){
      if(!t[k]&&!t[v])continue;if(arretZip||uid!==qui)throw{code:'arret'};dit(`Photo ${++n} sur ${total}…`);let b;
      try{b=t[v]?attente.find(a=>a.id===t.id)[k].grande:await B.lirePhoto(t[k])}catch(x){if(x?.code==='reseau'&&!navigator.onLine)throw x;rate++;continue}
      const nom=`photos/${t.date.slice(0,10)}_${t.actif.replace(/[^A-Za-z0-9]+/g,'-')}_${t.id.slice(0,8)}_${s}.${b.type.split('/')[1].replace('jpeg','jpg')}`;await z.ajouter(nom,b);(noms[t.id]||={})[k]=nom;
    }
    const net=t=>{const{vue,vue2,attente:x,erreur,...r}=t;return{...r,fichiers:noms[t.id]||{}}};
    await z.ajouter('trades.csv',csv(l));await z.ajouter('donnees.json',JSON.stringify({date:now(),regles:rules,mouvements:mouv,trades:l.map(net)},null,1));
    await z.ajouter('journal.html',`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Journal de trading</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:900px;margin:24px auto;padding:0 16px}article{border-top:1px solid #ccc;padding:16px 0}img{max-width:100%;max-height:420px;display:block;margin-top:8px}</style><h1>Journal de trading</h1><p>${l.length} trades, sauvegarde du ${esc(day(now()))}</p>${l.map(t=>`<article><h2>${esc(t.actif)} · ${t.sens==='vente'?'Vente':'Achat'} ${esc(t.ut)}</h2><p>${esc(day(t.date))} · <b>${RES[t.resu]}${typeof t.pnl==='number'?' '+esc(money(t.pnl)):''}</b></p>${t.com?`<p>${esc(t.com)}</p>`:''}${t.erreurs?.length?`<p>Erreurs : ${esc(t.erreurs.join(', '))}</p>`:''}${Object.values(noms[t.id]||{}).map(x=>`<img src="${esc(x)}" alt="" loading="lazy">`).join('')}</article>`).join('')}</html>`);
    telecharger(z.fin(),`sauvegarde-journal-${an||now().slice(0,10)}.zip`);dit(`Sauvegarde prête : ${l.length} trade${l.length>1?'s':''}, ${total-rate} photo${total-rate>1?'s':''}.${rate?` ${rate} photo${rate>1?'s n’ont pas pu être lues':' n’a pas pu être lue'} : réessayez plus tard.`:''}`);
  }catch(x){dit(x?.code==='arret'?'Sauvegarde arrêtée.':x?.code==='zip_plein'?'La sauvegarde est trop grosse. Choisissez une seule année.':'La sauvegarde a échoué. Vérifiez votre connexion, puis réessayez.')}
  finally{$('z-ok').disabled=false;$('z-stop').hidden=true}
};

// Restaurer une sauvegarde complète
let aRestaurer=null,arretV=false;
$('v-choix').onclick=()=>$('v-zip').click();$('v-stop').onclick=()=>{arretV=true};
$('v-zip').onchange=async e=>{
  const f=e.target.files[0],dit=x=>{$('v-msg').textContent=x};e.target.value='';if(!f)return;aRestaurer=null;$('v-ok').hidden=$('v-reglL').hidden=true;dit('Lecture du fichier…');
  try{
    const lire=await lireZip(f),j=JSON.parse(await(await lire('donnees.json',5e7)).text());if(!Array.isArray(j.trades))throw 0;
    const ici=new Set(trades.map(t=>t.id)),l=j.trades.filter(t=>t&&/^[0-9a-f-]{36}$/.test(t.id)&&!ici.has(t.id)),mv=(Array.isArray(j.mouvements)?j.mouvements:[]).filter(m=>/^[0-9a-f-]{36}$/.test(m?.id)&&!mouv.some(x=>x.id===m.id)),deja=j.trades.length-l.length;
    aRestaurer={lire,l,mv,regles:j.regles};$('v-reglL').hidden=!j.regles;$('v-regl').checked=false;$('v-ok').hidden=!(l.length||mv.length||j.regles);
    dit(`${l.length} trade${l.length>1?'s':''} à restaurer${deja?`, ${deja} déjà présent${deja>1?'s':''}`:''}.`);
  }catch{dit('Ce fichier n’est pas une sauvegarde complète de l’application.')}
};
$('v-ok').onclick=async()=>{
  const r=aRestaurer,qui=uid,dit=x=>{$('v-msg').textContent=x};if(!r||!enLigne)return dit('Connexion Internet nécessaire.');
  arretV=false;$('v-ok').disabled=$('v-choix').disabled=true;$('v-stop').hidden=false;let n=0,sans=0,fin='';
  try{
    for(const t of r.l){
      if(arretV||uid!==qui)throw{code:'arret'};dit(`Trade ${n+1} sur ${r.l.length}…`);const{id,fichiers,...d}=t,mises=[];
      try{
        for(const k of['photo','photo2']){
          d[k]=null;const nom=fichiers?.[k];if(!nom)continue;const b=await r.lire(nom,2e7);if(!b){sans++;continue}
          let x;try{x=await shrink(new File([b],nom,{type:{webp:'image/webp',png:'image/png'}[nom.split('.').pop()]||'image/jpeg'}))}catch{sans++;continue}
          d[k]=await B.envoyerPhoto(x,qui);mises.push(d[k]);
        }
        await B.enregistrer(id,d,qui);
      }catch(x){if(x?.code!=='reseau')for(const p of mises)B.supprimerPhoto(p).catch(()=>{});if(x?.code==='requete'){sans+=mises.length;fin=' Un trade illisible a été ignoré.';continue}throw x}
      n++;
    }
    for(const m of r.mv)await B.ajouterMouvement({date:m.date,montant:m.montant},m.id);
    if($('v-regl').checked)await B.enregistrerRegles({...rules,...r.regles});
    dit(`Terminé : ${n} trade${n>1?'s restaurés':' restauré'}.${sans?` ${sans} photo${sans>1?'s manquantes':' manquante'}.`:''}${fin}`);aRestaurer=null;$('v-ok').hidden=$('v-reglL').hidden=true;
  }catch(x){
    const f={photos_jour:'La limite de 100 photos par jour est atteinte. Relancez la restauration demain : elle reprendra où elle s’est arrêtée.',quota_compte:'Votre espace photos est plein.',stockage_plein:'Le stockage de l’application est plein.',arret:'Restauration arrêtée.',session:'Votre session a expiré. Reconnectez-vous.'}[x?.code]||'Restauration interrompue. Vérifiez votre connexion et recommencez.';
    dit(`${n} trade${n>1?'s restaurés':' restauré'}. ${f} Choisissez de nouveau le fichier pour continuer.`);aRestaurer=null;$('v-ok').hidden=$('v-reglL').hidden=true;
  }finally{$('v-ok').disabled=$('v-choix').disabled=false;$('v-stop').hidden=true;if(uid===qui)charger()}
};

// Notifications de cet appareil
const pushOk='serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window,abo=async()=>pushOk?(await(await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())||null:null;
async function voirNotif(texte){
  const dit=x=>{$('p-msg').textContent=x};if(!pushOk){$('p-ok').hidden=true;return dit('Ce navigateur ne gère pas les notifications. Utilisez Chrome sur Android.')}
  let on=false;try{const s=await abo();on=!!s&&(await B.notifications()).points.includes(s.endpoint)}catch{}
  $('p-ok').hidden=on;$('p-essai').hidden=$('p-non').hidden=!on;dit(texte||(on?'Activées sur cet appareil.':Notification.permission==='denied'?'Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages de Chrome.':''));
}
$('p-ok').onclick=async()=>{
  $('p-ok').disabled=true;
  try{
    if(await Notification.requestPermission()!=='granted')return voirNotif('Vous devez autoriser les notifications pour les recevoir.');
    const r=await navigator.serviceWorker.ready,cle=(await B.notifications()).cle,o=Uint8Array.from(atob(cle.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));let s=await r.pushManager.getSubscription();
    // Un ancien abonnement fait avec une autre clé ne peut pas servir
    if(s&&String(new Uint8Array(s.options.applicationServerKey||0))!==String(o)){await s.unsubscribe();s=null}
    s||=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:o});await B.abonner(s.endpoint);await voirNotif('Activées. Envoyez un essai pour vérifier.');
  }catch(x){voirNotif(x?.code==='reseau'?'Connexion Internet nécessaire.':'Impossible d’activer les notifications sur cet appareil.')}finally{$('p-ok').disabled=false}
};
$('p-essai').onclick=async()=>{try{const n=(await B.essaiNotification()).envoyees;$('p-msg').textContent=n?'Essai envoyé : il arrive dans quelques secondes.':'Attendez 10 secondes avant un nouvel essai.'}catch{$('p-msg').textContent='Échec. Réessayez.'}};
async function couperNotif(){const s=await abo().catch(()=>null);if(!s)return;await B.desabonner(s.endpoint).catch(()=>{});await s.unsubscribe().catch(()=>{})}
$('p-non').onclick=async()=>{await couperNotif();voirNotif('Désactivées sur cet appareil.')};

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
const dans=(v,p)=>v.filter(t=>{const j=String(quand(t)).slice(0,10);return j>=p.a&&j<p.b});
const etatDe=(v,n)=>!v.length?'Aucun trade':n>0?'Gagnant':n<0?'Perdant':'À l’équilibre';
const totalMouv=()=>Math.round(mouv.reduce((x,m)=>x+m.montant,0)*100)/100;
function drawCapital(){
  const c=rules.capital,v=aCompter().filter(t=>typeof t.pnl==='number'),n=somme(v),d=totalMouv(),ok=typeof c==='number';
  $('capA').textContent=ok?plat(c+n+d):'–';$('capP').className=ok?cls(n):'mute';
  $('capP').textContent=!ok?'Saisissez votre capital pour suivre son évolution.':money(n)+(c>0&&!mouv.length?` (${n>0?'+':n<0?'−':''}${Math.abs(n/c*100).toLocaleString('fr-FR',{maximumFractionDigits:1})} %) depuis le départ`:' de résultat depuis le départ')+(mouv.length?`, et ${money(d)} de dépôts et retraits`:'');
  if(!$('mvD').value)$('mvD').value=now().slice(0,10);
  $('mvL').innerHTML=mouv.map(m=>`<div class="gp"><span>${m.montant>0?'Dépôt':'Retrait'}<br><span class="mute">${esc(day(m.date))}</span></span><span class="row" style="margin:0;align-items:center"><b>${esc(money(m.montant))}</b><button data-mv="${esc(m.id)}" ${enLigne?'':'disabled'}>Supprimer</button></span></div>`).join('');
}
$('fMv').onsubmit=async e=>{
  e.preventDefault();const n=num($('mvM').value),j=$('mvD').value;if(!(n>0)){$('mvMsg').textContent='Indiquez un montant positif.';$('mvM').focus();return}
  $('bMv').disabled=true;$('mvMsg').textContent='Enregistrement…';
  try{await B.ajouterMouvement({date:j,montant:n*$('mvT').value});$('mvM').value='';$('mvMsg').textContent='Enregistré.';await charger()}catch{$('mvMsg').textContent='Échec de l’enregistrement. Réessayez.'}finally{gate()}
};
$('mvL').onclick=async e=>{const b=e.target.closest('[data-mv]');if(!b||!deuxFois(b,'Confirmer'))return;b.disabled=true;try{await B.supprimerMouvement(b.dataset.mv);$('mvMsg').textContent='Supprimé.';await charger()}catch{b.disabled=false;$('mvMsg').textContent='Échec. Réessayez.'}};
// Annonces économiques importantes. Heures affichées en GMT, comme dans le plan de trading.
let news=null,newsLe=0;const AVANT=30*6e4;
const cleNews=()=>CLE+uid+':annonces',concerne=(d,a)=>!/^[A-Z]{3}\/[A-Z]{3}$/.test(a||'')||a.includes(d),gmt=h=>h.slice(11,16)+' GMT';
const bientot=a=>(news?.events||[]).map(e=>({...e,dans:e.heure?Date.parse(e.heure)-Date.now():NaN})).filter(e=>e.dans>=0&&e.dans<=AVANT&&concerne(e.devise,a));
async function chargerNews(force){
  const qui=uid,j=new Date().toISOString().slice(0,10);if(!enLigne||!force&&Date.now()-newsLe<(news?.jour===j&&(news.cle||news.complet)?9e5:15e3))return voirNews();
  newsLe=Date.now();try{const n=await B.annonces();if(uid!==qui)return;news=n;try{localStorage.setItem(cleNews(),JSON.stringify(n))}catch{}}catch{}voirNews();
}
function voirNews(){
  const j=new Date().toISOString().slice(0,10),cle=!!news?.cle,on=cle||!!news?.source,a=$('vActif').value,b=on?bientot(a):[],frais=news?.jour===j,l=on&&frais?news.events.filter(e=>(e.heure||e.date).slice(0,10)===j):[],sur=frais&&news.complet;
  $('news').hidden=!on;$('n-suppr').hidden=!cle;$('newsS').innerHTML=cle?'<a href="https://www.financecalendar.com" target="_blank" rel="noopener">Finance Calendar</a>':'calendrier de MetaTrader 5';$('n-etat').textContent=cle?`Clé enregistrée : ${news.cle}.`:'Aucune clé enregistrée';
  const t=b.length?`<b>${b.length>1?'Annonces importantes':'Annonce importante'} dans moins de 30 minutes</b>${b.map(e=>`${esc(e.devise)} à ${gmt(e.heure)} : ${esc(e.nom)}`).join('<br>')}<br>Votre plan dit de ne pas prendre de nouvelle position.`:'';
  if($('newsA').innerHTML!==t)$('newsA').innerHTML=t;if(!on)return;
  $('newsD').children[0].textContent=l.length?`${l.length} annonce${l.length>1?'s':''} importante${l.length>1?'s':''} aujourd’hui${sur?'':' (liste incomplète)'}`:sur?'Aucune annonce importante trouvée aujourd’hui':'Calendrier indisponible : vérifiez les annonces vous-même';
  $('newsD').children[1].innerHTML=l.map(e=>`<div class="gp${e.heure&&Date.parse(e.heure)<Date.now()?' passe':''}"><span>${esc(e.nom)}</span><b>${esc(e.devise)} ${e.heure?gmt(e.heure):'heure inconnue'}</b></div>`).join('')+(news.erreur?`<p class="mute" style="margin-top:8px">${esc(ERRN[news.erreur]||ERRN.annonces)}</p>`:'');
}
const ERRN={mt5:'Le calendrier de MT5 ne répond pas.',cle:'Finance Calendar refuse cette clé. Vérifiez-la dans Réglages.',annonces_quota:'La limite gratuite de Finance Calendar est atteinte. Le calendrier reviendra au prochain renouvellement.',annonces:'Finance Calendar ne répond pas. Nouvel essai dans une heure.'};
setInterval(()=>{if(uid&&!document.hidden)news?.jour===new Date().toISOString().slice(0,10)?voirNews():(news?.cle||news?.source)&&chargerNews()},20000);
$('n-form').onsubmit=async e=>{
  e.preventDefault();const c=$('n-cle').value.trim(),dit=x=>{$('n-msg').textContent=x};if(!c){dit('Collez d’abord votre clé.');$('n-cle').focus();return}
  $('n-ok').disabled=true;dit('Test de la clé…');
  try{news=await B.cleAnnonces(c);newsLe=Date.now();$('n-cle').value='';try{localStorage.setItem(cleNews(),JSON.stringify(news))}catch{}voirNews();dit(news.erreur?ERRN[news.erreur]:'La clé fonctionne. Les annonces du jour sont dans l’onglet Trader.')}catch(x){dit(ERRN[x?.code]||'Échec de l’enregistrement. Réessayez.')}finally{gate()}
};
$('n-suppr').onclick=async()=>{if(!deuxFois($('n-suppr'),'Confirmer'))return;try{await B.supprimerAnnonces();news=await B.annonces();try{localStorage.removeItem(cleNews())}catch{}voirNews();$('n-msg').textContent='Clé supprimée.'}catch{$('n-msg').textContent='Échec. Réessayez.'}};
// MetaTrader 5 : l'application demande, le programme MT5 vérifie le plan une dernière fois puis passe l'ordre
let mt=null,mtSym='',mtEnvoi=false,mtId='',mtDit='',mtLe=0;
const REGLES_MT=['Tendance H4','Cassure M30 clôturée hors de la bande','Bandes resserrées avant la cassure','RSI M30 dans la zone','Horaires du plan','Pas d’annonce importante à 30 minutes','Bougie de cassure assez grande et pleine','Marché ouvert','Limites de trades et de pertes'];
const prixMt=(n,d)=>n.toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d,useGrouping:false}),sommeMt=(n,m)=>n.toLocaleString('fr-FR',{maximumFractionDigits:2})+' '+m;
const ERRMT={mt5_ancien:'MT5 suit encore votre ancien plan. Installez le nouveau programme.',mt5_absent:'MT5 ne répond plus. Rien n’a été envoyé.',mt5_bloque:'MT5 bloque les ordres. Rien n’a été envoyé.',mt5_plan:'Le plan n’est plus respecté. Rien n’a été envoyé.',mt5_stop:'Le stop est du mauvais côté du prix. Rien n’a été envoyé.',mt5_occupe:'Un ordre est déjà en cours. Attendez sa réponse.',session:'Votre session a expiré. Reconnectez-vous.'};
// Conditions pas encore cochées. Elles valent pour une devise et un sens : en changer les décoche.
const restent=()=>mesConds().length-coches('conds').length,decocher=()=>puces('conds',mesConds(),[]);
$('conds').addEventListener('change',()=>{voirMt();noterAvis()});
async function chargerMt(){const qui=uid;if(!qui||!enLigne)return voirMt();try{const x=await B.mt5();if(uid!==qui)return;const n0=mt?.suivis,p0=mt?.photos;const r0=mt?.rejeu;mt=x;mtLe=Date.now();if(REJ(r0)&&(!REJ(x.rejeu)||x.rejeu.fait>=(rejeuLu||0)+10)){rejeuLu=x.rejeu?.fait;charger()}if(n0!==undefined&&(n0!==x.suivis||p0!==x.photos))charger();if(x.connecte&&!news?.cle&&(!news?.complet||news.jour!==new Date().toISOString().slice(0,10)))chargerNews()}catch{}voirMt()}
// Taille de la position. Le prix et le capital suivent MT5 tant que vous ne les changez pas
let qPrix=false,qCap=false;
function voirTaille(){
  if($('p-taille').hidden)return;if(!$('q-actif').options.length)remplirDevises('q-actif',$('vActif').value||mt?.etat?.symboles[0]?.n||'EUR/USD',false);
  const n=$('q-actif').value,achat=$('q-sens').value==='achat',e=mt?.etat,vif=!!mt?.connecte&&enLigne&&Date.now()-mtLe<15000,s=e?.symboles.find(x=>x.n===n),m=e?.monnaie||'USD',lot=s?.lot||(m==='USD'?Criteres.lotStandard(n):null),F=x=>x.toLocaleString('fr-FR',{maximumFractionDigits:2}),dec=s?.d??(n==='XAU/USD'?2:/JPY/.test(n)?3:5);
  if(!qPrix)$('q-prix').value=vif&&s?prixMt(achat?s.ask:s.bid,s.d):'';if(!qCap&&e?.solde>0)$('q-cap').value=String(e.solde).replace('.',',');
  $('q-mt').hidden=!(qPrix&&vif&&s);$('q-unite').options[1].textContent='Somme en '+m;
  $('q-etat').textContent=vif&&s?.lot?'Prix, capital et valeur du lot donnés par MT5.':vif&&s?'Valeur du lot approximative : installez le nouveau programme MT5 pour l’avoir exacte.':vif?`${n} n’est pas suivi par MT5 : saisissez le prix. Valeur du lot approximative.`:s?.lot?'MT5 n’est pas connecté : saisissez le prix. Capital et valeur du lot datent de la dernière connexion.':'MT5 n’est pas connecté : saisissez le prix et le capital. Calcul approximatif, pour un lot standard.';
  const prix=num($('q-prix').value),stop=num($('q-stop').value),obj=num($('q-obj').value),cap=num($('q-cap').value),r=num($('q-risk').value),pc=$('q-unite').value==='pc',somme=pc?cap*r/100:r,part=cap>0?somme/cap*100:null,dit=t=>{$('q-res').innerHTML=t};
  if(!n)return dit('<p class="mute">Choisissez la devise pour voir la taille.</p>');
  const faux=t=>dit(`<p class="loss">${t}</p>`);
  if(!lot)return faux(`Calcul impossible pour ${esc(n)} sans MT5 : ajoutez ce symbole dans le programme.`);
  if($('q-obj').value.trim()&&!(obj>0))return faux('L’objectif n’est pas un prix valable.');
  if(!(prix>0&&stop>0&&r>0&&(!pc||cap>0)))return dit('<p class="mute">Indiquez '+[!(prix>0)&&'le prix d’entrée',!(stop>0)&&'le stop',pc&&!(cap>0)&&'le capital',!(r>0)&&'le risque'].filter(Boolean).join(', ')+' pour voir la taille.</p>');
  const x=Criteres.taille({achat,prix,stop,objectif:obj||0,somme,lot,inverse:n.startsWith(m+'/')});
  if(x.erreur==='stop')return faux(`Pour ${achat?'un achat, le stop doit être sous':'une vente, le stop doit être au-dessus du'} ${achat?'le ':''}prix d’entrée.`);
  if(x.erreur)return faux(`Pour ${achat?'un achat, l’objectif doit être au-dessus du':'une vente, l’objectif doit être sous le'} prix d’entrée.`);
  const pip=/^[A-Z]{3}\/[A-Z]{3}$/.test(n)&&!/^(X|BTC|ETH)/.test(n)?F(x.distance/(/JPY/.test(n)?.01:.0001))+' pips':prixMt(x.distance,dec),pt=v=>cap>0?` (${F(v/cap*100)} %)`:'';
  if(x.petit)return faux(`Ne prenez pas ce trade avec ce stop : la plus petite taille, ${F(x.lots)} lot, ferait perdre ${sommeMt(x.perte,m)}${pt(x.perte)}. Votre limite est de ${sommeMt(somme,m)}.`);
  dit(`<p class="mute">Taille à prendre</p><p class="gros">${x.lots.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:4})} lot${x.lots>=2?'s':''}</p>${part>2.0001?`<p class="loss" style="margin-top:8px">Attention : vous risquez ${F(part)} % de votre capital. La limite de votre plan est de 2 %.</p>`:''}${x.limite?'<p class="loss" style="margin-top:8px">C’est la taille maximale acceptée par le courtier.</p>':''}<dl><dt>Perte si le stop est touché</dt><dd>${sommeMt(x.perte,m)}${pt(x.perte)}</dd><dt>Distance du stop</dt><dd>${pip}</dd>${x.gain!==null?`<dt>Gain à l’objectif</dt><dd>${sommeMt(x.gain,m)}</dd><dt>Gain pour 1 risqué</dt><dd>${F(x.ratio)}</dd>`:''}</dl><p class="mute" style="margin-top:12px">Taille arrondie vers le bas. Hors commission, swap et glissement du prix.</p>`);
}
for(const i of['q-stop','q-obj','q-risk'])$(i).oninput=voirTaille;
$('q-prix').oninput=()=>{qPrix=!!$('q-prix').value.trim();voirTaille()};$('q-cap').oninput=()=>{qCap=true;voirTaille()};$('q-cap').onblur=()=>{qCap=!!$('q-cap').value.trim();voirTaille()};
$('q-actif').onchange=()=>{qPrix=false;$('q-stop').value=$('q-obj').value='';voirTaille()};$('q-sens').onchange=()=>{$('q-stop').value=$('q-obj').value='';voirTaille()};
$('q-unite').onchange=()=>{const c=num($('q-cap').value),r=num($('q-risk').value),x=$('q-unite').value==='pc';$('q-risk').value=c>0&&r>0?String(Math.round((x?r/c*100:c*r/100)*100)/100).replace('.',','):x?'2':'';voirTaille()};
$('q-mt').onclick=()=>{qPrix=false;voirTaille()};
// Signaux du plan : affichés dans tous les onglets pendant une heure, même si MT5 se ferme entre-temps
function voirSignal(){
  const age=Date.now()-mtLe,l=uid?(mt?.signaux||[]).filter(x=>x.reste>age):[],e=$('signal'),h=x=>new Date(x).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  const t=l.map(x=>`<b>${x.valable>age?'Signal':'Signal terminé'} : ${esc(x.n)}, ${x.sens}</b><p>${x.valable>age?`Votre plan est respecté depuis ${h(x.cree)}.${x.stop?` Stop du plan : ${esc(x.stop)}.`:''} Valable jusqu’à ${h(x.fin)}.`:`Repéré à ${h(x.cree)}. La bougie suivante a commencé : n’entrez plus sur ce signal.`}</p>${x.valable>age?`<button type="button" data-n="${esc(x.n)}" data-sens="${x.sens}">Ouvrir dans Trader</button>`:''}`).join('');
  e.hidden=!l.length;if(e.dataset.t!==t){e.dataset.t=t;e.innerHTML=t}
}
$('signal').onclick=e=>{const b=e.target.closest('[data-n]');if(!b)return;const{n,sens}=b.dataset;tab('trader');if(!vPhoto&&!ctl){const s=mt?.etat?.symboles.find(x=>x.n===n);if(s)[...$('mtS').children].find(x=>x.dataset.s===s.s)?.click();if($('vSens').value!==sens){$('vSens').value=sens;$('vSens').dispatchEvent(new Event('change',{bubbles:true}))}}$('mt').scrollIntoView({block:'start'})};
setInterval(voirSignal,5000);
function voirMt(){
  const seul=!!mt?.lie&&!!mt.etat?.auto;$('vGo').hidden=seul;$('vGoT').textContent=seul?'Vos trades MT5 s’enregistrent tout seuls, avec l’avis et les conditions cochées.':'Reprend la photo, la devise, l’avis et les conditions cochées.';
  voirSignal();voirTaille();nomCapture();voirAidePhoto();voirRejeu();
  const lie=!!mt?.lie;$('mt').hidden=!uid;if(!lie){$('mtB').hidden=$('mtC').hidden=true;$('mtM').textContent='';$('mtE').textContent=mt?'Pour acheter et vendre ici, reliez MT5 dans l’onglet Réglages.':'Connexion Internet nécessaire pour acheter ou vendre.'}$('x-delier').hidden=!lie;$('x-lier').textContent=lie?'Créer un nouveau code':'Créer un code de liaison';if(!lie)return;
  const vif=mt.connecte&&enLigne&&Date.now()-mtLe<15000,e=mt.etat,l=vif?e.symboles:[],lim=limites().find(x=>x.perte>=x.max);$('mtC').hidden=!e;$('mtC').textContent=e?.reel?'Compte réel':'Compte démo';$('mtC').className='pill'+(e?.reel?' reel':'');
  $('mtE').textContent=!vif?'MT5 n’est pas connecté. Ouvrez-le sur votre ordinateur avec le programme actif.':!e.plan?'MT5 suit encore votre ancien plan. Installez le nouveau programme : les ordres sont bloqués en attendant.':e.blocage?'Ordres bloqués : '+e.blocage+'.':e.pause?'Ordres bloqués : '+e.pause+'.':lim?`Ordres bloqués : votre limite de perte ${lim.nom} est atteinte.`:`Risque par trade : ${e.risque.toLocaleString('fr-FR')} %, soit ${sommeMt(e.solde*e.risque/100,e.monnaie)} au maximum.`;
  $('mtB').hidden=!l.length;const s=l.find(x=>x.s===mtSym)||l.find(x=>x.n===$('vActif').value)||l[0];
  if(s){
    mtSym=s.s;const bon=x=>!x.includes('0'),h=l.map(x=>`<button type="button" data-s="${esc(x.s)}" aria-pressed="${x===s}">${esc(x.n)}${bon(x.a)?' ▲':bon(x.v)?' ▼':''}</button>`).join('');if($('mtS').innerHTML!==h&&!$('mtS').contains(document.activeElement)||!$('mtS').children.length||![...$('mtS').children].some(b=>b.dataset.s===mtSym&&b.getAttribute('aria-pressed')==='true'))$('mtS').innerHTML=h;
    const c=x=>x==='1'?'<td class="oui" aria-label="oui">✓</td>':'<td class="non" aria-label="non">✗</td>';$('mtT').tBodies[0].innerHTML=REGLES_MT.map((r,i)=>`<tr><td>${r}</td>${c(s.a[i])}${c(s.v[i])}</tr>`).join('');
    const p=num($('mtP').value),libre=e.plan&&!e.blocage&&!e.pause&&!lim&&!mtEnvoi&&!restent(),sens=p>0?(p<s.bid?'achat':p>s.ask?'vente':''):'';
    $('mtA').disabled=!(libre&&bon(s.a)&&sens==='achat'&&$('vSens').value==='achat');$('mtV').disabled=!(libre&&bon(s.v)&&sens==='vente'&&$('vSens').value==='vente');
    $('mtR').hidden=!restent()||!e.plan||!!e.blocage||!!e.pause||!!lim;$('mtR').textContent=`Cochez vos conditions pour débloquer Acheter et Vendre : il en reste ${restent()}.`;
    const cote=bon($('vSens').value==='achat'?s.a:s.v)?$('vSens').value:bon(s.a)?'achat':bon(s.v)?'vente':'',sp=e.plan&&(cote==='achat'?s.sa:cote==='vente'?s.sv:0);
    $('mtPl').hidden=!(sp>0)||p===sp;$('mtPl').dataset.v=sp>0?prixMt(sp,s.d):'';$('mtPl').textContent=sp>0?`Mettre le stop du plan : ${prixMt(sp,s.d)}`:'';
    const px=sens==='achat'?s.ask:s.bid,obj=px+(px-p)*e.gain;
    $('mtI').textContent=`Prix : ${prixMt(s.bid,s.d)} / ${prixMt(s.ask,s.d)}.`+(p>0?sens&&sens!==$('vSens').value?` Ce stop correspond à ${sens==='achat'?'un achat':'une vente'} : changez « Sens du trade » ou le stop.`:sens?` Objectif : environ ${prixMt(obj,s.d)} (${e.gain.toLocaleString('fr-FR')} fois le risque).`:' Le stop est entre les deux prix.':bon(s.a)||bon(s.v)?' Le plan est respecté : indiquez votre stop, sous le prix pour acheter, au-dessus pour vendre.':' Aucun signal conforme à votre plan pour le moment.');
  }
  const o=mt.ordre;if(o&&mtId===o.id){
    const r=o.reponse,t={attente:'Ordre envoyé à MT5…',envoye:'MT5 exécute l’ordre…',execute:r?`Trade ouvert : ${o.sens==='achat'?'achat':'vente'} ${o.devise}, ${r.lots.toLocaleString('fr-FR')} lot à ${r.prix.toLocaleString('fr-FR',{maximumFractionDigits:5})}, stop ${r.stop.toLocaleString('fr-FR',{maximumFractionDigits:5})}, objectif ${r.objectif.toLocaleString('fr-FR',{maximumFractionDigits:5})}. Il est dans votre Historique et se clôturera tout seul avec MT5.`:'',refuse:'Ordre refusé : '+(r?.m||'')+'.',expire:'MT5 n’a pas pris l’ordre à temps. Il est annulé.',inconnu:'Pas de réponse de MT5. Vérifiez vos positions dans MT5 avant de recommencer.'}[o.statut];
    if(!['attente','envoye'].includes(o.statut)){mtId='';mtEnvoi=false;if(o.statut==='execute'){apresOrdre(o.id);$('mtP').value='';gate();voirNews()}setTimeout(voirMt)}
    mtDit=t;$('mtM').className=o.statut==='execute'?'win':['refuse','inconnu'].includes(o.statut)?'loss':'';
  }
  $('mtM').textContent=mtDit;
}
// Rejeu du passé
const REJ=r=>['attente','cours'].includes(r?.statut),ETAPES=['Cassures des bandes','Entre 7h et 14h GMT','Dans le sens de la tendance H4','Bandes resserrées','RSI M30 dans la zone','Bougie assez grande et pleine','Sans annonce proche','Sans trade déjà ouvert sur la devise','Trades terminés'];
let rejeuLu=0,rejeuDit='',effaceRejeu=false;
function voirRejeu(){
  voirLabo();
  const r=mt?.rejeu,en=REJ(r),ok=!!mt?.connecte&&enLigne;$('rj-bloc').hidden=!mt?.lie&&!rejoues.length;if($('rj-bloc').hidden)return;
  $('rj-ok').hidden=en||rejoues.length>0;$('rj-ok').disabled=!ok||!mt.etat?.rejeu||effaceRejeu;$('rj-l').hidden=en||rejoues.length>0;$('rj-stop').hidden=!en;$('rj-non').hidden=en||!rejoues.length&&!r;$('rj-non').disabled=!enLigne||effaceRejeu;
  const faux=rejoues.length>0&&!!r&&r.version!==4;$('rj-msg').className=faux?'loss':'mute';$('rj-msg').textContent=rejeuDit||(faux?'Les photos de ce Rejeu montrent des bougies après la cassure. Installez le nouveau programme MT5, effacez ce Rejeu, puis relancez-le.':en&&r.attend?`En pause jusqu’à demain : ${r.fait} photos sur ${r.total} sont dans le journal, la limite gratuite du jour est atteinte. ${ok?'La suite partira toute seule après minuit GMT, si MT5 est ouvert.':'Ouvrez MT5 demain : la suite partira toute seule.'}`:en?!ok?'MT5 ne répond plus. Le Rejeu reprendra quand il sera rouvert.':r.statut==='attente'?'MT5 va commencer…':r.etape===1?`MT5 lit les prix passés, devise ${Math.min(r.k+1,mt.etat.symboles.length)} sur ${mt.etat.symboles.length}. ${r.mois>24?'Le premier téléchargement de plusieurs années peut être long.':'Cela peut prendre quelques minutes.'}${r.bougies?.[0]?` Reçu : ${r.bougies[0].toLocaleString('fr-FR')} bougies sur ${r.bougies[1].toLocaleString('fr-FR')} au plus${r.bougies[2]<r.bougies[0]?`, calculs faits sur ${r.bougies[2].toLocaleString('fr-FR')}`:''}.`:''}`:`Photo ${Math.min(r.fait+1,r.total)} sur ${r.total}. Gardez MT5 ouvert.`:
    r?.statut==='erreur'?'Le Rejeu s’est arrêté : '+r.m+'.':r?.statut==='arret'?'Rejeu arrêté.':r?.statut==='fini'?`Rejeu terminé sur ${r.mois>24?r.mois/12+' ans':r.mois+' mois'}.${r.rates?` ${r.rates} trade${r.rates>1?'s':''} sans photo, laissé${r.rates>1?'s':''} de côté.`:''}${r.total?'':' Aucun trade ne respecte toutes les règles.'}`:!ok?'Ouvrez MT5 avec le programme actif pour lancer le Rejeu.':!mt.etat.rejeu?'Installez le nouveau programme MT5 pour utiliser le Rejeu.':'Prêt. MT5 doit rester ouvert pendant le Rejeu.');
  // Le programme 2.00 envoie les résultats de tous les trades ; avant, on compte ceux qui ont une photo
  const compter=l=>[l.filter(t=>t.resu==='gagne').length,l.reduce((n,t)=>n+t.rejeu.r,0)],g={};for(const t of rejoues)(g[t.actif]||=[]).push(t);
  const complet=!!r?.devises?.some(d=>d[1]),D=(complet?r.devises.filter(d=>d[1]):Object.entries(g).map(([n,l])=>[n,l.length,...compter(l)])).sort((a,b)=>b[1]-a[1]),T=D.reduce((t,d)=>['Total',t[1]+d[1],t[2]+d[2],t[3]+d[3]],['Total',0,0,0]);
  const R=x=>(x>0?'+':x<0?'−':'')+Math.abs(x).toLocaleString('fr-FR',{maximumFractionDigits:1}),rang=([n,k,q,x],b)=>`<tr><td>${b?`<b>${n}</b>`:esc(n)}</td><td>${k.toLocaleString('fr-FR')}</td><td>${Math.round(q/k*100)} %</td><td>${R(x)}</td></tr>`,tete=n=>`<table><thead><tr><th scope="col">${n}</th><th scope="col">Trades</th><th scope="col">Réussis</th><th scope="col">Résultat, en fois le risque</th></tr></thead><tbody>`;
  const repos=!en||r.attend;$('rj-suite').hidden=en||!r||!rejoues.length||r.statut==='fini'&&T[1]-(r.rates||0)<=rejoues.length&&!aMesurer();$('rj-suite').textContent=r?.statut==='fini'&&T[1]-(r.rates||0)<=rejoues.length?'Ajouter les mesures des critères':'Envoyer les photos restantes';$('rj-suite').disabled=!ok||!mt.etat?.long||r?.statut==='fini'&&aMesurer()&&!mt.etat?.mes||effaceRejeu;
  let h='';if(rejoues.length&&T[1]){const[bas,haut]=fourchette(T[2],T[1]),v=seuilRentable(rejoues).v,q=Math.round(v+1e-6);
    h=`${tete('Devise')}${D.map(d=>rang(d)).join('')}${rang(T,true)}</tbody></table><p style="margin-top:10px"><b>${T[1]<20?'Trop peu de trades pour conclure.':bas>v?'Résultat encourageant.':haut<v?'Le plan perd de l’argent sur cette période.':'Pas encore concluant.'}</b> Taux nécessaire : environ ${q} %. Vrai taux probable : entre ${Math.round(bas)} et ${Math.round(haut)} %.</p>`;
    if(fraisR())h+=`<p><b>Après frais : ${R(T[3]-T[1]*fraisR())} fois le risque.</b> Frais estimés à ${(rules.frais??5).toLocaleString('fr-FR')} % du risque par trade, pour le swap et le glissement.</p>`;
    if(complet&&r.pire?.[0])h+=`<p class="mute">Pire moment : ${r.pire[0]} perte${r.pire[0]>1?'s':''} de suite, et une baisse de ${r.pire[1].toLocaleString('fr-FR',{maximumFractionDigits:1})} fois le risque.</p>`;
    if(complet&&repos&&T[1]>rejoues.length)h+=`<p class="mute">Ces résultats comptent les ${T[1].toLocaleString('fr-FR')} trades. ${rejoues.length} sont déjà dans le journal avec leur photo.</p>`;
    if(r?.unite)h+=`<p class="mute">Chaque trade risque la même somme, environ ${esc(money(r.unite).replace(/^\+/,''))} : c’est votre risque choisi dans MT5. Le lot change selon la distance du stop.</p>`;
    const debut=new Date(r?.cree);debut.setMonth(debut.getMonth()-(r?.mois||0));const courts=complet?r.devises.filter(d=>d[4]*1000>debut.getTime()+60*864e5):[];
    if(r?.ignores?.length)h+=`<p class="loss">Sans ${esc(r.ignores.join(', '))} : MT5 n’a pas pu lire ses anciens prix. Les résultats ci-dessus comptent les autres devises.</p>`;
    if(courts.length)h+=`<p class="mute">Votre courtier n’a pas toute la période : ${courts.map(d=>`${esc(d[0])} depuis ${new Date(d[4]*1000).toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}`).join(', ')}.</p>`;
    if(complet&&r.annees?.length>1&&repos)h+=tete('Année')+[...r.annees].reverse().map(d=>rang([String(d[0]),...d.slice(1)])).join('')+'</tbody></table>'}
  if(rejoues.length&&r?.objectifs?.length===3&&r.objectifs[0][0]&&repos)h+=`<table><thead><tr><th scope="col">Mêmes signaux, autre objectif</th><th scope="col">Réussis</th><th scope="col">Résultat${fraisR()?' après frais':''}, en fois le risque</th></tr></thead><tbody>${r.objectifs.map(([n,g,y],i)=>[n,g,y-n*fraisR(),i]).map(([n,g,x,i])=>`<tr><td>1 / ${['1','1,5','2'][i]}</td><td>${g} sur ${n}${n?`, ${Math.round(g/n*100)} %`:''}</td><td>${(x>0?'+':x<0?'−':'')+Math.abs(x).toLocaleString('fr-FR',{maximumFractionDigits:1})}</td></tr>`).join('')}</tbody></table>`;
  if(r?.filtres?.length===9&&r.filtres[0]&&repos)h+=`<details style="margin-top:10px"><summary>Combien de signaux chaque règle garde</summary><table><tbody>${ETAPES.map((e,i)=>`<tr><td>${e}</td><td>${r.filtres[i].toLocaleString('fr-FR')}</td></tr>`).join('')}</tbody></table></details>`;
  if($('rj-res').dataset.h!==h){$('rj-res').dataset.h=h;$('rj-res').innerHTML=h}
}
const ERRJ={mt5_absent:'MT5 ne répond pas. Ouvrez-le avec le programme actif.',mt5_ancien:'Installez le nouveau programme MT5.',rejeu_existe:'Effacez d’abord les trades du Rejeu précédent.'};
const agirRejeu=async f=>{const qui=uid;try{rejeuDit='';await f(qui)}catch(x){if(uid===qui)rejeuDit=ERRJ[x?.code]||'Échec. Réessayez.'}if(uid===qui)voirRejeu()};
$('rj-ok').onclick=()=>agirRejeu(async()=>{$('rj-ok').disabled=true;rejeuLu=0;mt=await B.lancerRejeu({mois:+$('rj-mois').value,tz:-new Date().getTimezoneOffset()});mtLe=Date.now()});
$('rj-suite').onclick=()=>agirRejeu(async()=>{$('rj-suite').disabled=true;mt=await B.lancerRejeu({reprendre:true});mtLe=Date.now()});
$('rj-stop').onclick=()=>agirRejeu(async()=>{mt=await B.arreterRejeu();mtLe=Date.now();await charger()});
$('rj-non').onclick=()=>{if(!deuxFois($('rj-non'),'Confirmer : effacer le Rejeu'))return;agirRejeu(async qui=>{effaceRejeu=true;try{rejeuDit='Effacement…';voirRejeu();while((await B.effacerRejeu()).reste)if(uid!==qui)return;rejeuDit='';voirRejoues=false;await charger();await chargerMt()}finally{effaceRejeu=false}})};
// Le serveur a inscrit le trade : on y joint la photo préparée, puis on vide Trader
let mtPhoto=null;
async function apresOrdre(id){
  const x=mtPhoto,qui=uid;mtPhoto=null;viderTrader();
  if(x)try{const p=await B.envoyerPhoto(x,qui);try{await B.completer(id,{photo:p},qui)}catch(y){if(y?.code!=='reseau')B.supprimerPhoto(p).catch(()=>{});throw y}}catch{mtDit+=' La photo n’a pas pu être jointe : ajoutez-la depuis l’Historique.';voirMt()}
  if(uid===qui)charger();
}
$('mtS').onclick=e=>{const b=e.target.closest('[data-s]');if(!b||mtEnvoi)return;mtSym=b.dataset.s;const x=mt.etat.symboles.find(x=>x.s===mtSym);if(x&&x.n!==$('vActif').value){const g=sig;resetCmp();sig=g;decocher();listerV(x.n);gate();voirNews()}$('mtP').value='';mtDit='';$('mtM').className='';$('mtS').innerHTML='';voirMt()};
$('mtP').oninput=voirMt;$('mtPl').onclick=()=>{$('mtP').value=$('mtPl').dataset.v;voirMt()};
$('mtO').onclick=async e=>{
  const b=e.target.closest('[data-sens]'),s=mt?.etat?.symboles.find(x=>x.s===mtSym),stop=num($('mtP').value);if(!b||b.disabled||mtEnvoi||!s||restent())return;
  // La confirmation ne vaut que pour ce marché, ce sens et ce stop
  const cle=[mtSym,b.dataset.sens,stop].join();if(b.dataset.cle!==cle){b.dataset.cle=cle;const t=b.dataset.sens==='achat'?'Acheter':'Vendre';b.textContent=`Confirmer : ${t.toLowerCase()} ${s.n}`;mtDit='';$('mtM').className='';$('mtM').textContent=mtDit;setTimeout(()=>{if(b.dataset.cle===cle){delete b.dataset.cle;b.textContent=t}},8000);return}
  delete b.dataset.cle;b.textContent=b.dataset.sens==='achat'?'Acheter':'Vendre';const c=mesConds(),journal={ut:$('vUt').value,date:now(),tz:-new Date().getTimezoneOffset(),sig:vPhoto?sig:'',avis,mes:b.dataset.sens===$('vSens').value&&s.n===$('vActif').value?critMt5():null,conditions:c.length?{n:c.length,manque:[]}:null};mtPhoto=vPhoto;mtEnvoi=true;mtId=crypto.randomUUID();mtDit='Envoi de l’ordre…';$('mtM').className='';const id=mtId;voirMt();
  try{mt=await B.ordreMt5({id,symbole:mtSym,sens:b.dataset.sens,stop,journal},uid);mtLe=Date.now()}
  catch(x){if(x?.code==='reseau')mtDit='Connexion coupée : l’ordre est peut-être parti. Attendez la réponse ou vérifiez dans MT5.';else{mtId='';mtEnvoi=false;mtDit=ERRMT[x?.code]||'L’ordre n’a pas été envoyé. Réessayez.';$('mtM').className='loss'}
    if(mtId)setTimeout(()=>{if(mtId===id){mtId='';mtEnvoi=false;voirMt()}},75000)}
  voirMt();
};
setInterval(()=>{if(uid&&mt?.lie&&!document.hidden&&!saving&&(!$('p-trader').hidden||!$('p-taille').hidden||$('phot').open||!$('p-regl').hidden||Date.now()-mtLe>1e4))chargerMt()},3000); // ailleurs, toutes les 10 secondes : un trade ouvert dans MT5 apparaît seul
$('x-lier').onclick=async()=>{
  if(mt?.lie&&!deuxFois($('x-lier'),'Remplacer l’ancien code'))return;
  try{const c=(await B.lierMt5()).code;$('x-code').textContent=c;$('x-code').hidden=$('x-copier').hidden=false;$('x-msg').textContent='Collez ce code dans CodeLiaison, dans MT5. Il ne sera plus affiché. Ne le partagez avec personne : il permet de se faire passer pour votre MT5.';await chargerMt()}catch{$('x-msg').textContent='Échec. Réessayez.'}
};
$('x-copier').onclick=async()=>{try{await navigator.clipboard.writeText($('x-code').textContent);$('x-msg').textContent='Code copié.'}catch{$('x-msg').textContent='Sélectionnez le code et copiez-le.'}};
$('x-delier').onclick=async()=>{if(!deuxFois($('x-delier'),'Confirmer'))return;try{mt=await B.delierMt5();$('x-code').textContent='';$('x-code').hidden=$('x-copier').hidden=true;$('x-msg').textContent='Liaison coupée. MT5 ne reçoit plus d’ordres.';voirMt();chargerNews(true)}catch{$('x-msg').textContent='Échec. Réessayez.'}};
// Limites de perte : résultat net du jour et de la semaine
function limites(){
  const v=aCompter(false).filter(t=>typeof t.pnl==='number'),j=now().slice(0,10),p={a:j,b:j+'~'};
  return[['du jour',rules.perteJour,p,'aujourd’hui'],['de la semaine',rules.perteSemaine,periode('semaine'),'cette semaine']].filter(x=>x[1]>0).map(([nom,max,q,quandDit])=>({nom,max,perte:Math.max(0,-somme(dans(v,q))),quandDit}));
}
function voirAlerte(){
  const l=limites().filter(x=>x.perte>=x.max*.8).sort((a,b)=>b.perte/b.max-a.perte/a.max)[0],e=$('alerte');e.hidden=!l;if(!l)return;
  const m=l.perte>=l.max;e.className=m?'max':'';e.innerHTML=`<b>${m?`Limite de perte ${l.nom} atteinte`:`Vous approchez de votre limite de perte ${l.nom}`}</b>${esc(plat(l.perte))} perdus ${l.quandDit}, pour une limite de ${esc(plat(l.max))}.${m?' Votre règle dit d’arrêter.':''}`;
}
function historiques(v){
  const p=periode(per,recul),w=dans(v,p).slice().reverse(),g=w.filter(t=>t.pnl>0),l=w.filter(t=>t.pnl<0),n=somme(w);
  const col=(titre,a,c)=>`<div><h3>${titre}</h3><div class="gp tot ${c}"><span>Total (${a.length} trade${a.length>1?'s':''})</span><b>${esc(money(somme(a)))}</b></div>${(toutVoir?a:a.slice(0,20)).map(t=>`<div class="gp"><span>${esc(t.actif)}${t.ut?' '+esc(t.ut):''}<br><span class="mute">${esc(day(quand(t)))} · ${t.sens==='vente'?'Vente':'Achat'}</span></span><b class="${c}">${esc(money(t.pnl))}</b></div>`).join('')||'<p class="mute" style="margin-top:10px">Rien sur cette période.</p>'}</div>`;
  return `<h3 style="margin-top:30px">Historique des gains et des pertes</h3><div class="row seg">${[['semaine','Semaine'],['mois','Mois'],['annee','Année'],['tout','Tout']].map(([k,x])=>`<button data-per="${k}" aria-pressed="${k===per}">${x}</button>`).join('')}</div>
  <div class="nav">${per==='tout'?'':'<button data-va="1" aria-label="Période précédente">←</button>'}<b>${esc(p.n)}<br><span class="${cls(n)}">${etatDe(w,n)}${w.length?' : '+esc(money(n)):''}</span></b>${per==='tout'?'':`<button data-va="-1" aria-label="Période suivante" ${recul?'':'disabled'}>→</button>`}</div>
  <div class="two">${col('Gains',g,'win')}${col('Pertes',l,'loss')}</div>${!toutVoir&&Math.max(g.length,l.length)>20?'<button data-tout style="margin-top:14px">Afficher tous les trades</button>':''}`;
}
$('bil').addEventListener('change',e=>{if(e.target.id==='demoC'){demoAussi=e.target.checked;draw()}});
$('bil').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.per){per=d.per;recul=0;toutVoir=false}else if(d.va)recul=Math.max(0,recul+ +d.va);else if('tout'in d)toutVoir=true;else if(d.mois){calRecul=Math.max(0,calRecul+ +d.mois);calJour=''}else if(d.jour)calJour=calJour===d.jour?'':d.jour;else if('pdf'in d)return rapport();else return;drawBilan();$('bil').querySelector(d.per?`[data-per=${d.per}]`:d.va?`[data-va="${d.va}"]`:d.mois?`[data-mois="${d.mois}"]`:d.jour?`[data-jour="${d.jour}"]`:'x')?.focus({preventScroll:true})};
function drawBilan(){
  drawCapital();
  const a=aCompter(),nd=closed().filter(t=>t.mt5?.demo).length,v=a.filter(t=>typeof t.pnl==='number').sort((x,y)=>quand(x).localeCompare(quand(y)));
  const dm=nd?`<label class="demo"><input type="checkbox" id="demoC"${demoAussi?' checked':''}>Inclure ${nd} trade${nd>1?'s':''} du compte démo</label>`:'';
  if(!a.length){$('bil').innerHTML=dm+'<div class="empty"><h3>Pas encore de trade clôturé</h3><p>La courbe de vos résultats apparaîtra ici.</p></div>';return}
  const sans=a.length-v.length;
  $('bil').innerHTML=`${dm}<div class="per">${[['semaine','Cette semaine'],['mois','Ce mois-ci'],['annee','Cette année']].map(([k,x])=>{const w=dans(v,periode(k)),n=somme(w);return `<article><span class="mute">${x}</span><b class="${cls(n)}">${etatDe(w,n)}${w.length?'<br>'+esc(money(n)):''}</b><span class="mute">${w.length?`${w.length} trade${w.length>1?'s':''} · gains ${esc(money(somme(w.filter(t=>t.pnl>0))))} · pertes ${esc(money(somme(w.filter(t=>t.pnl<0))))}`:'Rien à compter'}</span></article>`}).join('')}</div>${sans?`<p class="mute" style="margin-top:10px">${sans} trade${sans>1?'s clôturés sans montant ne sont pas comptés':' clôturé sans montant n’est pas compté'}.</p>`:''}${calendrier(v)}${v.length?courbeHtml():''}${chiffres(v,a)}${moments(a)}${discipline(a)}${fiabilite(a)}${historiques(v)}`;
  if(v.length)courbe(v);
}
// Calendrier : résultat net de chaque jour
let calRecul=0,calJour='';
const court=n=>(n>0?'+':n<0?'−':'')+(Math.abs(n)>=1e4?Math.abs(n).toLocaleString('fr-FR',{notation:'compact',maximumFractionDigits:1}):Math.round(Math.abs(n)).toLocaleString('fr-FR'));
function calendrier(v){
  const p=periode('mois',calRecul),w=dans(v,p),jours={};for(const t of w)(jours[quand(t).slice(0,10)]||=[]).push(t);
  const [Y,M]=p.a.split('-').map(Number),nb=new Date(Y,M,0).getDate(),vide=(new Date(Y,M-1,1).getDay()+6)%7,auj=now().slice(0,10);let c='';
  for(let j=1;j<=nb;j++){const d=`${p.a.slice(0,8)}${p2(j)}`,l=jours[d],k=d===auj?'auj':'';
    if(!l)c+=`<i class="${k}"${j===1?` style="grid-column-start:${vide+1}"`:''}>${j}</i>`;
    else{const n=somme(l);c+=`<button class="${n>0?'g':n<0?'p':''} ${k}"${j===1?` style="grid-column-start:${vide+1}"`:''} data-jour="${d}" aria-pressed="${d===calJour}" aria-label="${esc(day(d+'T00:00'))}, ${l.length} trade${l.length>1?'s':''}, ${esc(money(n))}">${j}<b>${esc(court(n))}</b></button>`}}
  const l=jours[calJour];
  return `<h3 class="gros">Calendrier</h3><div class="nav"><button data-mois="1" aria-label="Mois précédent">←</button><b>${esc(p.n)}<br><span class="${cls(somme(w))}">${w.length?esc(money(somme(w))):'Aucun trade'}</span></b><button data-mois="-1" aria-label="Mois suivant" ${calRecul?'':'disabled'}>→</button></div>
  <div class="cal">${['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(x=>`<span aria-hidden="true">${x}</span>`).join('')}${c}</div>${l?`<div style="margin-top:12px"><b>${esc(day(calJour+'T00:00'))}</b>${l.map(ligneTrade).join('')}</div>`:''}
  <div class="row"><button data-pdf ${w.length?'':'disabled'}>Rapport PDF du mois</button></div>`;
}
const ligneTrade=t=>`<div class="gp"><span>${esc(t.actif)}${t.ut?' '+esc(t.ut):''} · ${t.sens==='vente'?'Vente':'Achat'}</span><b class="${cls(t.pnl)}">${esc(money(t.pnl))}</b></div>`;

// Courbe du capital, dépôts et retraits compris
const evolution=v=>{
  const cap=typeof rules.capital==='number'?rules.capital:null,e=v.map(t=>({d:quand(t),n:t.pnl,q:t.actif}));
  if(cap!==null)e.push(...mouv.map(m=>({d:m.date,n:m.montant,q:m.montant>0?'Dépôt':'Retrait'})));
  let s=cap||0;return{cap,pts:[{q:'Départ',y:s},...e.sort((a,b)=>a.d.localeCompare(b.d)).map(x=>({...x,y:s=Math.round((s+x.n)*100)/100}))]};
};
const courbeHtml=()=>`<h3 class="gros">${typeof rules.capital==='number'?'Évolution du capital':'Résultat cumulé'}</h3><div id="courbe"><svg id="curve" role="img" aria-label="Courbe de votre ${typeof rules.capital==='number'?'capital':'résultat cumulé'}, trade après trade"></svg><div id="bulle" hidden></div></div>`;
function courbe(v){
  const el=$('curve'),W=el.clientWidth,H=260,{cap,pts}=evolution(v);if(!W)return;
  const y=pts.map(p=>p.y),lo=Math.min(...y),hi=Math.max(...y),f=cap===null?money:plat,Y=n=>28+(hi===lo?.5:(hi-n)/(hi-lo))*(H-56),X=i=>8+i/(y.length-1)*(W-16);
  el.setAttribute('viewBox',`0 0 ${W} ${H}`);
  el.innerHTML=`<line x1="0" x2="${W}" y1="${Y(y[0])}" y2="${Y(y[0])}" stroke="var(--line)"/><polyline fill="none" stroke="var(--link)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${y.map((n,i)=>X(i)+','+Y(n)).join(' ')}"/><g id="viseur" visibility="hidden"><line y1="22" y2="${H-22}" stroke="var(--mute)"/><circle r="6" fill="var(--link)" stroke="var(--bg)" stroke-width="2"/></g><circle id="bout" cx="${X(y.length-1)}" cy="${Y(y.at(-1))}" r="5" fill="var(--link)" stroke="var(--bg)" stroke-width="2"/><text x="4" y="14" font-size="13" fill="var(--mute)">Plus haut ${esc(f(hi))}</text><text x="4" y="${H-5}" font-size="13" fill="var(--mute)">Plus bas ${esc(f(lo))}</text>`;
  const g=$('viseur'),b=$('bulle'),viser=e=>{
    const x=e.clientX-el.getBoundingClientRect().left,i=Math.max(0,Math.min(y.length-1,Math.round((x-8)/(W-16)*(y.length-1)))),p=pts[i];
    g.setAttribute('visibility','visible');g.children[0].setAttribute('x1',X(i));g.children[0].setAttribute('x2',X(i));g.children[1].setAttribute('cx',X(i));g.children[1].setAttribute('cy',Y(p.y));
    b.hidden=false;b.innerHTML=`<b>${esc(f(p.y))}</b>${esc(p.q)}${p.d?` ${esc(money(p.n))}<br><span class="mute">${esc(day(p.d.length>10?p.d:p.d+'T00:00'))}</span>`:''}`;b.style.left=Math.max(0,Math.min(W-b.offsetWidth,X(i)-b.offsetWidth/2))+'px';
  };
  el.onpointermove=el.onpointerdown=viser;el.onpointerleave=()=>{g.setAttribute('visibility','hidden');b.hidden=true};
}

// Chiffres clés
function mesures(v,a){
  const g=v.filter(t=>t.pnl>0),p=v.filter(t=>t.pnl<0),sg=somme(g),sp=-somme(p);let c=0,haut=0,baisse=0,s=0,serie=0;
  for(const t of v){c+=t.pnl;haut=Math.max(haut,c);baisse=Math.max(baisse,haut-c)}
  for(const t of a.filter(fige).sort((x,y)=>quand(x).localeCompare(quand(y)))){s=t.resu==='perdu'?s+1:0;serie=Math.max(serie,s)}
  return{n:v.length,net:somme(v),gm:g.length?sg/g.length:null,pm:p.length?-sp/p.length:null,ratio:sg&&sp?sg/sp:null,moy:v.length?somme(v)/v.length:null,serie,baisse:Math.round(baisse*100)/100};
}
function chiffres(v,a){
  const m=mesures(v,a),x=(t,b,c,s='')=>`<div><span class="mute">${t}</span><b class="${c}">${b}</b>${s?`<span class="mute">${s}</span>`:''}</div>`,e=n=>n===null?'–':esc(money(n));
  return `<h3 class="gros">Chiffres clés</h3><div class="cles">${x('Gain moyen',e(m.gm),'win')}${x('Perte moyenne',e(m.pm),'loss')}${x(`Gagné pour 1 ${esc(rules.dev)} perdu`,m.ratio===null?'–':m.ratio.toLocaleString('fr-FR',{maximumFractionDigits:2})+' '+esc(rules.dev),'',m.ratio===null?'':m.ratio>1?'Au-dessus de 1, vous gagnez':m.ratio<1?'Sous 1, vous perdez':'À l’équilibre')}${x('Résultat moyen par trade',e(m.moy),cls(m.moy))}${x('Plus longue série de pertes',m.serie,'',m.serie>1?'trades perdants à la suite':'')}${x('Plus forte baisse',m.baisse?esc(money(-m.baisse)):'–',m.baisse?'loss':'','Du plus haut au plus bas')}</div>`;
}
// Résultats selon le jour de la semaine et l'heure d'entrée
function moments(a){
  const v=a.filter(t=>typeof t.pnl==='number'),J=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'],jours={},heures={};if(v.length<2)return'';
  for(const t of v){const d=new Date(t.date),j=(d.getDay()+6)%7,h=t.date.slice(11,13);(jours[j]||=[]).push(t);if(!t.date.endsWith('T00:00'))(heures[h]||=[]).push(t)}
  const bloc=(titre,o,nom)=>{const k=Object.keys(o).sort();if(!k.length)return'';const max=Math.max(...k.map(x=>Math.abs(somme(o[x]))),1);
    return `<div class="mom"><b>${titre}</b>${k.map(x=>{const n=somme(o[x]),s=stats(o[x]);return `<div><span>${nom(x)}<small>${o[x].length} trade${o[x].length>1?'s':''}${s.rate===null?'':`, ${s.rate} %`}</small></span><span class="bar"><i class="${n<0?'p':'g'}" style="width:${Math.max(n?2:0,Math.abs(n)/max*100)}%"></i></span><b class="${cls(n)}">${esc(money(n))}</b></div>`}).join('')}</div>`};
  return `<h3 class="gros">Quand vous gagnez et perdez</h3><div class="two" style="margin-top:12px">${bloc('Jour d’entrée',jours,x=>J[x])}${bloc('Heure d’entrée',heures,x=>`${+x} h à ${+x+1} h`)||'<p class="mute">Les trades saisis avec une date passée n’ont pas d’heure.</p>'}</div><p class="mute" style="margin-top:8px">Pourcentage : trades réussis. Avec moins de 10 trades sur une ligne, ne concluez rien.</p>`;
}
// Coût de chaque erreur et respect des conditions
const coutErreurs=a=>{const e={};for(const t of a)for(const x of t.erreurs||[]){const o=e[x]||={x,n:0,s:0};o.n++;o.s+=t.pnl||0}return Object.values(e).map(o=>({...o,s:Math.round(o.s*100)/100})).sort((p,q)=>p.s-q.s)};
function discipline(a){
  const e=coutErreurs(a),c=a.filter(t=>t.conditions&&typeof t.pnl==='number'),oui=c.filter(t=>!t.conditions.manque.length),non=c.filter(t=>t.conditions.manque.length);if(!e.length&&!c.length)return'';
  const l=(t,v)=>{if(!v.length)return'';const s=stats(v);return `<div class="gp"><span>${t}<br><span class="mute">${v.length} trade${v.length>1?'s':''}${s.rate===null?'':`, ${s.rate} % réussis`}</span></span><b class="${cls(s.sum)}">${esc(money(somme(v)))}</b></div>`};
  return `<h3 class="gros">Discipline</h3><div class="two" style="margin-top:12px">${e.length?`<div><b>Ce que vos erreurs coûtent</b>${e.map(o=>`<div class="gp"><span>${esc(o.x)}<br><span class="mute">${o.n} trade${o.n>1?'s':''}</span></span><b class="${cls(o.s)}">${esc(money(o.s))}</b></div>`).join('')}<p class="mute" style="margin-top:8px">Résultat total des trades où vous avez noté l’erreur. Un trade avec deux erreurs compte dans les deux.</p></div>`:''}${c.length?`<div><b>Vos conditions avant d’entrer</b>${l('Toutes respectées',oui)}${l('Au moins une manquante',non)}</div>`:''}</div>`;
}
// Fiabilité : l'avis donné avant l'entrée comparé au vrai résultat
const avisDe=t=>/^Conforme/.test(t.avis?.titre||'')?'oui':/^À éviter/.test(t.avis?.titre||'')?'non':'';
function fiabilite(a){
  const v=a.filter(t=>fige(t)&&avisDe(t)),o=v.filter(t=>avisDe(t)==='oui'),n=v.filter(t=>avisDe(t)==='non'),og=o.filter(t=>t.resu==='gagne').length,np=n.filter(t=>t.resu==='perdu').length,pc=(x,y)=>y?Math.round(x/y*100)+' %':'–';
  return `<h3 class="gros">Fiabilité des avis</h3>${v.length?`<div class="cles"><div><span class="mute">Avis justes</span><b>${pc(og+np,v.length)}</b><span class="mute">${og+np} sur ${v.length}</span></div><div><span class="mute">« Conforme à vos règles »</span><b>${pc(og,o.length)}</b><span class="mute">${og} réussi${og>1?'s':''} sur ${o.length}</span></div><div><span class="mute">« À éviter »</span><b>${pc(np,n.length)}</b><span class="mute">${np} perdant${np>1?'s':''} sur ${n.length}</span></div></div><p class="mute" style="margin-top:8px">${v.length<20?`Seulement ${v.length} avis vérifié${v.length>1?'s':''} : attendez-en au moins 20 avant de conclure.`:'Seuls les trades que vous avez pris sont comptés.'}</p>`:'<p class="mute" style="margin-top:8px">Comparez une photo avant d’entrer, puis clôturez le trade : l’application comptera les avis justes.</p>'}`;
}
// Rapport PDF du mois affiché dans le calendrier
function rapport(){
  const p=periode('mois',calRecul),tous=aCompter(),v=dans(tous.filter(t=>typeof t.pnl==='number'),p).sort((x,y)=>quand(x).localeCompare(quand(y))),a=dans(tous,p);if(!v.length)return;
  const d=creerPdf('Rapport '+p.n),m=mesures(v,a),s=stats(a),G='#5d5b55',coul=n=>n>0?'#08704f':n<0?'#b92a18':'#141413',f=n=>n===null?'–':money(n);let y=64;
  const saut=h=>{if(y+h>800){d.page();y=56}},titre=t=>{saut(60);y+=30;d.texte(t,40,y,{taille:14,gras:true});y+=8};
  d.aplat(0,0,595,8,'#2438c9').texte('Journal de trading',40,y,{taille:22,gras:true});y+=22;d.texte(p.n+(moi?.identifiant?' · '+moi.identifiant:''),40,y,{taille:13,couleur:G});y+=34;
  const cases=[['Résultat net',f(m.net),coul(m.net)],['Trades',String(a.length)],['Réussis',s.rate===null?'–':s.rate+' %'],['Gain moyen',f(m.gm),coul(m.gm)],['Perte moyenne',f(m.pm),coul(m.pm)],[`Gagné pour 1 ${rules.dev} perdu`,m.ratio===null?'–':m.ratio.toLocaleString('fr-FR',{maximumFractionDigits:2})],['Résultat par trade',f(m.moy),coul(m.moy)],['Plus longue série de pertes',String(m.serie)],['Plus forte baisse',m.baisse?money(-m.baisse):'–',coul(-m.baisse)]];
  cases.forEach(([t,b,c],i)=>{const x=40+i%3*175,h=y+Math.floor(i/3)*46;d.texte(t,x,h,{taille:9.5,couleur:G}).texte(b,x,h+17,{taille:15,gras:true,couleur:c||'#141413'})});y+=134;
  if(v.length>1){titre('Résultat cumulé du mois');let c=0;const z=[0,...v.map(t=>c+=t.pnl)],lo=Math.min(...z),hi=Math.max(...z),Y=n=>y+22+(hi===lo?.5:(hi-n)/(hi-lo))*90;d.trait([[40,Y(0)],[555,Y(0)]],'#d5d3cc').trait(z.map((n,i)=>[40+i/(z.length-1)*515,Y(n)]),'#2438c9',2).texte('Plus haut '+money(hi),40,y+12,{taille:9,couleur:G}).texte('Plus bas '+money(lo),40,y+128,{taille:9,couleur:G});y+=134}
  const e=coutErreurs(a);if(e.length){titre('Ce que vos erreurs coûtent');for(const o of e){saut(20);y+=18;d.texte(`${o.x} (${o.n})`,40,y).texte(money(o.s),555,y,{droite:true,gras:true,couleur:coul(o.s)})}}
  titre('Trades');const tete=()=>{y+=18;[['Date',40],['Devise',130],['Sens',220],['Unité',285],['Résultat',350]].forEach(([t,x])=>d.texte(t,x,y,{taille:9,couleur:G}));d.texte('Montant',555,y,{taille:9,couleur:G,droite:true});y+=5;d.trait([[40,y],[555,y]],'#d5d3cc')};tete();
  for(const t of v){if(y+20>800){d.page();y=40;tete()}y+=17;d.texte(day(quand(t)),40,y).texte(t.actif.slice(0,14),130,y).texte(t.sens==='vente'?'Vente':'Achat',220,y).texte(t.ut||'',285,y).texte(RES[t.resu],350,y).texte(money(t.pnl),555,y,{droite:true,gras:true,couleur:coul(t.pnl)})}
  telecharger(d.fin(),`rapport-${p.a.slice(0,7)}.pdf`);
}
addEventListener('resize',()=>{if(!$('p-bilan').hidden)drawBilan()});
$('fCap').onsubmit=async e=>{
  e.preventDefault();const s=$('capital').value.trim(),n=num(s),dit=x=>{$('capP').className='mute';$('capP').textContent=x};
  if(s&&(n===null||n<0))return dit('Le capital doit être un nombre positif.');
  const r={...rules,capital:s?n:null};$('bCap').disabled=true;
  try{await B.enregistrerRegles(r);rules=r;$('capital').blur();showRules();draw()}catch{dit('Échec de l’enregistrement. Réessayez.')}finally{gate()}
};
function showRules(){voirPoints();$('r-sim').value=rules.sim;$('r-n').value=rules.n;$('r-win').value=rules.win;$('r-frais').value=String(rules.frais??5).replace('.',',');$('r-auto').checked=rules.auto!==false;$('r-dev').value=rules.dev;if(document.activeElement!==$('capital'))$('capital').value=typeof rules.capital==='number'?String(rules.capital).replace('.',','):''}
function showDiscipline(){const f=n=>typeof n==='number'?String(n).replace('.',','):'';$('d-jour').value=f(rules.perteJour);$('d-sem').value=f(rules.perteSemaine);$('d-cond').value=mesConds().join('\n');$('d-err').value=mesErreurs().join('\n')}
$('d-form').onsubmit=async e=>{
  e.preventDefault();const lire=(i,n,m)=>[...new Set($(i).value.split('\n').map(x=>x.trim().slice(0,m).trim()).filter(Boolean))].slice(0,n),lim={},dit=x=>{$('d-msg').textContent=x};
  for(const[i,k]of[['d-jour','perteJour'],['d-sem','perteSemaine']]){const t=$(i).value.trim(),n=num(t);if(t&&!(n>0)){dit('La limite doit être un nombre positif.');$(i).focus();return}lim[k]=t?n:null}
  const r={...rules,...lim,conditions:lire('d-cond',10,80),erreurs:lire('d-err',15,40)};$('d-ok').disabled=true;
  try{await B.enregistrerRegles(r);rules=r;showDiscipline();voirListes();draw();dit('Enregistré.')}catch{dit('Échec de l’enregistrement. Réessayez.')}finally{gate()}
};
$('bRules').onclick=async()=>{
  const c=(i,a,b,d)=>{const n=Math.round(num($(i).value)??d);return Math.max(a,Math.min(b,n))},r={...rules,sim:c('r-sim',30,95,60),n:c('r-n',1,100,5),win:c('r-win',1,100,55),frais:Math.max(0,Math.min(50,Math.round((num($('r-frais').value)??5)*10)/10)),auto:$('r-auto').checked,dev:$('r-dev').value.trim()||'$',capital:rules.capital??null};
  try{await B.enregistrerRegles(r);rules=r;showRules();draw();voirRejeu();$('rMsg').textContent='Règles enregistrées.'}catch{$('rMsg').textContent='Échec de l’enregistrement. Réessayez.'}
};
// Laboratoire : cassure de la nuit asiatique sur l'or
let laboDit='';
function voirLabo(){
  const r=mt?.labo,en=!!r&&/^(attente|cours)$/.test(r.statut),ok=!!mt?.connecte&&enLigne;$('lb-bloc').hidden=!mt?.lie;if(!mt?.lie)return;
  $('lb-ok').hidden=en;$('lb-ok').textContent=r?.statut==='fini'?'Refaire le test':'Lancer le test';$('lb-ok').disabled=!ok||!mt.etat?.labo||REJ(mt.rejeu);$('lb-stop').hidden=!en;
  $('lb-msg').textContent=laboDit||(en?!ok?'MT5 ne répond plus. Le test reprendra au début quand il sera rouvert.':r.statut==='attente'?'MT5 va commencer…':`MT5 télécharge les prix de l’or : ${r.lues.toLocaleString('fr-FR')} bougies reçues. Cela peut durer 15 minutes.`:!ok?'Ouvrez MT5 avec le programme actif.':!mt.etat.labo?'Installez le nouveau programme MT5 pour utiliser le laboratoire.':REJ(mt.rejeu)?'Attendez la fin du Rejeu.':r?.souci==='absent'?'L’or n’est pas dans les symboles suivis par MT5. Ajoutez GOLD dans les réglages du programme.':r?.souci?'Les prix de l’or n’ont pas pu être lus. Réessayez quand MT5 est connecté.':'');
  if(r?.statut!=='fini'||r.souci||r.resultats?.length!==32){$('lb-res').innerHTML='';return}
  const t=Criteres.jugerNuit(r.resultats,fraisR()),R=x=>(x>.05?'+':x<-.05?'−':'')+Math.abs(x).toLocaleString('fr-FR',{maximumFractionDigits:1}),l=(nom,x)=>`<tr><td>${nom}</td><td>${x.n.toLocaleString('fr-FR')}</td><td>${x.n?Math.round(x.g/x.n*100)+' %':'–'}</td><td>${x.n?R(x.net):'–'}</td></tr>`,tab=(titre,lignes)=>`<table><thead><tr><th scope="col">${titre}</th><th scope="col">Trades</th><th scope="col">Réussis</th><th scope="col">Résultat</th></tr></thead><tbody>${lignes}</tbody></table>`;
  $('lb-res').innerHTML=`<p style="margin-top:12px"><b>${{passe:'Passe le test.',suivre:'À surveiller : gain sur les deux périodes, mais le hasard peut l’expliquer.',perd:'Ne gagne pas sur les deux périodes.',peu:'Trop peu de trades pour juger.'}[t.verdict]}</b> ${t.verdict==='passe'?'Essayez-la d’abord en démo : ce n’est pas une garantie.':'N’engagez pas d’argent réel sur ces règles.'}</p>
  ${tab('Période',l('2016-2022, l’examen',t.examen)+l('Depuis 2023',t.recent)+l('<b>Total</b>',t.total)+l('Dont achats',t.achats)+l('Dont ventes',t.ventes))}
  <details style="margin-top:12px"><summary>Résultat par année</summary>${tab('Année',t.annees.map(([y,x])=>l(y,x)).join(''))}</details>
  <p class="mute" style="margin-top:8px">Résultats en fois le risque, spread compris et après ${(rules.frais??5).toLocaleString('fr-FR')} % de frais.${r.premiere?` Prix lus depuis le ${new Date(r.premiere*1000).toLocaleDateString('fr-FR',{timeZone:'UTC'})}.`:''}</p>`;
}
const agirLabo=async f=>{const qui=uid;laboDit='';try{const x=await f();if(uid===qui){mt=x;mtLe=Date.now()}}catch(e){if(uid===qui)laboDit=e?.code==='rejeu_cours'?'Attendez la fin du Rejeu.':ERRJ[e?.code]||'Échec. Réessayez.'}if(uid===qui)voirLabo()};
$('lb-ok').onclick=()=>{$('lb-ok').disabled=true;agirLabo(()=>B.lancerLabo())};$('lb-stop').onclick=()=>agirLabo(()=>B.arreterLabo());
// Points des dix critères et optimisation sur les trades passés
const IAP=[['Tendance',25,10],['Dernières bougies',25,10],['Bandes serrées ou larges',20,10],['Position du prix',15,5],['RSI',15,5]];let optim=null;
function voirPoints(){const p=points(),l=(n,q,a,b)=>`<tr><td>${esc(n)}</td><td>${q}</td><td>${a}</td><td>${b}</td></tr>`;
  $('k-tab').innerHTML=`<table><thead><tr><th scope="col">Critère</th><th scope="col">Mesuré par</th><th scope="col">MT5 ouvert</th><th scope="col">MT5 fermé</th></tr></thead><tbody>${IAP.map(([n,a,b])=>l(n,'IA',b,a)).join('')}${Criteres.NOMS.map((n,i)=>l(n,'MT5',p[i],'–')).join('')}</tbody></table>`;$('k-non').hidden=!rules.poids}
const bornesK=(k,[a,b])=>{const f=x=>k===2?`${Math.floor(x)}h${String(Math.floor(x%1*60)).padStart(2,'0')}`:N1(x,2);return[`< ${f(a)}`,`${f(a)} à ${f(b)}`,`> ${f(b)}`]};
function voirOptim(){
  const r=optim;$('k-oui').hidden=r?.etat!=='mieux'||r.poids.join()===points().join();if(!r){$('k-res').innerHTML='';return}
  if(r.etat==='peu'){$('k-res').innerHTML=`<p>Il faut plus de trades avec leurs mesures pour un test sérieux : ${r.n} pour l’instant, environ 300 sont nécessaires, répartis sur toute la période.</p>`;return}
  const j=new Date(r.coupe).toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  $('k-res').innerHTML=`<p style="margin-top:12px"><b>${r.etat==='mieux'?'Meilleure répartition trouvée.':'Aucune meilleure répartition prouvée.'}</b> ${r.etat==='mieux'?`Choisie sur les trades avant ${j}, elle prévoit aussi mieux les résultats des trades suivants : ${Criteres.NOMS.map((n,k)=>`${esc(n)} ${r.poids[k]}`).join(', ')}.`:`Testée sur les trades depuis ${j}, aucune ne fait nettement mieux que les autres. Gardez les points actuels.`}${r.etat!=='mieux'&&!r.departUtile?' Pour l’instant, rien ne prouve non plus que les mesures de MT5 aident à prévoir vos résultats.':''}</p>
  <table><thead><tr><th scope="col">Taux de réussite selon la valeur</th><th scope="col">Basse</th><th scope="col">Moyenne</th><th scope="col">Haute</th><th scope="col">Effet confirmé</th></tr></thead><tbody>${r.criteres.map((c,k)=>`<tr><td>${esc(c.nom)}</td>${c.zones.map(([g,n],q)=>`<td>${n?Math.round(g/n*100)+' %':'–'}<br><span class="mute">${esc(bornesK(k,c.bornes)[q])}</span></td>`).join('')}<td>${c.confirme?'<b>Oui</b>':'Non'}</td></tr>`).join('')}</tbody></table><p class="mute" style="margin-top:8px">${r.n.toLocaleString('fr-FR')} trades analysés. « Oui » : l’écart vu avant ${j} s’est retrouvé après. Les critères 1 à 5 ne sont pas testés ici : il faudrait demander à l’IA de comparer toutes les photos entre elles.</p>`}
$('k-ok').onclick=async()=>{const b=$('k-ok');b.disabled=true;optim=null;voirOptim();
  try{$('k-msg').textContent='Calcul en cours…';await new Promise(f=>setTimeout(f,30));optim=await Criteres.optimiser([...closed(),...rejoues].filter(t=>t.mes&&t.ut==='M30'&&/^(gagne|perdu)$/.test(t.resu)).map(t=>({groupe:t.actif+t.sens,date:t.date,fin:t.fin||t.date,gagne:t.resu==='gagne',mes:t.mes})),p=>{$('k-msg').textContent=`Calcul en cours… ${Math.min(99,Math.round(p*100))} %`;return new Promise(f=>setTimeout(f))});$('k-msg').textContent=''}
  catch(e){console.error(e);$('k-msg').textContent='Le calcul a échoué. Réessayez.'}finally{b.disabled=false;voirOptim()}};
async function garderPoints(p,dit){try{const r={...rules,poids:p};await B.enregistrerRegles(r);rules=r;$('k-msg').textContent=dit}catch{$('k-msg').textContent='Échec de l’enregistrement. Réessayez.'}voirPoints();voirOptim()}
$('k-oui').onclick=()=>garderPoints(optim.poids,'Nouveaux points enregistrés.');$('k-non').onclick=()=>garderPoints(null,'Points de départ rétablis.');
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
  const s=stats(aCompter());$('k1').textContent=aCompter().length;$('k2').textContent=s.rate===null?'–':s.rate+' %';$('k3').textContent=s.nv?money(s.sum):'–';$('k4').textContent=trades.length-closed().length;
  if(!rejoues.length)voirRejoues=false;$('hRejL').hidden=!rejoues.length;$('hRej').checked=voirRejoues;$('hRejN').textContent=`Voir les ${rejoues.length} trades du Rejeu`;
  const lu=voirRejoues?rejoues:trades,ds=devises(lu);if(!ds.some(x=>x[0]===cat))cat='';listerDevises();listerV();voirRejeu();
  $('cats').hidden=!ds.length;$('cats').innerHTML=[['',lu.length],...ds].map(([d,n])=>`<button type="button" data-cat="${esc(d)}" aria-pressed="${d===cat}">${esc(d||'Toutes')} (${n})</button>`).join('');
  voirDoublons();drawList();if(!$('p-bilan').hidden)drawBilan();voirAlerte();gate();
  const an=$('z-an').value,ans=[...new Set(trades.map(t=>t.date.slice(0,4)))].sort().reverse();$('z-an').innerHTML='<option value="">Tout</option>'+ans.map(x=>`<option>${esc(x)}</option>`).join('');$('z-an').value=ans.includes(an)?an:'';
}

// Brouillon : Android peut recharger la page pendant la prise de photo.
const brouillon=()=>{try{sessionStorage.setItem(CLE+'brouillon',JSON.stringify({f:Object.fromEntries(F.map(i=>[i,i==='date'&&!dateChoisie?null:$(i).value])),edit,fin:$('fin').value,c:coches('conds'),e:coches('errs'),v:[$('vActif').value,$('vSens').value,$('vUt').value],prep,o:$('p-trader').hidden?'trade':'trader'}))}catch{}};
$('f').addEventListener('input',brouillon);$('p-trader').addEventListener('change',brouillon);for(const i of['sens','actif','ut','autre'])$(i).addEventListener('change',brouillon);
function reprendre(){
  let d;try{d=JSON.parse(sessionStorage.getItem(CLE+'brouillon'))}catch{}
  if(!d?.f)return;if(d.edit){if(!trades.some(t=>t.id===d.edit))return;load(d.edit)}
  for(const i of F)if(d.f[i]!=null)poser(i,d.f[i]);
  if(d.fin)$('fin').value=d.fin;voirListes(d.c||[],d.e||[]);
  if(d.v){listerV(d.v[0]);$('vSens').value=d.v[1]||'achat';$('vUt').value=d.v[2]||'M30'}prep=d.prep||null;voirPrep();gate();voirNews();if(d.o==='trade')tab('trade');
}

// Données : serveur Cloudflare, avec une copie locale pour consulter l'historique hors connexion.
async function charger(){
  const avant=uid;
  try{
    const {trades:t,regles:r,mouvements:mv,ia:i,moi:m}=await B.donnees();if(avant!==uid)return;ia=i;moi=m;uid=m.id;base=t.map(x=>({...x,actif:classer(x.actif)}));mouv=mv||[];if(r)rules={...rules,...r};enLigne=true;loaded=true;say('');
    try{localStorage.setItem(CLE+uid,JSON.stringify({trades:base,rules,mouv}));localStorage.setItem(CLE+'dernier',uid)}catch{}
  }catch(x){
    if(avant!==uid)return;if(x?.code==='session')return quitter();enLigne=false;
    if(!loaded)try{const c=JSON.parse(localStorage.getItem(CLE+uid));if(c){base=c.trades;mouv=c.mouv||[];rules={...rules,...c.rules};loaded=true}}catch{}
    say(loaded?'Serveur injoignable. Vous consultez la dernière copie de vos trades.':'Impossible de charger vos trades. Vérifiez votre connexion Internet.');
  }
  const qui=uid;await lireAttente();if(uid!==qui)return;
  if(!$('p-regl').contains(document.activeElement)){showRules();showDiscipline();voirIA();voirMoi()}voirListes();draw();envoyer();
  if(!news)try{news=JSON.parse(localStorage.getItem(cleNews()))}catch{}chargerNews();chargerMt();
}
function accueil(){
  $('tete').hidden=$('bOut').hidden=true;$('vide').hidden=false;for(const x of ONGLETS)$('p-'+x).hidden=true;$('p-login').hidden=false;say('');modeEntree('entrer');
  B.etat().then(e=>{$('bMode').hidden=e.installe&&e.inscriptions==='fermees';inscr=e.inscriptions;if(!e.installe)modeEntree('installer')}).catch(x=>{$('inMsg').textContent=ERREUR[x?.code]||''});
}
async function ouvrir(id){
  uid=id;$('p-login').hidden=true;$('tete').hidden=$('bOut').hidden=false;$('vide').hidden=true;tab('trader');say('Chargement de votre historique…');await charger();reprendre();
}
function quitter(){
  vPhoto=null;  try{for(const k of Object.keys(localStorage))if(k.startsWith(CLE))localStorage.removeItem(k);sessionStorage.removeItem(CLE+'brouillon')}catch{}
  const reste=attente.length;uid=null;qPrix=qCap=false;for(const i of['q-prix','q-stop','q-obj','q-cap'])$(i).value='';$('q-risk').value='2';$('q-unite').value='pc';$('q-actif').innerHTML='';$('phot').close();news=null;newsLe=0;voirNews();mt=null;mtEnvoi=false;mtId=mtDit=mtSym='';$('mtP').value=$('mtM').textContent=$('x-code').textContent=$('x-msg').textContent='';$('x-code').hidden=$('x-copier').hidden=true;voirMt();$('n-cle').value=$('n-msg').textContent='';trades=[];rejoues=[];base=[];mouv=[];attente=[];calRecul=0;calJour='';for(const u of vues.values())URL.revokeObjectURL(u);vues.clear();rules={sim:60,n:5,win:55,dev:'$'};loaded=enLigne=false;ia=moi=null;$('ia-cle').value='';$('a-bloc').hidden=$('s-bloc').hidden=true;$('s-form').reset();$('s-msg').textContent='';$('a-liste').innerHTML=$('a-msg').textContent=$('a-code').textContent=$('c-msg').textContent='';$('c-form').reset();for(const k in modeles)delete modeles[k];clearForm();viderTrader();listerV('');$('vSens').value='achat';$('vUt').value='M30';showDiscipline();$('z-msg').textContent=$('d-msg').textContent=$('mvMsg').textContent='';draw();accueil();
  if(reste)$('inMsg').textContent=`${reste} trade${reste>1?'s attendent':' attend'} sur cet appareil : reconnectez-vous avec Internet pour l${reste>1?'es':'’'}${reste>1?' ':''}envoyer.`;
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
  try{const id=entree==='recuperer'?await B.recuperation(nom,m,$('code').value):neuf?await B.inscription(nom,m,$('code').value):await B.connexion(nom,m);try{localStorage.removeItem(SORTIE)}catch{}$('login').reset();$('inMsg').textContent='';await ouvrir(id)}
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
  try{await B.supprimerMonCompte(moi.identifiant,$('c-old').value);for(const a of attente)await Attente.oter(a.id).catch(()=>{});attente=[];quitter();$('inMsg').textContent='Votre compte et votre journal sont supprimés.'}catch(x){$('c-msg').textContent=ERREUR[x?.code]||'Échec. Réessayez.'}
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
// Déconnexion demandée sans Internet : la session du serveur est fermée dès que possible, avant toute réouverture
const SORTIE='journal-sortie';
async function fermerSession(){try{if(!localStorage.getItem(SORTIE))return false}catch{return false}try{await B.deconnexion()}catch(x){if(x?.code!=='session')return true}try{localStorage.removeItem(SORTIE)}catch{}return true}
$('bOut').onclick=async()=>{try{localStorage.setItem(SORTIE,'1')}catch{}await couperNotif();await fermerSession();quitter()};
addEventListener('online',()=>uid?charger():fermerSession());
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&uid&&!ctl&&!saving)charger()});
let inst;addEventListener('beforeinstallprompt',e=>{e.preventDefault();inst=e;$('bInst').hidden=false});
$('bInst').onclick=async()=>{$('bInst').hidden=true;await inst?.prompt()};
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
showRules();showDiscipline();voirListes([],[]);dater();gate();
(async()=>{
  if(await fermerSession())return accueil();
  try{const d=localStorage.getItem(CLE+'dernier');await ouvrir(d||(await B.donnees()).moi.id)}catch{accueil()}
})();
}
