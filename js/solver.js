// Résolution par la méthode débutant (couche par couche).
//
// Le cube reste toujours tenu de la même façon (face F devant, U en haut) :
// on ne le retourne jamais, chaque algorithme est écrit pour le bon côté.
// 1re couronne sur la face du bas (D), dernière couche sur la face du haut (U).
//
// Pour chaque sous-objectif, on cherche (parcours en largeur) la plus courte
// suite de « blocs » : mouvements simples ou algorithmes classiques de la
// méthode débutant. Seules les pièces concernées sont suivies, ce qui garde
// la recherche très rapide.

import {
  ALL_MOVES, applyAlg, applyMove, parseAlg, isSolved,
} from './cubie.js';

// ---------- Blocs ----------

const block = (kind, alg, extra = {}) => ({ kind, moves: parseAlg(alg), alg, ...extra });

// Les 4 côtés, vus de face : [face devant, face à sa droite, face à sa gauche].
const SIDES = [['F', 'R', 'L'], ['R', 'B', 'F'], ['B', 'L', 'R'], ['L', 'F', 'B']];
const inv = (m) => m + "'";

const U_TURNS = ['U', "U'", 'U2'].map((m) => block('turn', m));

// Coins du bas : « droite, haut, droite inverse, haut inverse » sur l'emplacement avant-droit de chaque côté.
const CORNER_ALGS = SIDES.map(([, y]) => block('alg', `${y} U ${inv(y)} U'`, { name: 'sexy' }));

// Deuxième couronne : insertion à droite ou à gauche.
const EDGE_ALGS = SIDES.flatMap(([x, y, z]) => [
  block('alg', `U ${y} U' ${inv(y)} U' ${inv(x)} U ${x}`, { name: 'droite' }),
  block('alg', `U' ${inv(z)} U ${z} U ${x} U' ${inv(x)}`, { name: 'gauche' }),
]);

// Croix du haut : F R U R' U' F'.
const CROSS_ALGS = SIDES.map(([x, y]) => block('alg', `${x} ${y} U ${inv(y)} U' ${inv(x)}`, { name: 'croix' }));

// Arêtes du haut : R U R' U R U2 R'.
const SUNE_ALGS = SIDES.map(([, y]) => block('alg', `${y} U ${inv(y)} U ${y} U2 ${inv(y)}`, { name: 'sune' }));

// Coins du haut : U R U' L' U R' U' L.
const NIKLAS_ALGS = SIDES.map(([, y, z]) => block('alg', `U ${y} U' ${inv(z)} U ${inv(y)} U' ${z}`, { name: 'coins' }));

const SINGLE_MOVES = ALL_MOVES.map((m) => block('turn', m));

// ---------- Suivi des pièces ----------

const pos = (arr, piece) => arr.indexOf(piece);

function keyOf(state, track) {
  const parts = [];
  for (const c of track.corners || []) { const p = pos(state.cp, c); parts.push(p, state.co[p]); }
  for (const c of track.cornerPos || []) parts.push(pos(state.cp, c));
  for (const e of track.edges || []) { const p = pos(state.ep, e); parts.push(p, state.eo[p]); }
  if (track.eo) parts.push(state.eo.join(''));
  return parts.join(',');
}

const edgeOk = (s, e) => s.ep[e] === e && s.eo[e] === 0;
const cornerOk = (s, c) => s.cp[c] === c && s.co[c] === 0;

/** Plus courte suite de blocs menant à `goal`. */
function search(start, blocks, track, goal, maxDepth) {
  if (goal(start)) return [];
  const seen = new Set([keyOf(start, track)]);
  let frontier = [{ state: start, path: [] }];
  for (let depth = 0; depth < maxDepth; depth++) {
    const next = [];
    for (const { state, path } of frontier) {
      const last = path[path.length - 1];
      for (const b of blocks) {
        // Deux mouvements simples de la même face à la suite n'ont pas d'intérêt.
        if (last && b.kind === 'turn' && last.kind === 'turn' && b.moves.length === 1
          && last.moves.length === 1 && b.moves[0][0] === last.moves[0][0]) continue;
        const s = applyAlg(state, b.moves);
        const k = keyOf(s, track);
        if (seen.has(k)) continue;
        seen.add(k);
        const p = [...path, b];
        if (goal(s)) return p;
        next.push({ state: s, path: p });
      }
    }
    frontier = next;
  }
  throw new Error('Aucune solution trouvée pour cette étape.');
}

/**
 * Résout une série de pièces une à une, en choisissant à chaque fois la pièce
 * la plus rapide à placer.
 */
