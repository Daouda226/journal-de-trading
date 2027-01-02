# Journal de trading

Application pour enregistrer ses trades avec la photo du graphique, puis comparer un nouveau graphique aux anciens. Site web et application Android (APK), avec les mêmes données. Chaque utilisateur a son compte et son propre journal.

| Partie | Service |
| --- | --- |
| Site et serveur (`public/`, `serveur/`) | Cloudflare Workers |
| Trades et règles | Cloudflare D1 |
| Photos | Petite copie dans Cloudflare Workers KV, grande photo (1 Mo maximum) dans Backblaze B2 |
| Comparaison | Gemini (offre gratuite) ou Claude (payant), au choix dans l'application |
| Fabrication de l'APK (`android/`) | GitHub Actions |

Les noms des menus ci-dessous peuvent changer légèrement.

## 1. Mettre le site en ligne

1. Envoyez ce dépôt sur GitHub, en **privé**.
2. Créez un compte gratuit sur https://dash.cloudflare.com. Restez sur l'offre gratuite : aucune carte n'est nécessaire.
3. Ouvrez **Workers & Pages**, créez une application à partir de votre dépôt GitHub et gardez le nom `journal-de-trading`. Commande de build : vide. Commande de déploiement : `npx wrangler deploy`.
4. Déployez. La base D1 et l'espace KV des photos sont créés automatiquement.
5. Ouvrez l'adresse du site, du type `https://journal-de-trading.votre-nom.workers.dev`, et créez le compte administrateur avec votre code d'installation. Ce code ne sert qu'une fois : seule son empreinte figure dans `serveur/index.js` (`INSTALLATION`, SHA-256 du code sans les tirets).

La clé du serveur se crée toute seule et reste dans la base D1. Les mots de passe et les clés API en dépendent : ne videz pas la table `serveur`.

Si le déploiement ne crée pas la base ou l'espace KV, créez-les dans le tableau de bord. Dans `wrangler.jsonc`, ajoutez `"database_id"` à côté de `"database_name"` et `"id"` à côté de `"binding": "PHOTOS"`, puis redéployez.

## 2. Comptes

- Dans **Réglages > Utilisateurs**, l'administrateur choisit qui peut s'inscrire : avec un code d'invitation (par défaut), tout le monde, ou personne.
- Chaque compte a ses trades, ses photos, son capital, ses règles et sa propre clé d'IA. L'administrateur ne voit pas le journal des autres dans l'application.
- Il n'y a pas d'envoi d'e-mail. Un utilisateur qui oublie son mot de passe demande un mot de passe provisoire à l'administrateur. L'administrateur ajoute d'abord dans Cloudflare un secret `CLE_SECRETE` (20 caractères minimum), dans **Settings > Variables and Secrets**, puis utilise **Mot de passe oublié ?** avec cette valeur.
- Supprimer un compte efface aussi son journal et ses photos.
- Le propriétaire du compte Cloudflare peut techniquement lire la base et les photos. Prévenez vos utilisateurs.

## 3. Stockage des photos (Backblaze)

Sans Backblaze, l'application marche avec 1 Go au total. Pour passer à 10 Go sans carte :

1. Créez un compte sur https://www.backblaze.com/sign-up/cloud-storage-v2.
2. Dans **Buckets**, créez un bucket **Private**.
3. Dans **Application Keys**, ajoutez une clé limitée à ce bucket, avec l'accès **Read and Write**. Backblaze n'affiche `applicationKey` qu'une fois.
4. Dans l'application, connecté en administrateur : **Réglages > Stockage des photos**. Collez `keyID` et `applicationKey`, puis **Connecter Backblaze**.
5. Si des photos existent déjà, touchez **Déplacer**.

L'administrateur règle aussi la limite par compte (500 Mo au départ). Ne supprimez jamais de fichiers directement dans Backblaze.

Formats acceptés : ceux que le navigateur sait lire (JPG, PNG, WebP, GIF, BMP, AVIF, SVG). HEIC n'est lu que par Safari. Chaque photo est convertie en WebP, 2 560 pixels et 1 Mo au maximum.

## 4. Choisir l'IA

Tout se règle dans l'application, onglet **Réglages** :

1. Choisissez **Gemini** (gratuit avec limites, sans carte), **Claude** (payant) ou **Aucune**.
2. Touchez le lien affiché pour créer une clé API, puis collez-la.
3. Touchez **Tester la clé**, choisissez le modèle, puis **Enregistrer**.

