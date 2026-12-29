# Journal de trading

Application pour enregistrer ses trades avec la photo du graphique, puis comparer un nouveau graphique aux anciens. Site web et application Android (APK), avec les mêmes données.

| Partie | Service |
| --- | --- |
| Site et serveur (`public/`, `serveur/`) | Cloudflare Workers |
| Trades et règles | Cloudflare D1 |
| Photos | Cloudflare Workers KV |
| Comparaison | Gemini (offre gratuite) ou Claude (payant), au choix dans l'application |
| Fabrication de l'APK (`android/`) | GitHub Actions |

Les noms des menus ci-dessous peuvent changer légèrement.

## 1. Mettre le site en ligne

1. Envoyez ce dépôt sur GitHub, en **privé**.
2. Créez un compte gratuit sur https://dash.cloudflare.com. Restez sur l'offre gratuite : aucune carte n'est nécessaire.
3. Ouvrez **Workers & Pages**, créez une application à partir de votre dépôt GitHub et gardez le nom `journal-de-trading`. Commande de build : vide. Commande de déploiement : `npx wrangler deploy`.
4. Déployez. La base D1 et l'espace KV des photos sont créés automatiquement.
5. Dans les réglages du Worker, section **Variables and Secrets**, ajoutez `MOT_DE_PASSE` de type **Secret** : votre mot de passe pour ouvrir l'application, 12 caractères minimum.
6. Ouvrez l'adresse du site, du type `https://journal-de-trading.votre-nom.workers.dev`, et connectez-vous.

Si le déploiement ne crée pas la base ou l'espace KV, créez-les dans le tableau de bord. Dans `wrangler.jsonc`, ajoutez `"database_id"` à côté de `"database_name"` et `"id"` à côté de `"binding": "PHOTOS"`, puis redéployez.

## 2. Choisir l'IA

Tout se règle dans l'application, onglet **Réglages** :

1. Choisissez **Gemini** (gratuit avec limites, sans carte), **Claude** (payant) ou **Aucune**.
2. Touchez le lien affiché pour créer une clé API, puis collez-la.
3. Touchez **Tester la clé**, choisissez le modèle, puis **Enregistrer**.

Vous pouvez y changer aussi la limite d'appels par jour et vos règles de décision. Avec l'offre gratuite de Gemini, Google peut utiliser vos images pour améliorer ses produits : masquez vos informations personnelles.

## 3. Fabriquer l'APK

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

Photos : 1 Go au total et 1 000 enregistrements par jour. Si une limite est atteinte, l'enregistrement échoue, rien n'est facturé.

## Sécurité

- Ne mettez aucun mot de passe ni clé dans le dépôt.
- Les photos ne sont lisibles qu'une fois connecté.
- Les clés API sont chiffrées dans la base et ne sont jamais renvoyées au navigateur.
- Changer `MOT_DE_PASSE` déconnecte tous les appareils et oblige à saisir de nouveau les clés API.
- Dix essais de mot de passe par heure au maximum pour une même connexion Internet.

## Trades définitifs

Un trade enregistré comme Réussi ou Perdant ne peut plus être modifié ni supprimé, même par l'API du serveur. L'application demande une confirmation avant. Les trades En cours ou Neutre restent modifiables.

## Calcul de l'avis

1. L'IA décrit le nouveau graphique et le compare aux descriptions des 150 derniers trades clôturés de la même devise, de la même unité de temps et du même sens. Une photo EUR/USD en H1 n'est comparée qu'à des photos EUR/USD en H1.
2. Elle compare ensuite les images les plus proches, sans connaître le résultat des trades.
3. Le code applique vos règles : 60 % de similitude, 5 trades semblables et 55 % de réussite par défaut.

Cet avis résume des trades passés. Il ne prédit pas le marché et n'est pas un conseil financier.

## Hors connexion et sauvegarde

Sans Internet, l'application affiche la dernière copie des trades. L'enregistrement et la comparaison demandent une connexion. L'export CSV copie les trades, sans les photos.

## Tests

Node 22 ou plus récent ; Python, Playwright et Pillow pour l'interface.

```
node tests/serveur.mjs
python3 tests/interface.py
```

## Première version

`version-claude/` contient la version qui tourne comme artifact Claude.
