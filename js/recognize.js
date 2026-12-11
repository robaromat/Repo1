// Reconnaissance des 54 couleurs du cube, en trois temps :
//
// 1. Calibrage : chaque photo a sa propre exposition et sa propre balance des
//    blancs. On estime alternativement les couleurs de référence (moyenne des
//    9 cases de chaque couleur) et une correction par photo (gain par canal).
// 2. Logique du cube : chaque coin et chaque arête doit être une pièce réelle,
//    présente une seule fois, avec des orientations et une parité possibles.
//    On choisit l'assemblage de pièces le plus proche des couleurs vues
//    (algorithme hongrois), ce qui corrige les erreurs isolées.
// 3. Confiance : les cases corrigées par la logique du cube, ou dont la couleur
//    est ambiguë, sont signalées pour vérification.

import { CORNER_FACELETS, EDGE_FACELETS, CORNER_NAMES, EDGE_NAMES } from './cubie.js';

const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
const BIG = 1e6;
const UNCERTAIN_MARGIN = 8; // écart (Lab) en dessous duquel deux couleurs sont jugées ambiguës

// ---------- Espaces de couleur ----------

const toLinear = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

function linearToLab([R, G, B]) {
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1]; };

// ---------- 1. Calibrage ----------

/** Affectation gloutonne équilibrée (9 cases par couleur). */
function balancedAssign(labs, means, fixed) {
  const labels = fixed.slice();
  const remaining = Object.fromEntries(FACES.map((f) => [f, 9]));
  labels.forEach((l) => { if (l) remaining[l]--; });
  const pairs = [];
  labs.forEach((lab, i) => {
    if (labels[i]) return;
    for (const f of FACES) pairs.push([dist(lab, means[f]), i, f]);
  });
  pairs.sort((a, b) => a[0] - b[0]);
  for (const [, i, f] of pairs) {
    if (labels[i] || remaining[f] <= 0) continue;
    labels[i] = f;
    remaining[f]--;
  }
  for (const [, i, f] of pairs) if (!labels[i]) labels[i] = f;
  return labels;
}

function calibrate(stickers, fixed, initialLabels = null) {
  const raw = stickers.map((s) => s.rgb.map(toLinear));
  const gains = FACES.map(() => [1, 1, 1]);
  const corrected = () => raw.map((v, i) => v.map((c, ch) => c * gains[Math.floor(i / 9)][ch]));

  let lin = corrected();
  let means = Object.fromEntries(FACES.map((f, k) => [f, linearToLab(lin[k * 9 + 4])]));
  let labs = lin.map(linearToLab);
  let labels = initialLabels || balancedAssign(labs, means, fixed);

  for (let it = 0; it < 6; it++) {
    // Références : moyenne linéaire des cases de chaque couleur.
    const meanLin = {};
    for (const f of FACES) {
      const members = lin.filter((_, i) => labels[i] === f);
      meanLin[f] = [0, 1, 2].map((ch) => members.reduce((s, v) => s + v[ch], 0) / Math.max(1, members.length));
    }
    // Correction par photo : gain médian qui rapproche ses 9 cases de leurs références.
    for (let k = 0; k < 6; k++) {
      for (let ch = 0; ch < 3; ch++) {
        const ratios = [];
        for (let n = 0; n < 9; n++) {
          const i = k * 9 + n;
          if (lin[i][ch] > 1e-4) ratios.push(meanLin[labels[i]][ch] / lin[i][ch]);
        }
        if (ratios.length) gains[k][ch] = Math.min(2, Math.max(0.5, gains[k][ch] * median(ratios)));
      }
    }
    // On fixe l'échelle globale : moyenne géométrique des gains = 1 par canal.
    for (let ch = 0; ch < 3; ch++) {
      const g = Math.exp(gains.reduce((s, x) => s + Math.log(x[ch]), 0) / 6);
      gains.forEach((x) => { x[ch] /= g; });
    }
    lin = corrected();
    labs = lin.map(linearToLab);
    means = {};
    for (const f of FACES) {
      const members = lin.filter((_, i) => labels[i] === f);
      means[f] = linearToLab([0, 1, 2].map((ch) => members.reduce((s, v) => s + v[ch], 0) / Math.max(1, members.length)));
    }
    const next = balancedAssign(labs, means, fixed);
    const changed = next.some((l, i) => l !== labels[i]);
    labels = next;
    if (!changed && it > 1) break;
  }
  return { labs, means, labels };
}

// ---------- 2. Logique du cube ----------

