// Modèle du cube : faces, ordre de scan, conversion et validation.
//
// Convention (schéma de couleurs standard) :
//   U = blanc, F = vert, R = rouge, B = bleu, L = orange, D = jaune.
// Chaque face est stockée en 9 cases, ligne par ligne, telle que vue sur la photo
// en suivant les instructions de SCAN_ORDER. Cette orientation correspond à
// l'ordre des facettes de Kociemba (U R F D L B), ce qui permettra de brancher
// un solveur directement.

export const COLORS = ['W', 'Y', 'R', 'O', 'B', 'G'];

export const COLOR_INFO = {
  W: { name: 'Blanc', hex: '#f4f4f5' },
  Y: { name: 'Jaune', hex: '#ffd500' },
  R: { name: 'Rouge', hex: '#c8102e' },
  O: { name: 'Orange', hex: '#ff6a00' },
  B: { name: 'Bleu', hex: '#0046ad' },
  G: { name: 'Vert', hex: '#009b48' },
};

export const FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'];

export const FACE_NAMES = {
  U: 'Haut', R: 'Droite', F: 'Avant', D: 'Bas', L: 'Gauche', B: 'Arrière',
};

export const SCAN_ORDER = [
  {
    face: 'F', center: 'G',
    instruction: 'Tiens le cube avec le centre <b>vert</b> face à toi et le centre <b>blanc</b> en haut.',
  },
  {
    face: 'R', center: 'R',
    instruction: 'Fais pivoter le cube d\'un quart de tour vers la gauche : le centre <b>rouge</b> face à toi, le <b>blanc</b> toujours en haut.',
  },
  {
    face: 'B', center: 'B',
    instruction: 'Encore un quart de tour vers la gauche : le centre <b>bleu</b> face à toi, le <b>blanc</b> en haut.',
  },
  {
    face: 'L', center: 'O',
    instruction: 'Encore un quart de tour vers la gauche : le centre <b>orange</b> face à toi, le <b>blanc</b> en haut.',
  },
  {
    face: 'U', center: 'W',
    instruction: 'Remets le <b>vert</b> face à toi, puis bascule le cube vers toi : le <b>blanc</b> face à toi, le <b>vert</b> en bas.',
  },
  {
    face: 'D', center: 'Y',
    instruction: 'Remets le <b>vert</b> face à toi, puis bascule le cube vers l\'arrière : le <b>jaune</b> face à toi, le <b>vert</b> en haut.',
  },
];

// Indices des facettes (0..53, ordre U R F D L B) de chaque coin et arête,
// la première facette étant celle sur U/D (coins) ou U/D puis F/B (arêtes).
const CORNERS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CORNER_FACES = [
  'URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB',
];
const EDGES = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const EDGE_FACES = [
  'UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR',
];

/** Concatène les faces (objet {U:[9 couleurs], ...}) dans l'ordre U R F D L B. */
export function toColorArray(faces) {
  return FACE_ORDER.flatMap((f) => faces[f]);
}

/**
 * Chaîne de facettes au format Kociemba ("UUUUUUUUURRR...") :
 * chaque couleur est remplacée par la face dont le centre a cette couleur.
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

/**
 * Vérifie qu'un cube scanné est cohérent et résoluble.
 * @param faces {U:[...9], R:[...], ...} couleurs W/Y/R/O/B/G (ou null si inconnue)
 * @returns {{ok:boolean, errors:string[]}}
 */
export function validateCube(faces) {
  const errors = [];
  const all = toColorArray(faces);

  if (all.some((c) => !c)) {
    return { ok: false, errors: ['Certaines cases n\'ont pas de couleur.'] };
  }

  const counts = Object.fromEntries(COLORS.map((c) => [c, 0]));
  for (const c of all) counts[c]++;
  const wrong = COLORS.filter((c) => counts[c] !== 9);
  if (wrong.length) {
    errors.push('Chaque couleur doit apparaître 9 fois : ' +
      wrong.map((c) => `${COLOR_INFO[c].name} ×${counts[c]}`).join(', ') + '.');
  }

  const centers = FACE_ORDER.map((f) => faces[f][4]);
  if (new Set(centers).size !== 6) {
    errors.push('Les 6 centres doivent avoir 6 couleurs différentes.');
  }
  if (errors.length) return { ok: false, errors };

  const s = toFaceletString(faces);

  // Coins
  const cornerPerm = [];
  let twist = 0;
  for (let slot = 0; slot < 8; slot++) {
    const f = CORNERS[slot].map((i) => s[i]);
    const ori = f.findIndex((x) => x === 'U' || x === 'D');
    const key = [...f].sort().join('');
    const piece = CORNER_FACES.findIndex((p) => [...p].sort().join('') === key);
    if (ori < 0 || piece < 0) {
      errors.push(`Coin impossible (${f.map((x) => COLOR_INFO[faces[x][4]].name).join(' / ')}).`);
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
      errors.push(`Arête impossible (${f.map((x) => COLOR_INFO[faces[x][4]].name).join(' / ')}).`);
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

/** Cube résolu, pratique pour les tests. */
export function solvedFaces() {
  const center = { U: 'W', R: 'R', F: 'G', D: 'Y', L: 'O', B: 'B' };
  return Object.fromEntries(FACE_ORDER.map((f) => [f, new Array(9).fill(center[f])]));
}