**Doublons** : un trade MT5 et une saisie à la main de même devise, même sens et même jour sont signalés avant l'enregistrement et dans l'Historique (`doublons` dans `public/criteres.js`, `reunir` dans `serveur/index.js`).

**Taille** : calcule la taille d'une position d'après le stop et le risque (2 % au départ), avec la valeur du lot donnée par MT5 (`taille` dans `public/criteres.js`).

**Laboratoire** : MT5 teste la cassure de la nuit asiatique sur l'or en M15, règles fixées d'avance. Examen sur 2016-2022, puis contrôle depuis 2023 (`jugerNuit` dans `public/criteres.js`).

**Critères** : `public/criteres.js`. Avec MT5 ouvert et en M30, la ressemblance vaut 40 points pour les photos et 60 pour cinq mesures (pente H4, taille de la cassure, heure, stop, espace libre). Réglages teste ces points sur les trades passés : choix sur les 70 % les plus anciens, contrôle sur le reste (`node tests/criteres.mjs`).

**Trades automatiques** : MT5 signale chaque position ouverte à la main (numéro magique 0). Le serveur l'inscrit une seule fois (table `positions`), demande la photo d'entrée, puis clôture le trade avec le gain net du courtier. Symbole du plan en M30 : photo arrêtée à la dernière bougie fermée avant l'entrée. Avant chaque photo MT5, les lignes horizontales tracées à la main (prix et RSI) sont cachées, puis remises. `EnregistrerManuels=false` coupe cette fonction.

**Décision** : la similitude est calculée à partir de cinq critères notés par l'IA sur les 16 photos les plus proches. L'avis n'est « Conforme » ou « À éviter » que si le taux de réussite dépasse nettement le seuil, marge d'erreur comprise ; sinon il est « Pas concluant ». Le seuil est le taux à dépasser pour gagner, d'après vos gains et pertes moyens en fois le risque (en argent si le risque est inconnu), avec 5 % de frais estimés sur les trades du Rejeu. `node tests/decision.mjs` mesure les erreurs de cette règle.

Vous pouvez y changer aussi la limite d'appels par jour et vos règles de décision. Avec l'offre gratuite de Gemini, Google peut utiliser vos images pour améliorer ses produits : masquez vos informations personnelles.

## 5. Fabriquer l'APK

À faire une seule fois, sur votre Mac, dans le dossier du projet :

```
bash android/creer-cle.sh
```

Ce script crée la clé de signature dans `~/journal-cle-android`. **Gardez une copie de ce dossier** : sans cette clé, une nouvelle version de l'APK ne pourra pas remplacer l'ancienne.

1. Sur GitHub, dans **Settings > Secrets and variables > Actions**, ajoutez deux secrets. Ces commandes copient chaque valeur :
   - `CLE_ANDROID` : `pbcopy < ~/journal-cle-android/cle-base64.txt`
   - `MOT_DE_PASSE_CLE` : `pbcopy < ~/journal-cle-android/mot-de-passe.txt`
2. Dans Cloudflare, ajoutez le secret `EMPREINTE_APK` : `pbcopy < ~/journal-cle-android/empreinte.txt`
3. Sur GitHub, ouvrez **Actions > Fabriquer l'APK > Run workflow** et saisissez l'adresse du site.
4. À la fin, téléchargez `journal-de-trading-apk`. C'est un zip qui contient `journal-de-trading.apk`.
5. Envoyez l'APK sur le téléphone, ouvrez-le et autorisez l'installation depuis cette source.

L'APK affiche le site en plein écran avec le moteur de Chrome, qui doit être installé. Quand le site change, l'application suit : inutile de refaire l'APK, sauf si l'adresse change. Si une barre d'adresse apparaît, vérifiez `EMPREINTE_APK`.

## Limites gratuites

Partagées entre tous les utilisateurs : 1 Go et 1 000 enregistrements par jour dans Cloudflare, 10 Go dans Backblaze, avec des téléchargements gratuits jusqu'à trois fois le volume stocké par mois. L'application limite chacun à 100 photos par jour. Si une limite est atteinte, l'enregistrement échoue, rien n'est facturé.

## Sécurité

