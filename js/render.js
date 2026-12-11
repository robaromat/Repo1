// Rendu SVG isométrique du cube, avec flèche du mouvement à faire.
//
// Repère : x vers la droite, y vers le haut, z vers soi ; le cube occupe [0,3]³.
// Vue « avant » : faces U, F, R visibles. Vue « arrière » : cube retourné
// (rotation d'un demi-tour) pour voir D, L et B.

const NS = 'http://www.w3.org/2000/svg';
const COS30 = Math.cos(Math.PI / 6);

// Position 3D d'un point (ligne r, colonne c, continus 0..3) de chaque face,
// dans l'orientation des facettes de Kociemba. `n` = normale sortante.
export const FACE_GEOM = {
  U: { n: [0, 1, 0], p: (r, c) => [c, 3, r] },
  R: { n: [1, 0, 0], p: (r, c) => [3, 3 - r, 3 - c] },
  F: { n: [0, 0, 1], p: (r, c) => [c, 3 - r, 3] },
  D: { n: [0, -1, 0], p: (r, c) => [c, 0, 3 - r] },
  L: { n: [-1, 0, 0], p: (r, c) => [0, 3 - r, c] },
  B: { n: [0, 0, -1], p: (r, c) => [3 - c, 3 - r, 0] },
};
const FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'];

// Demi-tour autour de l'axe (1,0,-1) : L passe devant, B à droite, D en haut.
const VIEWS = {
  front: (v) => v,
  back: ([x, y, z]) => [-z, -y, -x],
};

function project([x, y, z]) {
  return [(x - z) * COS30, -y + (x + z) * 0.5];
}

function transform(view, p) {
  const c = p.map((v) => v - 1.5);
  return VIEWS[view](c).map((v) => v + 1.5);
}

const pts = (list) => list.map((p) => project(p).map((v) => v.toFixed(3)).join(',')).join(' ');

function el(name, attrs) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

// ---------- Flèches ----------

// Trajet 3D de la flèche (vue avant) pour chaque face tournée dans le sens horaire.
const ARROWS = {
  R: () => line([2.5, 0.3, 3], [2.5, 2.7, 3]),
  L: () => line([0.5, 2.7, 3], [0.5, 0.3, 3]),
  U: () => line([2.7, 2.5, 3], [0.3, 2.5, 3]),
  D: () => line([0.3, 0.5, 3], [2.7, 0.5, 3]),
  B: () => line([2.7, 3, 0.5], [0.3, 3, 0.5]),
  F: () => arc(),
};

function line(a, b) {
  return Array.from({ length: 12 }, (_, i) => a.map((v, k) => v + (b[k] - v) * (i / 11)));
}

function arc() {
  // Arc sur la face avant, sens horaire vu de face.
  const out = [];
  for (let i = 0; i <= 24; i++) {
    const t = Math.PI * 0.75 - (i / 24) * Math.PI * 1.5;
    out.push([1.5 + Math.cos(t) * 1.05, 1.5 + Math.sin(t) * 1.05, 3]);
  }
  return out;
}

function drawArrow(svg, move) {
  const face = move[0];
  let path = ARROWS[face]();
  if (move.endsWith("'")) path = path.reverse();
  const flat = path.map(project);
  const d = flat.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(3)},${p[1].toFixed(3)}`).join(' ');
  const [x1, y1] = flat[flat.length - 2];
  const [x2, y2] = flat[flat.length - 1];
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const h = 0.42;
  const head = [
    [x2 + Math.cos(ang) * h * 0.6, y2 + Math.sin(ang) * h * 0.6],
    [x2 + Math.cos(ang + 2.5) * h, y2 + Math.sin(ang + 2.5) * h],
    [x2 + Math.cos(ang - 2.5) * h, y2 + Math.sin(ang - 2.5) * h],
  ];
  const g = el('g', { class: 'arrow' });
  g.appendChild(el('path', { d, class: 'arrow-outline' }));
  g.appendChild(el('path', { d, class: 'arrow-line' }));
  g.appendChild(el('polygon', { points: head.map((p) => p.join(',')).join(' '), class: 'arrow-head' }));
  if (move.endsWith('2')) {
    const [mx, my] = flat[Math.floor(flat.length / 2)];
    const t = el('text', { x: mx, y: my, class: 'arrow-label', 'text-anchor': 'middle', 'dominant-baseline': 'central' });
    t.textContent = '×2';
    g.appendChild(t);
  }
  svg.appendChild(g);
}

// ---------- Cube ----------

/**
 * @param svg élément <svg>
 * @param facelets 54 lettres de faces (ordre U R F D L B)
 * @param colorOf lettre -> couleur CSS
 * @param opts { view: 'front'|'back', move: 'R'|... (flèche, vue avant seulement) }
 */
export function renderCube(svg, facelets, colorOf, opts = {}) {
  const view = opts.view || 'front';
  svg.innerHTML = '';
  svg.setAttribute('viewBox', '-3.1 -3.3 6.2 6.6');

  FACE_ORDER.forEach((f, k) => {
    const g = FACE_GEOM[f];
    const n = VIEWS[view](g.n);
    if (!(n[0] > 0 || n[1] > 0 || n[2] > 0)) return; // face cachée
    // Fond noir de la face.
    svg.appendChild(el('polygon', {
      points: pts([[0, 0], [0, 3], [3, 3], [3, 0]].map(([r, c]) => transform(view, g.p(r, c)))),
      class: 'face-bg',
    }));
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3), c = i % 3, m = 0.08;
      const quad = [[r + m, c + m], [r + m, c + 1 - m], [r + 1 - m, c + 1 - m], [r + 1 - m, c + m]]
        .map(([a, b]) => transform(view, g.p(a, b)));
      svg.appendChild(el('polygon', { points: pts(quad), fill: colorOf(facelets[k * 9 + i]), class: 'facelet' }));
    }
  });

  if (opts.move && view === 'front') drawArrow(svg, opts.move);
}

// ---------- Description des mouvements ----------

const FACE_LABEL = {
  U: 'du haut', D: 'du bas', R: 'de droite', L: 'de gauche', F: 'avant', B: 'arrière',
};
const DIRECTION = {
  R: ['vers le haut', 'vers le bas'],
  L: ['vers le bas', 'vers le haut'],
  U: ['vers la gauche', 'vers la droite'],
  D: ['vers la droite', 'vers la gauche'],
  F: ['dans le sens des aiguilles d\'une montre', 'dans le sens inverse des aiguilles d\'une montre'],
  B: ['(sa rangée du haut part vers la gauche)', '(sa rangée du haut part vers la droite)'],
};

export function describeMove(move) {
  const f = move[0];
  const face = `la face ${FACE_LABEL[f]}`;
  if (move.endsWith('2')) return `Fais un demi-tour de ${face}.`;
  const dir = DIRECTION[f][move.endsWith("'") ? 1 : 0];
  return `Tourne ${face} d'un quart de tour ${dir}.`;
}