/** Algorithme hongrois : affectation de coût minimal (matrice carrée). */
function hungarian(cost) {
  const n = cost.length;
  const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0);
  const p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(n + 1).fill(Infinity), used = new Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const assign = new Array(n);
  for (let j = 1; j <= n; j++) assign[p[j] - 1] = j - 1;
  return assign; // assign[ligne] = colonne
}

function parity(perm) {
  const seen = new Array(perm.length).fill(false);
  let par = 0;
  for (let i = 0; i < perm.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = perm[j]) { seen[j] = true; len++; }
    par ^= (len - 1) & 1;
  }
  return par;
}

/**
 * Meilleur assemblage d'un type de pièces (coins ou arêtes).
 * @returns {perm, ori} et la fonction de coût
 */
function pieceModel(facelets, names, mod, cost) {
  const n = names.length;
  const pc = (slot, piece, o) => {
    let s = 0;
    for (let k = 0; k < mod; k++) s += cost(facelets[slot][(k + o) % mod], names[piece][k]);
    return s;
  };
  const best = (slot, piece) => {
    let b = 0;
    for (let o = 1; o < mod; o++) if (pc(slot, piece, o) < pc(slot, piece, b)) b = o;
    return b;
  };
  const total = (perm, ori) => perm.reduce((s, p, i) => s + pc(i, p, ori[i]), 0);

  /** Corrige la somme des orientations (au moindre coût, en changeant 1 ou 2 pièces). */
  function fixOri(perm, ori) {
    const sum = ori.reduce((a, b) => a + b, 0) % mod;
    if (sum === 0) return ori;
    let bestOri = null, bestCost = Infinity;
    const base = total(perm, ori);
    for (let a = 0; a < n; a++) {
      for (let oa = 0; oa < mod; oa++) {
        if (oa === ori[a]) continue;
        const da = pc(a, perm[a], oa) - pc(a, perm[a], ori[a]);
        if ((sum - ori[a] + oa + mod * 3) % mod === 0 && base + da < bestCost) {
          bestCost = base + da;
          bestOri = ori.slice(); bestOri[a] = oa;
        }
        for (let b = a + 1; b < n; b++) {
          for (let ob = 0; ob < mod; ob++) {
            if (ob === ori[b]) continue;
            if ((sum - ori[a] + oa - ori[b] + ob + mod * 6) % mod !== 0) continue;
            const db = pc(b, perm[b], ob) - pc(b, perm[b], ori[b]);
            if (base + da + db < bestCost) {
              bestCost = base + da + db;
              bestOri = ori.slice(); bestOri[a] = oa; bestOri[b] = ob;
            }
          }
        }
      }
    }
    return bestOri;
  }

  const matrix = [...Array(n)].map((_, slot) => [...Array(n)].map((__, piece) => pc(slot, piece, best(slot, piece))));
  const perm = hungarian(matrix);
  const ori = fixOri(perm, perm.map((p, i) => best(i, p)));

  /** Variante avec deux emplacements échangés (pour corriger la parité). */
  function swapped(a, b) {
    const p = perm.slice();
    [p[a], p[b]] = [p[b], p[a]];
    const o = ori.slice();
    o[a] = best(a, p[a]); o[b] = best(b, p[b]);
    const fixed = fixOri(p, o);
    return { perm: p, ori: fixed, cost: total(p, fixed) };
  }

  return { perm, ori, cost: total(perm, ori), swapped, n };
}

function structuredAssign(cost) {
  const corners = pieceModel(CORNER_FACELETS, CORNER_NAMES, 3, cost);
  const edges = pieceModel(EDGE_FACELETS, EDGE_NAMES, 2, cost);
  let c = { perm: corners.perm, ori: corners.ori };
  let e = { perm: edges.perm, ori: edges.ori };

  if (parity(c.perm) !== parity(e.perm)) {
    // Échange de deux pièces le moins coûteux, parmi les coins et les arêtes.
    let best = null;
    for (const [model, kind] of [[corners, 'c'], [edges, 'e']]) {
      const other = kind === 'c' ? edges.cost : corners.cost;
      for (let a = 0; a < model.n; a++) {
        for (let b = a + 1; b < model.n; b++) {
          const s = model.swapped(a, b);
          if (!best || s.cost + other < best.total) best = { kind, s, total: s.cost + other };
        }
      }
    }
    if (best.kind === 'c') c = best.s; else e = best.s;
  }

  const out = new Array(54);
  for (let k = 0; k < 6; k++) out[k * 9 + 4] = FACES[k];
  c.perm.forEach((p, i) => { for (let n = 0; n < 3; n++) out[CORNER_FACELETS[i][(n + c.ori[i]) % 3]] = CORNER_NAMES[p][n]; });
  e.perm.forEach((p, i) => { for (let n = 0; n < 2; n++) out[EDGE_FACELETS[i][(n + e.ori[i]) % 2]] = EDGE_NAMES[p][n]; });
  return out;
}