- Ne mettez aucun mot de passe ni clé dans le dépôt.
- Les photos ne sont lisibles qu'une fois connecté.
- Les mots de passe ne quittent pas le navigateur : le serveur ne reçoit qu'une preuve dérivée et n'en garde qu'une empreinte.
- Les clés API sont chiffrées dans la base et ne sont jamais renvoyées au navigateur.
- Changer son mot de passe déconnecte ses autres appareils.
- Dix essais ratés par heure au maximum pour un compte depuis une même connexion Internet.

## Trades définitifs

Un trade enregistré comme Réussi ou Perdant ne peut plus être modifié ni supprimé, même par l'API du serveur. L'application demande une confirmation avant. Les trades En cours ou Neutre restent modifiables.

## Calcul de l'avis

1. L'IA décrit le nouveau graphique et le compare aux descriptions des 150 derniers trades clôturés de la même devise, de la même unité de temps et du même sens. Une photo EUR/USD en H1 n'est comparée qu'à des photos EUR/USD en H1.
2. Elle compare ensuite les images les plus proches, sans connaître le résultat des trades.
3. Le code applique vos règles : 60 % de similitude, 5 trades semblables et 55 % de réussite par défaut.

Cet avis résume des trades passés. Il ne prédit pas le marché et n'est pas un conseil financier.

## Hors connexion et sauvegarde

Sans Internet, l'application affiche la dernière copie des trades. Un nouveau trade et ses photos restent sur l'appareil (IndexedDB), puis partent au retour d'Internet, quand l'application est ouverte. Modifier un trade et comparer demandent une connexion. Effacer les données du navigateur efface aussi les trades pas encore envoyés.

**Réglages > Sauvegarde complète** crée un zip : trades (CSV et JSON), photos et une page `journal.html` à lire sans l'application. **Restaurer une sauvegarde** remet les trades absents, sans doublon, dans la limite de 100 photos par jour ; relancer le lendemain reprend la suite. L'export CSV de l'Historique copie les trades, sans les photos.

## Onglets

**Trader** sert avant l'entrée : comparaison à l'historique, conditions à cocher, boutons Acheter et Vendre. Ces boutons restent bloqués tant que toutes les conditions ne sont pas cochées ; changer de devise ou de sens décoche tout. **Enregistrer dans mes trades** reprend la photo, la devise, l'avis et les conditions. **Mes trades** sert à saisir ou clôturer un trade ; l'avis s'efface si la photo, la devise, le sens ou l'unité de temps change.

## Trader avec MetaTrader 5

Les boutons **Acheter** et **Vendre** de l'application envoient une demande au serveur. Le programme `public/JournalDeTrading.mq5`, actif dans MT5 sur un ordinateur, la récupère, vérifie de nouveau le plan, puis passe l'ordre avec stop et objectif.

1. Dans MT5 : **Fichier > Ouvrir le dossier des données**, puis `MQL5/Experts`. Copiez-y `JournalDeTrading.mq5`, ouvrez-le dans MetaEditor et compilez (F7).
2. **Outils > Options > Expert Advisors** : autorisez WebRequest pour l'adresse du site.
3. Glissez le programme sur un graphique. Remplissez `CodeLiaison` (créé dans **Réglages > MetaTrader 5**), `RisquePourcent` et `Symboles`, puis activez **Algo Trading**.

