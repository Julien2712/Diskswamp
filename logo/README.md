# Logo & icône

Remplace ces fichiers (mêmes noms), puis lance `npm run logo` :

| Fichier                 | Utilisation                                                        |
| ----------------------- | ------------------------------------------------------------------ |
| `logo.svg` / `logo.png` | Logo de la barre latérale. Dessin **blanc** : il est posé sur une pastille de la couleur de l'app. |
| `icone.svg` / `icone.png` | Icône de l'application (fenêtre, installeurs). PNG carré, ≥ 512×512. |

Les noms anglais `icon.svg` / `icon.png` fonctionnent aussi. `npm run dev`, `build` et `dist`
lancent la synchronisation automatiquement ; electron-builder déduit les `.ico` / `.icns` de `build/icon.png`.
