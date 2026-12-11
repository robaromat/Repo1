# Rubik Coach

Web app mobile qui explique, étape par étape, comment résoudre un Rubik's Cube.

## Étape 1 — Scan des faces (fait)

- Viseur caméra (caméra arrière) avec grille 3×3 et aperçu des couleurs en direct.
- Import d'une photo possible si la caméra n'est pas disponible.
- **Aucun schéma de couleurs imposé** : chaque couleur est définie par le centre d'une face. Ça marche avec des cubes pastel ou des teintes proches (bleu clair / bleu foncé, vert / menthe).
- Ordre guidé : 4 faces latérales (même face en haut, quart de tour à gauche), puis le haut et le bas.
- Classification par distance perceptuelle (Lab) aux 6 centres, avec la contrainte de 9 cases par couleur.
- Couleurs d'affichage rehaussées (gain commun + saturation) pour rester lisibles.
- Écran de vérification : patron du cube, correction d'une case au toucher, reprise d'une face.
- Validation complète : nombre de couleurs, coins/arêtes possibles, coin tourné, arête retournée, pièces échangées.
- Le scan est conservé dans le navigateur (localStorage).

À suivre : calcul et explication de la résolution (méthode débutant, couche par couche).

## Lancer

```bash
npm start            # http://localhost:8000
npm test             # tests unitaires (Node ≥ 20)
```

La caméra exige HTTPS (ou `localhost`). Pour tester sur téléphone, héberger le dossier en HTTPS, par exemple avec GitHub Pages.

## Structure

- `index.html`, `css/style.css` : interface
- `js/app.js` : écrans, caméra, capture
- `js/colors.js` : échantillonnage et classification des couleurs
- `js/cube.js` : modèle du cube, ordre de scan, validation, chaîne de facettes (format Kociemba)
