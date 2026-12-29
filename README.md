# Journal de trading

Application hybride pour enregistrer ses trades avec la photo du graphique, puis comparer un nouveau graphique aux anciens. Le même code sert de site web et d'application installée sur Android (PWA).

| Partie | Technologie | Hébergement |
| --- | --- | --- |
| Interface (`public/`) | HTML, CSS, JavaScript, sans compilation | Cloudflare Pages, gratuit |
| Trades, compte, photos | PostgreSQL, Auth et Storage | Supabase, gratuit |
| Comparaison (`supabase/functions/analyse`) | Fonction serveur et API Claude | Supabase, plus crédit API Claude payant |

## Mise en ligne

Les noms des menus peuvent changer légèrement.

### 1. Base de données (Supabase)

1. Créez un projet sur https://supabase.com avec l'offre gratuite.
2. Ouvrez **SQL Editor**, collez tout le contenu de `supabase/migrations/20261229000000_journal.sql`, puis cliquez sur **Run**. Une seule fois suffit.
3. Dans **Authentication > Users**, choisissez **Add user > Create new user**. Saisissez votre e-mail et un mot de passe solide, et cochez la confirmation automatique.
4. Dans **Authentication > Sign In / Providers**, désactivez **Allow new users to sign up**. Vous serez ainsi le seul utilisateur.

### 2. Comparaison (API Claude)

1. Sur https://platform.claude.com, ajoutez du crédit et créez une clé API. Fixez-y aussi une limite de dépense.
2. Dans Supabase, ouvrez **Edge Functions > Secrets** et ajoutez `ANTHROPIC_API_KEY` avec votre clé.
3. Dans **Edge Functions**, créez une fonction dans l'éditeur en ligne, nommée exactement `analyse`. Collez le contenu de `supabase/functions/analyse/index.ts` et déployez. Laissez la vérification JWT activée.

Secrets facultatifs : `LIMITE_JOUR` (60 appels par jour par défaut ; une comparaison en utilise 2 ou 3) et `MODELE` (`claude-sonnet-5-6` par défaut).

Sans cette étape, tout fonctionne sauf la comparaison.

### 3. Relier l'interface

Dans Supabase, copiez l'adresse du projet et la clé **publishable** (Settings > API Keys) dans `public/config.js`. Ces deux valeurs sont publiques, les règles de la base protègent les données.

Ne mettez jamais dans ce dépôt la clé API Claude ni une clé `sb_secret_…`.

```
git add public/config.js
git commit -m "Configuration Supabase"
git push
```

### 4. Mettre le site en ligne (Cloudflare Pages)

1. Sur https://dash.cloudflare.com, ouvrez **Workers & Pages**, créez un projet **Pages** et reliez ce dépôt GitHub.
2. Framework : aucun. Commande de build : vide. Dossier de sortie : `public`.
3. Déployez. Chaque `git push` mettra ensuite le site à jour.

### 5. Installer sur Android

Ouvrez l'adresse du site dans Chrome, connectez-vous, puis touchez **Installer** ou le menu ⋮ > **Ajouter à l'écran d'accueil**.

## Hors connexion

L'application s'ouvre et affiche la dernière copie des trades, sans les photos. L'enregistrement et la comparaison demandent Internet.

## Calcul de l'avis

1. Claude décrit le nouveau graphique et le compare aux descriptions des 150 derniers trades clôturés du même sens.
2. Il compare ensuite les images les plus proches, sans connaître le résultat des trades.
3. Le code applique vos règles : 60 % de similitude, 5 trades semblables et 55 % de réussite par défaut.

Cet avis résume des trades passés. Il ne prédit pas le marché et n'est pas un conseil financier.

## Sauvegarde

L'export CSV copie les trades, sans les photos. Pour les photos, téléchargez de temps en temps le dossier `graphiques` depuis Supabase Storage.

## Tests

```
node tests/fonction.mjs
python3 tests/interface.py
psql -v ON_ERROR_STOP=1 -f tests/base.sql
```

Le test SQL se lance sur un PostgreSQL vide, jamais sur votre base Supabase.

## Première version

`version-claude/` contient la version qui tourne comme artifact Claude.
