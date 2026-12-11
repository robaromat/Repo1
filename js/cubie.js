// Modèle « cubies » : position et orientation des 8 coins et 12 arêtes.
// Notation et tables de Kociemba ; un état est { cp, co, ep, eo }.
//   cp[i] = coin présent à l'emplacement i, co[i] = son orientation (0..2)
//   ep[i] = arête présente à l'emplacement i, eo[i] = son orientation (0..1)

export const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
export const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Facettes (0..53, ordre U R F D L B) de chaque emplacement, dans l'ordre des lettres du nom.
export const CORNER_FACELETS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
export const EDGE_FACELETS = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];

const FACES = 'URFDLB';

const BASIC = {
  U: {
    cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  R: {
    cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  F: {
    cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  },
  D: {
    cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  L: {
    cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  B: {
    cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
  },
};

export function solvedState() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7], co: new Array(8).fill(0),
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: new Array(12).fill(0),
  };
}

function multiply(a, b) {
  return {
    cp: b.cp.map((p) => a.cp[p]),
    co: b.cp.map((p, i) => (a.co[p] + b.co[i]) % 3),
    ep: b.ep.map((p) => a.ep[p]),
    eo: b.ep.map((p, i) => (a.eo[p] + b.eo[i]) % 2),
  };
}

// Les 18 mouvements : X, X2, X' pour chaque face.
export const MOVES = {};
for (const f of FACES) {
  const m1 = BASIC[f];
  const m2 = multiply(m1, m1);
  MOVES[f] = m1;
  MOVES[f + '2'] = m2;
  MOVES[f + "'"] = multiply(m2, m1);
}
export const ALL_MOVES = Object.keys(MOVES);

export function applyMove(state, move) {
  const m = MOVES[move];
  if (!m) throw new Error(`Mouvement inconnu : ${move}`);
  return multiply(state, m);
}

export function parseAlg(alg) {
  return alg.trim().split(/\s+/).filter(Boolean);
}

export function applyAlg(state, moves) {
  return (typeof moves === 'string' ? parseAlg(moves) : moves).reduce(applyMove, state);
}

export function invertMove(m) {
  if (m.endsWith('2')) return m;
  return m.endsWith("'") ? m[0] : m + "'";
}

export function isSolved(s) {
  return s.cp.every((v, i) => v === i) && s.co.every((v) => v === 0)
    && s.ep.every((v, i) => v === i) && s.eo.every((v) => v === 0);
}

/** Chaîne de facettes Kociemba (lettres de faces) -> état. */
export function fromFacelets(str) {
  const s = solvedState();
  for (let i = 0; i < 8; i++) {
    const f = CORNER_FACELETS[i].map((k) => str[k]);
    const ori = f.findIndex((x) => x === 'U' || x === 'D');
    const c1 = f[(ori + 1) % 3], c2 = f[(ori + 2) % 3];
    const j = CORNER_NAMES.findIndex((n) => n[1] === c1 && n[2] === c2);
    if (ori < 0 || j < 0) throw new Error('Coin invalide');
    s.cp[i] = j; s.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const [a, b] = EDGE_FACELETS[i].map((k) => str[k]);
    let j = EDGE_NAMES.findIndex((n) => n[0] === a && n[1] === b);
    if (j >= 0) { s.ep[i] = j; s.eo[i] = 0; continue; }
    j = EDGE_NAMES.findIndex((n) => n[0] === b && n[1] === a);
    if (j < 0) throw new Error('Arête invalide');
    s.ep[i] = j; s.eo[i] = 1;
  }
  return s;
}

/** État -> chaîne de 54 lettres de faces (ordre U R F D L B). */
export function toFacelets(s) {
  const out = [];
  for (let k = 0; k < 6; k++) for (let n = 0; n < 9; n++) out.push(FACES[k]);
  for (let i = 0; i < 8; i++) {
    const name = CORNER_NAMES[s.cp[i]];
    for (let n = 0; n < 3; n++) out[CORNER_FACELETS[i][(n + s.co[i]) % 3]] = name[n];
  }
  for (let i = 0; i < 12; i++) {
    const name = EDGE_NAMES[s.ep[i]];
    for (let n = 0; n < 2; n++) out[EDGE_FACELETS[i][(n + s.eo[i]) % 2]] = name[n];
  }
  return out.join('');
}