// ---------- Point d'entrée ----------

/** Quart de tour horaire d'une face (9 éléments, ligne par ligne). */
const ROTATE = [6, 3, 0, 7, 4, 1, 8, 5, 2];
export function rotateFace(face, quarterTurns) {
  let out = face;
  for (let q = 0; q < ((quarterTurns % 4) + 4) % 4; q++) out = ROTATE.map((i) => out[i]);
  return out;
}

// Au-delà, trop de cases ont dû être corrigées : le scan est probablement faux.
export const MAX_CORRECTED = 4;

function analyze(stickers) {
  const fixed = stickers.map((s, i) => (i % 9 === 4 ? FACES[Math.floor(i / 9)] : s.manual ? s.color : null));
  // Calibrage, puis assemblage logique ; l'assemblage (plus fiable) relance le
  // calibrage, jusqu'à stabilité.
  let cal = calibrate(stickers, fixed);
  let colors = null;
  for (let round = 0; round < 4; round++) {
    const { labs, means } = cal;
    const next = structuredAssign((i, f) => (fixed[i] ? (fixed[i] === f ? 0 : BIG) : dist(labs[i], means[f])));
    const stable = colors && next.every((c, i) => c === colors[i]);
    colors = next;
    if (stable) break;
    cal = calibrate(stickers, fixed, colors);
  }
  const { labs, means, labels } = cal;

  // Des corrections manuelles incompatibles entre elles : on les respecte, la validation signalera le problème.
  if (colors.some((c, i) => fixed[i] && fixed[i] !== c)) colors = labels;

  let cost = 0;
  const flags = colors.map((c, i) => {
    if (fixed[i]) return null;
    cost += dist(labs[i], means[c]);
    const d = FACES.map((f) => dist(labs[i], means[f])).sort((a, b) => a - b);
    const nearest = FACES.reduce((b, f) => (dist(labs[i], means[f]) < dist(labs[i], means[b]) ? f : b), FACES[0]);
    if (nearest !== c) return 'corrected';
    if (d[1] - d[0] < UNCERTAIN_MARGIN) return 'uncertain';
    return null;
  });
  return { colors, flags, cost, corrected: flags.filter((f) => f === 'corrected').length };
}

/**
 * @param stickers 54 objets {rgb, color, manual} dans l'ordre U R F D L B
 * @returns {{
 *   colors: string[], flags: (null|'corrected'|'uncertain')[],
 *   rotations: {[face]: number}, // quarts de tour horaires à appliquer aux photos
 *   suspicious: string[],        // faces à reprendre si le scan semble faux
 * }}
 * Les couleurs et indicateurs sont donnés pour les faces déjà tournées.
 */

export function recognize(stickers) {
  const rotations = {};
  const arranged = () => FACES.flatMap((f, k) => rotateFace(stickers.slice(k * 9, k * 9 + 9), rotations[f] || 0));
  let best = analyze(arranged());

  // Une photo prise le cube (ou le téléphone) tourné : on essaie les autres
  // orientations de chaque face et on garde celle qui forme nettement mieux un vrai cube.
  for (let pass = 0; pass < 3 && best.corrected > 0; pass++) {
    let found = null;
    for (const f of FACES) {
      const before = rotations[f] || 0;
      for (const q of [1, 2, 3]) {
        rotations[f] = (before + q) % 4;
        const r = analyze(arranged());
        if (r.corrected <= best.corrected / 2 && r.cost < best.cost * 0.8 && (!found || r.cost < found.r.cost)) {
          found = { f, q: rotations[f], r };
        }
      }
      rotations[f] = before;
    }
    if (!found) break;
    rotations[found.f] = found.q;
    best = found.r;
  }
  Object.keys(rotations).forEach((f) => { if (!rotations[f]) delete rotations[f]; });

  // Encore trop de corrections : on désigne les faces qui en concentrent le plus.
  let suspicious = [];
  if (best.corrected > MAX_CORRECTED) {
    const perFace = FACES.map((f, k) => [f, best.flags.slice(k * 9, k * 9 + 9).filter((x) => x === 'corrected').length]);
    const max = Math.max(...perFace.map(([, n]) => n));
    suspicious = perFace.filter(([, n]) => n >= Math.max(2, max - 1)).map(([f]) => f);
  }
  return { colors: best.colors, flags: best.flags, rotations, suspicious };
}
