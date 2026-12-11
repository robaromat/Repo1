import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_MOVES, applyMove, solvedState, toFacelets } from '../js/cubie.js';
import { recognize } from '../js/recognize.js';

// Couleurs mesurées sur une photo d'un cube pastel (bleu nuit, bleu clair, vert forêt,
// vert amande, rose, framboise) : des teintes proches deux à deux.
const PALETTE = {
  U: [24, 59, 137], R: [74, 102, 136], F: [44, 70, 48], D: [123, 139, 103], L: [175, 131, 115], B: [82, 45, 72],
};

function makeRandom(seed) {
  return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
}

/** Simule 6 photos d'un cube mélangé, chacune avec sa propre exposition et balance des blancs. */
function photographedCube(rnd, strength) {
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return u - 3; };
  let s = solvedState();
  for (let k = 0; k < 30; k++) s = applyMove(s, ALL_MOVES[Math.floor(rnd() * 18)]);
  const truth = toFacelets(s);
  const stickers = [];
  for (let face = 0; face < 6; face++) {
    const exposure = 1 + gauss() * 0.15 * strength;
    const wb = [1 + gauss() * 0.06 * strength, 1, 1 + gauss() * 0.06 * strength];
    for (let n = 0; n < 9; n++) {
      const local = 1 + gauss() * 0.06 * strength;
      const rgb = PALETTE[truth[face * 9 + n]]
        .map((v, c) => Math.max(0, Math.min(255, v * exposure * wb[c] * local + gauss() * 4 * strength)));
      stickers.push({ rgb, color: null, manual: false });
    }
  }
  return { truth, stickers };
}

test('reconnaît les cubes pastel malgré des photos d\'exposition différente', () => {
  const rnd = makeRandom(11);
  let perfect = 0;
  for (let n = 0; n < 100; n++) {
    const { truth, stickers } = photographedCube(rnd, 1.5);
    if (recognize(stickers).colors.join('') === truth) perfect++;
  }
  assert.ok(perfect >= 98, `${perfect} / 100 cubes parfaits`);
});

test('la logique du cube corrige une case mal lue', () => {
  const { truth, stickers } = photographedCube(makeRandom(5), 0.5);
  // Une case (pas un centre) photographiée avec un reflet qui la fait ressembler à une autre couleur.
  const i = 0;
  const wrong = Object.keys(PALETTE).find((f) => f !== truth[i]);
  stickers[i].rgb = PALETTE[wrong];
  const { colors, flags } = recognize(stickers);
  assert.equal(colors.join(''), truth);
  assert.equal(flags[i], 'corrected');
});

test('les corrections manuelles sont respectées', () => {
  const { truth, stickers } = photographedCube(makeRandom(9), 0.5);
  const other = Object.keys(PALETTE).find((f) => f !== truth[0]);
  stickers[0].color = other;
  stickers[0].manual = true;
  assert.equal(recognize(stickers).colors[0], other);
});
