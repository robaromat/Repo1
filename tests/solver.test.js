import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_MOVES, applyAlg, applyMove, fromFacelets, toFacelets, isSolved, solvedState,
} from '../js/cubie.js';
import { solve, flatMoves } from '../js/solver.js';

const SCRAMBLE = 'DRLUUBFBRBLURRLRUBLRDDFDLFUFUFFDBRDUBRUFLLFDDBFLUBLRBD';

test('conversion facettes <-> cubies', () => {
  assert.equal(toFacelets(fromFacelets(SCRAMBLE)), SCRAMBLE);
});

test('les mouvements sont corrects (solution connue de Kociemba)', () => {
  const s = applyAlg(fromFacelets(SCRAMBLE), "D2 R' D' F2 B D R2 D2 R' F2 D' F2 U' B2 L2 U2 D R2 U");
  assert.ok(isSolved(s));
});

test('un cube résolu ne demande aucun mouvement', () => {
  assert.equal(flatMoves(solve(solvedState())).length, 0);
});

test('résout 200 cubes mélangés au hasard', () => {
  let seed = 42;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let n = 0; n < 200; n++) {
    let s = solvedState();
    for (let k = 0; k < 25; k++) s = applyMove(s, ALL_MOVES[Math.floor(rnd() * 18)]);
    const sol = solve(s);
    assert.equal(sol.stages.length, 7);
    assert.ok(isSolved(applyAlg(s, flatMoves(sol))));
  }
});

test('jamais deux mouvements de suite sur la même face (pas d\'aller-retour)', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let n = 0; n < 200; n++) {
    let s = solvedState();
    for (let k = 0; k < 25; k++) s = applyMove(s, ALL_MOVES[Math.floor(rnd() * 18)]);
    const moves = flatMoves(solve(s));
    for (let i = 1; i < moves.length; i++) assert.notEqual(moves[i][0], moves[i - 1][0], `${moves[i - 1]} puis ${moves[i]}`);
  }
});