- Un ordre n'est remis qu'une fois, dans les 15 secondes. Le risque se règle seulement dans MT5.
- **Capturer MT5** (ordinateur, programme 1.30 ou plus) : le programme photographie le graphique de la devise et de l'unité choisies. Si ce graphique n'est pas ouvert, il en ouvre un le temps de la photo, avec les bandes et le RSI du plan.
- **Règles vérifiées** (programme 1.40) : tendance H4 (RSI, clôture et pente de la bande du milieu), cassure, compression, RSI M30, horaires, annonces 30 minutes avant et après, bougie de cassure, marché ouvert, limites (une paire de devises à la fois, deux trades avec l'or, 2 pertes par jour, 3 par semaine, heure GMT, tous les trades du compte). Risque de 2 % au plus, objectif d'au moins 1 fois le risque (`GainMinimum`). Un programme plus ancien suit l'ancien plan : le serveur refuse ses ordres.
- **Rejeu du passé** (**Réglages**, programme 2.70) : MT5 cherche les signaux du plan dans son historique de prix, jusqu'à 10 ans. Les résultats comptent tous les trades (par devise, par année, pire moment) ; ils entrent dans le journal avec leur photo, 900 par jour (les plus récents d'abord), puis le programme attend minuit GMT et continue seul. Après un arrêt, une panne ou un redémarrage, seules les photos manquantes partent. Le montant vient du vrai lot, arrondi vers le bas, sur le capital du jour du lancement. Au-delà de 5 ans, « Max. barres » doit être sur Unlimited dans MT5. Une vieille bougie sans spread reçoit le spread moyen. La photo est une vraie capture MT5 (`ALIGN_LEFT` : `ALIGN_RIGHT` montre toujours les derniers prix), coupée par le programme juste après la bougie de cassure ; la valeur actuelle du RSI est effacée. Stop et objectif touchés dans la même bougie : le stop est retenu. Fermeture le vendredi à 20h GMT. Un trade à la fois par devise ; les limites entre devises et les limites de pertes ne sont pas appliquées. La description vient des mesures de MT5, sans IA. Ces trades portent `rejeu` et restent hors du Bilan, du capital, de l'export et de la sauvegarde.
- Une donnée manquante (calendrier, historique, prix) compte comme une règle non respectée.
- Le trade passé par l'application entre seul dans le journal, puis se clôture avec le résultat du courtier, frais compris, même si MT5 était fermé à ce moment-là. Les trades d'un compte démo sont marqués et ne comptent pas dans le Bilan, sauf case cochée.
- **Test sur le passé** : dans MT5, **Affichage > Testeur de stratégie**, choisissez `JournalDeTrading`, un graphique M30 et un modèle « chaque tick ». Le programme prend alors les trades conformes au plan, avec le stop du plan (`TestStop` à 1). Réglez `TestDecalage` (avance du serveur sur GMT). Les annonces économiques sont ignorées : le testeur n'y a pas accès.
- `AutoriserCompteReel` et `GardienActif` sont désactivés au départ. Le gardien ferme les trades manuels hors plan, sans toucher à ceux qui étaient déjà ouverts ; il demande un compte de type hedging.
- `sh tests/mt5.sh` et `python3 tests/mt5.py` testent la logique avec un MetaTrader simulé. Cela ne remplace pas un essai sur compte démo.

## Annonces économiques

Avec MetaTrader 5 relié, aucune clé n'est nécessaire : le programme envoie les annonces importantes de son calendrier. Sinon, il faut une clé Finance Calendar, dont la délivrance peut prendre plusieurs jours. La clé, si elle existe, est prioritaire.

Chaque utilisateur colle sa clé Finance Calendar (offre gratuite « Free Developer », usage personnel) dans **Réglages > Annonces économiques**. Le serveur fait deux demandes par jour et par compte, pour les annonces d'importance haute : États-Unis, zone euro, Allemagne, France, Royaume-Uni et Suisse. L'application avertit 30 minutes avant, selon la devise choisie. Elle ne bloque rien, et le classement peut différer des 3 étoiles d'investing.com. Le lien vers Finance Calendar doit rester visible.

## Notifications

**Réglages > Notifications**, sur chaque appareil. Le serveur prévient quand le plan devient respecté dans MT5 (le signal reste aussi affiché une heure dans l'application), 30 minutes avant une annonce importante (tâche `crons` de `wrangler.jsonc`, toutes les 5 minutes) et quand MT5 clôture un trade. Le message ne passe pas par Google : l'application le lit sur le serveur. Les clés VAPID se créent seules et restent dans la table `serveur`. Se déconnecter les coupe.

## Discipline et bilan

- **Réglages > Discipline** : perte maximale par jour et par semaine (alerte à 80 % et à 100 % du résultat net), conditions à cocher avant d'entrer, erreurs à suivre. L'application avertit, elle ne bloque pas.
- Le compte administrateur reçoit une fois le plan de `serveur/plan.js` (conditions et erreurs). Les autres comptes partent sans conditions.
- À la clôture : date de clôture, erreurs et photo de sortie. Ensuite, un trade Réussi ou Perdant est définitif ; seule une photo manquante peut être ajoutée, une fois, depuis l'Historique.
- Le Bilan classe chaque trade à sa date de clôture. Les dépôts et retraits changent le capital, pas les résultats.
- Le rapport PDF porte sur le mois affiché dans le calendrier.

## Tests

Node 22 ou plus récent ; Python, Playwright et Pillow pour l'interface.

```
node tests/serveur.mjs
python3 tests/interface.py
python3 tests/nouveautes.py
node tests/sw.mjs
```

## Première version

`version-claude/` contient la version qui tourne comme artifact Claude.
