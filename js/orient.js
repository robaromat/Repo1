// Choix de la meilleure façon de tenir le cube pour le résoudre.
//
// Le solveur construit toujours la 1re couronne sur la face du bas. Si le cube
// a déjà une face (ou une croix) faite ailleurs, mieux vaut la mettre en bas :
// on essaie les 24 orientations possibles et on garde celle qui conserve le plus
// d'étapes déjà faites, puis la solution la plus courte.

import { FACE_GEOM } from './render.js';
import { fromFacelets } from './cubie.js';
import { solve, flatMoves } from './solver.js';

const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];

// Position 3D (centrée) et normale de chaque facette 0..53.
const FACELETS = FACES.flatMap((f) => {
  const g = FACE_GEOM[f];
  return [...Array(9)].map((_, n) => {
    const r = Math.floor(n / 3), c = n % 3;
    return { pos: g.p(r + 0.5, c + 0.5).map((v) => v - 1.5), n: g.n };
  });
});

// Les 24 rotations du cube : matrices de permutation signées de déterminant 1.
function rotations() {
  const out = [];
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const p of perms) {
    for (let signs = 0; signs < 8; signs++) {
      const m = [0, 1, 2].map((row) => {
        const r = [0, 0, 0];
        r[p[row]] = (signs >> row) & 1 ? -1 : 1;
        return r;
      });
      const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      if (det === 1) out.push(m);
    }
  }
  return out;
}

const apply = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);

/**
 * Cube vu après une rotation.
 * @param letters 54 lettres (ordre U R F D L B) dans l'orientation du scan
 * @returns { facelets, faceMap } : faceMap[nouvelle face] = face du scan qui s'y trouve
 */
function rotateCube(letters, m) {
  const out = new Array(54);
  FACELETS.forEach((src, i) => {
    const pos = apply(m, src.pos), n = apply(m, src.n);
    const j = FACELETS.findIndex((d) => same(d.pos, pos) && same(d.n, n));
    out[j] = letters[i];
  });
  const faceMap = {};
  FACES.forEach((f, k) => { faceMap[f] = out[k * 9 + 4]; });
  const rename = Object.fromEntries(FACES.map((f) => [faceMap[f], f]));
  return { facelets: out.map((x) => rename[x]).join(''), faceMap };
}

const ROTATIONS = rotations();

/**
 * Résout le cube dans la meilleure orientation.
 * @param facelets chaîne de 54 lettres dans l'orientation du scan
 * @returns { solution, facelets, faceMap, moves } ; faceMap[face de résolution] = face du scan
 */
export function bestSolve(facelets) {
  let best = null;
  for (const m of ROTATIONS) {
    const r = rotateCube(facelets, m);
    const solution = solve(fromFacelets(r.facelets));
    const moves = flatMoves(solution).length;
    // Étapes déjà faites d'affilée depuis le début : le travail déjà fait sur le cube est prioritaire.
    let done = 0;
    while (done < solution.stages.length && !solution.stages[done].substeps.length) done++;
    // À égalité, on garde l'orientation du scan (la plus naturelle).
    const isScan = FACES.every((f) => r.faceMap[f] === f);
    const better = !best || done > best.done
      || (done === best.done && (moves < best.moves || (moves === best.moves && isScan)));
    if (better) best = { solution, facelets: r.facelets, faceMap: r.faceMap, moves, done };
  }
  return best;
}
