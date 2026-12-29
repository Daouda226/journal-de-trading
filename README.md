# Journal de trading

Application web pour enregistrer ses trades avec la photo du graphique, puis comparer un nouveau graphique aux anciens.

## Fonctions

- Saisie d'un trade : photo, actif, sens, prix, date, résultat, montant, commentaires
- Comparaison d'une nouvelle photo avec les trades clôturés du même sens
- Avis calculé à partir des trades semblables et de seuils modifiables
- Historique avec recherche, bilan et export CSV

## Où l'application fonctionne

Tout le code est dans `index.html`. L'application est conçue pour tourner comme artifact Claude. Elle utilise quatre services fournis par `window.claude` :

| Service | Rôle |
| --- | --- |
| `db` | Trades (`trades/<id>`) et règles (`config/regles`) |
| `assets` | Photos des graphiques |
| `sample` | Lecture et comparaison des images par Claude |
| `downloads` | Export CSV |

Ouverte hors de Claude, la page s'affiche, mais la sauvegarde et la comparaison ne fonctionnent pas. Pour l'héberger ailleurs, il faut remplacer ces services par un serveur, une base de données, un stockage d'images et l'API Claude. La clé API doit rester sur le serveur.

Autorisations déclarées pour l'artifact :

```json
{
  "db": { "rules": [{ "path": "", "read": "owner", "write": "owner" }] },
  "assets": {},
  "downloads": {},
  "sample": { "images": true }
}
```

## Calcul de l'avis

1. Claude décrit le nouveau graphique et le compare aux descriptions des 150 derniers trades clôturés du même sens.
2. Il compare ensuite les images les plus proches, sans connaître le résultat des trades.
3. Le code applique les règles : 60 % de similitude, 5 trades semblables et 55 % de réussite par défaut.

Cet avis résume des trades passés. Il ne prédit pas le marché et n'est pas un conseil financier.

## Test

Le test simule les services de Claude et parcourt l'application sur ordinateur et sur mobile. Il demande Python, Playwright (avec Chromium) et Pillow.

```
python3 tests/test_parcours.py
```

## Données

Les trades et les photos ne sont pas dans ce dépôt. Ils restent dans l'artifact.
