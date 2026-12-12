import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAlg, applyMove, solvedState, toFacelets, fromFacelets, isSolved, ALL_MOVES } from '../js/cubie.js';
import { bestSolve } from '../js/orient.js';
import { flatMoves } from '../js/solver.js';

import { FACE_GEOM } from '../js/render.js';

/** Le même cube tenu à l'envers (demi-tour autour de l'axe gauche-droite), relu comme un scan. */
function X2(fl) {
  const F = 'URFDLB';
  const pts = [...F].flatMap((f) => [...Array(9)].map((_, n) => ({
    p: FACE_GEOM[f].p(Math.floor(n / 3) + 0.5, (n % 3) + 0.5).map((v) => v - 1.5), n: FACE_GEOM[f].n,
  })));
  const rot = (v) => [v[0], -v[1], -v[2]];
  const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
  const out = [];
  pts.forEach((q, i) => { out[pts.findIndex((d) => same(d.p, rot(q.p)) && same(d.n, rot(q.n)))] = fl[i]; });
  const rename = Object.fromEntries([...F].map((f, k) => [out[k * 9 + 4], f]));
  return out.map((x) => rename[x]).join('');
}

test('reprend une face déjà faite, même si elle était en haut pendant le scan', () => {
  let s = solvedState();
  for (const a of ['U', "R U R' U R U2 R'", 'U2', "F R U R' U' F'"]) s = applyAlg(s, a);
  const flipped = X2(toFacelets(s));
  fromFacelets(flipped); // cube valide
  const best = bestSolve(flipped);
  assert.equal(best.faceMap.D, 'U'); // la face du haut au scan passe en bas
  assert.equal(best.solution.stages[0].substeps.length, 0); // croix déjà faite
  assert.equal(best.solution.stages[1].substeps.length, 0); // coins déjà faits
  assert.ok(isSolved(applyAlg(fromFacelets(best.facelets), flatMoves(best.solution))));
});

test('la solution choisie résout bien le cube dans sa prise en main', () => {
  let seed = 3;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let n = 0; n < 10; n++) {
    let s = solvedState();
    for (let k = 0; k < 25; k++) s = applyMove(s, ALL_MOVES[Math.floor(rnd() * 18)]);
    const best = bestSolve(toFacelets(s));
    assert.ok(isSolved(applyAlg(fromFacelets(best.facelets), flatMoves(best.solution))));
  }
});
