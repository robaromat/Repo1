// Modèle du cube : faces, ordre de scan, conversion et validation.
//
// L'app ne suppose aucun schéma de couleurs : une « couleur » est identifiée
// par la face dont le centre a cette couleur (U, R, F, D, L ou B). Chaque case
// vaut donc une lettre de face, et le cube résolu a toutes les cases de la
// face U à « U », etc.
//
// Chaque face est stockée en 9 cases, ligne par ligne, telle que vue sur la
// photo en suivant SCAN_ORDER. Cette orientation correspond à l'ordre des
// facettes de Kociemba (U R F D L B), ce qui permettra de brancher un solveur.

export const FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'];

export const FACE_NAMES = {
  U: 'Haut', R: 'Droite', F: 'Avant', D: 'Bas', L: 'Gauche', B: 'Arrière',
};

// `chip(face)` renvoie une pastille HTML de la couleur du centre de cette face.
export const SCAN_ORDER = [
  {
    face: 'F',
    instruction: () => 'Choisis une face pour commencer : ce sera l\'<b>avant</b>. '
      + 'Tiens-la face à toi et retiens la face <b>du haut</b> : elle doit rester en haut pour les 4 premières photos.',
  },
  {
    face: 'R',
    instruction: (chip) => `Fais pivoter le cube d'un quart de tour vers la gauche (la face ${chip('F')} part à gauche). Le haut ne bouge pas.`,
  },
  {
    face: 'B',
    instruction: (chip) => `Encore un quart de tour vers la gauche (la face ${chip('R')} part à gauche). Le haut ne bouge pas.`,
  },
  {
    face: 'L',
    instruction: (chip) => `Encore un quart de tour vers la gauche (la face ${chip('B')} part à gauche). Le haut ne bouge pas.`,
  },
  {
    face: 'U',
    instruction: (chip) => `Remets la face ${chip('F')} face à toi, puis bascule le cube vers toi : `
      + `la face du <b>haut</b> te regarde et ${chip('F')} se retrouve en bas.`,
  },
  {
    face: 'D',
    instruction: (chip) => `Remets la face ${chip('F')} face à toi, puis bascule le cube vers l'arrière : `
      + `la face du <b>bas</b> te regarde et ${chip('F')} se retrouve en haut.`,
  },
];

// Indices des facettes (0..53, ordre U R F D L B) de chaque coin et arête,
// la première facette étant celle sur U/D (coins) ou U/D puis F/B (arêtes).
const CORNERS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CORNER_FACES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGES = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const EDGE_FACES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** Concatène les faces (objet {U:[9 couleurs], ...}) dans l'ordre U R F D L B. */
export function toColorArray(faces) {
  return FACE_ORDER.flatMap((f) => faces[f]);
}

/**
 * Chaîne de facettes au format Kociemba ("UUUUUUUUURRR...") : chaque couleur
 * est remplacée par la face dont le centre a cette couleur.
 */
export function toFaceletString(faces) {
  const colorToFace = {};
  for (const f of FACE_ORDER) colorToFace[faces[f][4]] = f;
  return toColorArray(faces).map((c) => colorToFace[c]).join('');
}

function permutationParity(perm) {
  const seen = new Array(perm.length).fill(false);
  let parity = 0;
  for (let i = 0; i < perm.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = perm[j]) { seen[j] = true; len++; }
    parity ^= (len - 1) & 1;
  }
  return parity;
}

const describe = (letters) => letters.map((f) => `couleur ${FACE_NAMES[f].toLowerCase()}`).join(' / ');

/**
 * Vérifie qu'un cube scanné est cohérent et résoluble.
 * @param faces {U:[...9], R:[...], ...} : couleurs quelconques (ou null si inconnue)
 * @returns {{ok:boolean, errors:string[]}}
 */
export function validateCube(faces) {
  const errors = [];
  const all = toColorArray(faces);

  if (all.some((c) => !c)) {
    return { ok: false, errors: ['Certaines cases n\'ont pas de couleur.'] };
  }

  const centers = FACE_ORDER.map((f) => faces[f][4]);
  if (new Set(centers).size !== 6) {
    return { ok: false, errors: ['Les 6 centres doivent avoir 6 couleurs différentes.'] };
  }

  const s = toFaceletString(faces);
  if (s.includes('undefined')) {
    return { ok: false, errors: ['Certaines cases ont une couleur qui n\'est celle d\'aucun centre.'] };
  }

  const counts = Object.fromEntries(FACE_ORDER.map((f) => [f, 0]));
  for (const f of s) counts[f]++;
  const wrong = FACE_ORDER.filter((f) => counts[f] !== 9);
  if (wrong.length) {
    return {
      ok: false,
      errors: ['Chaque couleur doit apparaître 9 fois : '
        + wrong.map((f) => `couleur ${FACE_NAMES[f].toLowerCase()} ×${counts[f]}`).join(', ') + '.'],
    };
  }

  // Coins
  const cornerPerm = [];
  let twist = 0;
  for (let slot = 0; slot < 8; slot++) {
    const f = CORNERS[slot].map((i) => s[i]);
    const ori = f.findIndex((x) => x === 'U' || x === 'D');
    // Les couleurs doivent se suivre dans le sens horaire, comme sur une vraie pièce.
    const cyc = ori < 0 ? '' : [0, 1, 2].map((n) => f[(n + ori) % 3]).join('');
    const piece = CORNER_FACES.indexOf(cyc);
    if (ori < 0 || piece < 0) {
      errors.push(`Coin impossible (${describe(f)}).`);
      continue;
    }
    cornerPerm.push(piece);
    twist += ori;
  }

  // Arêtes
  const edgePerm = [];
  let flip = 0;
  for (let slot = 0; slot < 12; slot++) {
    const f = EDGES[slot].map((i) => s[i]);
    const piece = EDGE_FACES.findIndex((p) => p === f.join('') || p === f[1] + f[0]);
    if (piece < 0) {
      errors.push(`Arête impossible (${describe(f)}).`);
      continue;
    }
    edgePerm.push(piece);
    flip += EDGE_FACES[piece][0] === f[0] ? 0 : 1;
  }
  if (errors.length) return { ok: false, errors };

  if (new Set(cornerPerm).size !== 8) errors.push('Un même coin apparaît deux fois.');
  if (new Set(edgePerm).size !== 12) errors.push('Une même arête apparaît deux fois.');
  if (errors.length) return { ok: false, errors };

  if (twist % 3 !== 0) errors.push('Un coin semble tourné sur lui-même : vérifie les couleurs des coins.');
  if (flip % 2 !== 0) errors.push('Une arête semble retournée : vérifie les couleurs des arêtes.');
  if (permutationParity(cornerPerm) !== permutationParity(edgePerm)) {
    errors.push('Deux pièces semblent échangées : vérifie les couleurs.');
  }

  return { ok: errors.length === 0, errors };
}

/** Cube résolu (chaque case porte la lettre de sa face). */
export function solvedFaces() {
  return Object.fromEntries(FACE_ORDER.map((f) => [f, new Array(9).fill(f)]));
}
