# Rubik Coach

Web app mobile qui explique, étape par étape, comment résoudre un Rubik's Cube.

## Étape 1 — Scan des faces (fait)

- Viseur caméra (caméra arrière) avec grille 3×3 et aperçu des couleurs en direct.
- Import d'une photo possible si la caméra n'est pas disponible.
- **Aucun schéma de couleurs imposé** : chaque couleur est définie par le centre d'une face. Ça marche avec des cubes pastel ou des teintes proches (bleu clair / bleu foncé, vert / menthe).
- Ordre guidé : 4 faces latérales (même face en haut, quart de tour à gauche), puis le haut et le bas.
- Reconnaissance robuste (`js/recognize.js`) :
  - calibrage par photo (exposition et balance des blancs propres à chaque prise) ;
  - logique du cube : chaque coin et chaque arête doit être une vraie pièce, une seule fois, avec orientations et parité possibles (algorithme hongrois) : les erreurs isolées sont corrigées ;
  - cases douteuses ou corrigées affichées en pointillés.
- Exposition et balance des blancs de la caméra figées après la 1re photo (si le téléphone le permet).
- Couleurs d'affichage rehaussées (gain commun + saturation) pour rester lisibles.
- Écran de vérification : patron du cube, correction d'une case au toucher, reprise d'une face.
- Validation complète : nombre de couleurs, coins/arêtes possibles, coin tourné, arête retournée, pièces échangées.
- Le scan est conservé dans le navigateur (localStorage).

## Étape 2 — Résolution pas à pas (fait)

Méthode débutant, couche par couche, **sans jamais retourner le cube** pendant la résolution.
L'app essaie les 24 façons de tenir le cube et choisit celle qui **conserve le plus d'étapes déjà faites**, puis la plus courte (`js/orient.js`) ; elle indique alors quelle face mettre devant, en haut et en bas.

1. Croix du bas
2. Coins du bas (R U R' U')
3. Deuxième couronne (U R U' R' U' F' U F et son symétrique)
4. Croix du haut (F R U R' U' F')
5. Arêtes du haut (R U R' U R U2 R')
6. Coins du haut à leur place (U R U' L' U R' U' L)
7. Orientation des coins du haut (R' D' R D)

Chaque mouvement est montré sur un cube 3D (flèche de sens + vue de dessous) avec une phrase explicative.
Mode **lecture** : les mouvements défilent seuls (lent / normal / rapide) et la lecture s'arrête au début de l'étape suivante, pour lire son explication. Barre d'espace = lecture / pause.
Chaque sous-objectif est trouvé par une recherche en largeur sur les formules de la méthode : environ 140 mouvements en moyenne, calcul en ~10 ms.

## Installer sur Android

L'app est une PWA : une fois publiée, ouvre son adresse dans **Chrome sur Android**, puis touche
« 📲 Installer l'application » sur l'écran d'accueil (ou menu ⋮ → « Ajouter à l'écran d'accueil »).
Elle s'ouvre alors en plein écran, avec son icône, et fonctionne hors ligne.

## Publier (GitHub Pages)

Le workflow `.github/workflows/pages.yml` lance les tests puis publie le site à chaque push.
À activer une fois : **Settings → Pages → Source : GitHub Actions**.
GitHub Pages sur un dépôt privé demande un compte GitHub Pro ; sinon, rendre le dépôt public.

## Lancer en local

```bash
npm start            # http://localhost:8000
npm test             # tests unitaires (Node ≥ 20)
```

La caméra exige HTTPS (ou `localhost`). Pour tester sur téléphone, héberger le dossier en HTTPS, par exemple avec GitHub Pages.

## Structure

- `index.html`, `css/style.css` : interface
- `js/app.js` : écrans, caméra, capture
- `js/colors.js` : échantillonnage et classification des couleurs
- `js/cube.js` : ordre de scan, validation, chaîne de facettes (format Kociemba)
- `js/cubie.js` : modèle coins/arêtes et mouvements
- `js/solver.js` : méthode débutant
- `js/orient.js` : choix de la meilleure prise en main
- `js/render.js` : cube 3D en SVG, flèches et description des mouvements