function solvePieces(state, targets, { blocks, maxDepth, trackOf, isDone, label }) {
  const done = [];
  const substeps = [];
  let remaining = targets.filter((t) => {
    if (isDone(state, t)) { done.push(t); return false; }
    return true;
  });
  while (remaining.length) {
    let best = null;
    for (const t of remaining) {
      const track = trackOf([...done, t]);
      const goal = (s) => [...done, t].every((x) => isDone(s, x));
      const path = search(state, blocks, track, goal, maxDepth);
      if (!best || path.length < best.path.length) best = { t, path };
    }
    substeps.push({ label: label(best.t), target: best.t, blocks: best.path });
    state = applyAlg(state, best.path.flatMap((b) => b.moves));
    done.push(best.t);
    remaining = remaining.filter((t) => t !== best.t);
  }
  return { state, substeps };
}

// ---------- Étapes ----------

const CROSS_EDGES = [5, 4, 7, 6];        // DF DR DB DL
const BOTTOM_CORNERS = [4, 5, 6, 7];     // DFR DLF DBL DRB
const MIDDLE_EDGES = [8, 9, 10, 11];     // FR FL BL BR
const TOP_EDGES = [0, 1, 2, 3];
const TOP_CORNERS = [0, 1, 2, 3];
const F2L = { corners: BOTTOM_CORNERS, edges: [...CROSS_EDGES, ...MIDDLE_EDGES] };

const firstLayerOk = (s) => CROSS_EDGES.every((e) => edgeOk(s, e)) && BOTTOM_CORNERS.every((c) => cornerOk(s, c));
const f2lOk = (s) => firstLayerOk(s) && MIDDLE_EDGES.every((e) => edgeOk(s, e));

export const STAGES = [
  { id: 'cross', title: 'La croix du bas' },
  { id: 'corners', title: 'Les coins du bas' },
  { id: 'middle', title: 'La deuxième couronne' },
  { id: 'topcross', title: 'La croix du haut' },
  { id: 'topedges', title: 'Placer les arêtes du haut' },
  { id: 'topcorners', title: 'Placer les coins du haut' },
  { id: 'orient', title: 'Orienter les coins du haut' },
];

/**
 * @param state état de départ (cubies)
 * @returns { stages: [{id, title, substeps:[{label, target, blocks}]}] , moves: [] }
 */
export function solve(state) {
  const stages = [];
  let s = state;

  // 1. Croix du bas : mouvements simples.
  let r = solvePieces(s, CROSS_EDGES, {
    blocks: SINGLE_MOVES, maxDepth: 9,
    trackOf: (es) => ({ edges: es }),
    isDone: edgeOk,
    label: (e) => ({ type: 'edge', piece: e }),
  });
  stages.push({ ...STAGES[0], substeps: r.substeps }); s = r.state;

  // 2. Coins du bas.
  r = solvePieces(s, BOTTOM_CORNERS, {
    blocks: [...U_TURNS, ...CORNER_ALGS], maxDepth: 12,
    trackOf: (cs) => ({ corners: cs, edges: CROSS_EDGES }),
    isDone: (st, c) => cornerOk(st, c) && CROSS_EDGES.every((e) => edgeOk(st, e)),
    label: (c) => ({ type: 'corner', piece: c }),
  });
  stages.push({ ...STAGES[1], substeps: r.substeps }); s = r.state;

  // 3. Deuxième couronne.
  r = solvePieces(s, MIDDLE_EDGES, {
    blocks: [...U_TURNS, ...EDGE_ALGS], maxDepth: 6,
    trackOf: (es) => ({ corners: BOTTOM_CORNERS, edges: [...CROSS_EDGES, ...es] }),
    isDone: (st, e) => edgeOk(st, e) && firstLayerOk(st),
    label: (e) => ({ type: 'edge', piece: e }),
  });
  stages.push({ ...STAGES[2], substeps: r.substeps }); s = r.state;

  // 4. Croix du haut (orientation des arêtes du haut).
  let path = search(s, [...U_TURNS, ...CROSS_ALGS], { ...F2L, eo: true },
    (st) => f2lOk(st) && TOP_EDGES.every((p) => st.eo[p] === 0), 6);
  stages.push({ ...STAGES[3], substeps: path.length ? [{ label: { type: 'topcross' }, blocks: path }] : [] });
  s = applyAlg(s, path.flatMap((b) => b.moves));

  // 5. Arêtes du haut à leur place.
  path = search(s, [...U_TURNS, ...SUNE_ALGS], { corners: F2L.corners, edges: [...F2L.edges, ...TOP_EDGES] },
    (st) => f2lOk(st) && TOP_EDGES.every((e) => edgeOk(st, e)), 6);
  stages.push({ ...STAGES[4], substeps: path.length ? [{ label: { type: 'topedges' }, blocks: path }] : [] });
  s = applyAlg(s, path.flatMap((b) => b.moves));

  // 6. Coins du haut à leur place (orientation ignorée).
  path = search(s, NIKLAS_ALGS, {
    corners: F2L.corners, cornerPos: TOP_CORNERS, edges: [...F2L.edges, ...TOP_EDGES],
  }, (st) => f2lOk(st) && TOP_EDGES.every((e) => edgeOk(st, e)) && TOP_CORNERS.every((c) => st.cp[c] === c), 4);
  stages.push({ ...STAGES[5], substeps: path.length ? [{ label: { type: 'topcorners' }, blocks: path }] : [] });
  s = applyAlg(s, path.flatMap((b) => b.moves));

  // 7. Orientation des coins du haut : R' D' R D sur le coin avant-droit, puis U.
  const substeps = [];
  const twist = block('alg', "R' D' R D", { name: 'twist' });
  for (let k = 0; k < 4; k++) {
    const blocks = [];
    // R' D' R D par paires : 2 fois tourne le coin d'un tiers de tour, 4 fois de deux tiers.
    while (s.co[0] !== 0) {
      blocks.push(twist, twist);
      s = applyAlg(s, [...twist.moves, ...twist.moves]);
    }
    if (blocks.length) substeps.push({ label: { type: 'twist', corner: s.cp[0] }, blocks });
    if (k < 3) {
      const turn = U_TURNS[0];
      // Le « U » de passage au coin suivant est rattaché à l'étape.
      substeps.push({ label: { type: 'nextcorner' }, blocks: [turn] });
      s = applyMove(s, 'U');
    }
  }
  // Dernier alignement de la face du haut.
  for (const t of [[], ['U'], ["U'"], ['U2']]) {
    const st = applyAlg(s, t);
    if (isSolved(st)) {
      if (t.length) substeps.push({ label: { type: 'align' }, blocks: [block('turn', t[0])] });
      s = st;
      break;
    }
  }
  stages.push({ ...STAGES[6], substeps: compactTurns(substeps) });

  if (!isSolved(s)) { const e = new Error('La résolution a échoué.'); e.stages = stages; e.state = s; throw e; }
  return { stages: simplify(stages) };
}

