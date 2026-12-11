import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCube, solvedFaces, toFaceletString, FACE_ORDER } from '../js/cube.js';

// Exemple de cube mélangé valide (README du solveur de Kociemba).
const SCRAMBLE = 'DRLUUBFBRBLURRLRUBLRDDFDLFUFUFFDBRDUBRUFLLFDDBFLUBLRBD';
// Couleurs arbitraires : l'app ne doit dépendre d'aucun schéma de couleurs.
const FACE_COLOR = { U: 'rose', R: 'violet', F: 'bleu', D: 'bleuclair', L: 'vert', B: 'menthe' };

function facesFromString(s) {
  return Object.fromEntries(FACE_ORDER.map((f, k) =>
    [f, [...s.slice(k * 9, k * 9 + 9)].map((x) => FACE_COLOR[x])]));
}

test('cube résolu valide', () => {
  assert.deepEqual(validateCube(solvedFaces()), { ok: true, errors: [] });
});

test('cube mélangé valide et chaîne de facettes', () => {
  const faces = facesFromString(SCRAMBLE);
  assert.equal(validateCube(faces).ok, true);
  assert.equal(toFaceletString(faces), SCRAMBLE);
});

test('mauvais nombre de couleurs', () => {
  const faces = solvedFaces();
  faces.U[0] = 'D';
  const r = validateCube(faces);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /9 fois/);
});

test('arête retournée détectée', () => {
  const faces = solvedFaces();
  [faces.U[7], faces.F[1]] = [faces.F[1], faces.U[7]];
  const r = validateCube(faces);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /arête/i);
});

test('coin tourné détecté', () => {
  const faces = solvedFaces();
  [faces.U[8], faces.R[0], faces.F[2]] = [faces.F[2], faces.U[8], faces.R[0]];
  const r = validateCube(faces);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /coin/i);
});

test('deux pièces échangées détectées', () => {
  const faces = facesFromString(SCRAMBLE);
  // Échange de deux arêtes (UR <-> UF) en conservant l'orientation.
  [faces.U[5], faces.U[7]] = [faces.U[7], faces.U[5]];
  [faces.R[1], faces.F[1]] = [faces.F[1], faces.R[1]];
  const r = validateCube(faces);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /échangées/);
});

test('coin aux couleurs inversées (impossible sur un vrai cube) détecté', () => {
  const faces = solvedFaces();
  // Coin URF avec ses couleurs R et F échangées : même trio de couleurs, mais dans le mauvais sens.
  [faces.R[0], faces.F[2]] = [faces.F[2], faces.R[0]];
  assert.equal(validateCube(faces).ok, false);
});