/** Fusionne les « U » de passage consécutifs (et retire ceux qui s'annulent). */
function compactTurns(substeps) {
  const out = [];
  for (const st of substeps) {
    const prev = out[out.length - 1];
    if (prev && ['nextcorner', 'align'].includes(st.label.type) && ['nextcorner', 'align'].includes(prev.label.type)) {
      const q = (quarter(prev.blocks[0].alg) + quarter(st.blocks[0].alg)) % 4;
      out.pop();
      if (q) out.push({ label: st.label, blocks: [block('turn', ['', 'U', 'U2', "U'"][q])] });
      continue;
    }
    out.push(st);
  }
  return out;
}

function quarter(m) {
  return m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1;
}

const withQuarters = (face, q) => face + ['', '', '2', "'"][q];

/**
 * Supprime les allers-retours inutiles sur toute la solution : deux mouvements
 * consécutifs de la même face sont fusionnés (U + U = U2) ou s'annulent
 * (U' + U), même d'une formule ou d'une étape à l'autre. Le mouvement fusionné
 * reste dans la formule qui le précède.
 */
function simplify(stages) {
  // Copie des blocs (certains sont partagés entre sous-étapes).
  const copy = stages.map((st) => ({
    ...st,
    substeps: st.substeps.map((ss) => ({ ...ss, blocks: ss.blocks.map((b) => ({ ...b, moves: [...b.moves] })) })),
  }));
  const stack = []; // { block, index } des mouvements conservés
  for (const st of copy) {
    for (const ss of st.substeps) {
      for (const b of ss.blocks) {
        const original = b.moves;
        b.moves = [];
        for (const m of original) {
          const top = stack[stack.length - 1];
          const prev = top && top.block.moves[top.index];
          if (prev && prev[0] === m[0]) {
            const q = (quarter(prev) + quarter(m)) % 4;
            if (q) top.block.moves[top.index] = withQuarters(m[0], q);
            else { top.block.moves.splice(top.index, 1); stack.pop(); }
            continue;
          }
          b.moves.push(m);
          stack.push({ block: b, index: b.moves.length - 1 });
        }
      }
    }
  }
  // On retire ce qui est devenu vide ; une formule raccourcie n'est plus « la » formule.
  for (const st of copy) {
    st.substeps = st.substeps
      .map((ss) => ({
        ...ss,
        blocks: ss.blocks.filter((b) => b.moves.length).map((b) => {
          const alg = b.moves.join(' ');
          return alg === b.alg ? b : { ...b, alg, kind: b.moves.length === 1 ? 'turn' : b.kind, trimmed: true };
        }),
      }))
      .filter((ss) => ss.blocks.length);
  }
  return copy;
}

/** Liste à plat des mouvements d'une solution. */
export function flatMoves(solution) {
  return solution.stages.flatMap((st) => st.substeps.flatMap((ss) => ss.blocks.flatMap((b) => b.moves)));
}
