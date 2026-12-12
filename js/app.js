import {
  FACE_ORDER, FACE_NAMES, SCAN_ORDER, validateCube, toFaceletString,
} from './cube.js';
import {
  colorDistance, displayGain, displayRgb, rgbToHex, sampleFace,
} from './colors.js';
import { fromFacelets, toFacelets, applyMove, CORNER_NAMES, EDGE_NAMES } from './cubie.js';
import { bestSolve } from './orient.js';
import { recognize, rotateFace } from './recognize.js';
import { renderCube, describeMove } from './render.js';

const STORAGE_KEY = 'rubik-coach-scan-v2';
const GRID_RATIO = 0.8;          // la grille occupe 80 % du viseur
const WORK_SIZE = 600;           // taille du carré de travail (px)
const SAME_CENTER_DISTANCE = 10; // en dessous, deux centres sont jugés identiques

const $ = (id) => document.getElementById(id);

const state = {
  faces: {},          // { F: [{rgb, color, manual}, ×9], ... } ; color = lettre de face
  step: 0,            // index dans SCAN_ORDER
  singleFace: null,   // face reprise depuis l'écran de vérification
  pending: null,      // 9 couleurs RGB capturées, en attente de validation
  selected: null,     // [face, index] case sélectionnée pour correction
  solution: null,     // { stages, steps: [{stage, substep, block, move}], states: [facelets] }
  index: 0,           // mouvement en cours
  rotated: new Set(), // faces dont la photo a été remise dans le bon sens
  suspicious: [],     // faces probablement mal scannées
};

let stream = null;
let liveTimer = null;

// ---------- Utilitaires ----------

/** Couleur d'affichage d'une face : celle de son centre tel que photographié. */
function faceHex(f) {
  const face = state.faces[f];
  if (!face) return null;
  const centers = FACE_ORDER.filter((x) => state.faces[x]).map((x) => state.faces[x][4].rgb);
  return rgbToHex(displayRgb(face[4].rgb, displayGain(centers)));
}

function chip(f) {
  const hex = faceHex(f);
  return hex
    ? `<span class="chip" style="background:${hex}"></span>`
    : `<b>${FACE_NAMES[f].toLowerCase()}</b>`;
}

// ---------- Navigation et sauvegarde ----------

function show(screen) {
  if (screen !== 'solve' && play.timer) stopPlay();
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(`screen-${screen}`).classList.add('active');
  if (screen === 'scan') startCamera(); else stopCamera();
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ faces: state.faces }));
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (data && data.faces) return data.faces;
  } catch { /* données invalides */ }
  return null;
}

// ---------- Grille du viseur ----------

function buildGrid() {
  const grid = $('grid');
  grid.innerHTML = '';
  grid.style.setProperty('--ratio', GRID_RATIO);
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    grid.appendChild(cell);
  }
}

/** Affiche dans chaque case la couleur lue (telle que vue par la caméra). */
function paintGrid(rgbs) {
  $('grid').querySelectorAll('.cell').forEach((cell, i) => {
    cell.style.setProperty('--sticker', rgbs ? rgbToHex(rgbs[i]) : 'transparent');
    cell.classList.toggle('filled', !!rgbs);
  });
}

// ---------- Caméra ----------

async function startCamera() {
  const video = $('video');
  const msg = $('camera-msg');
  if (stream) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    msg.textContent = 'Caméra indisponible dans ce navigateur. Utilise « Importer une photo ».';
    msg.classList.remove('hidden');
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } },
      audio: false,
    });
    video.srcObject = stream;
    msg.classList.add('hidden');
    liveTimer = setInterval(livePreview, 300);
  } catch {
    msg.textContent = 'Accès à la caméra refusé ou impossible. Tu peux importer une photo à la place.';
    msg.classList.toggle('hidden', !!state.pending);
  }
}

/**
 * Après la 1re photo, fige l'exposition et la balance des blancs (si le
 * téléphone le permet) : les 6 faces sont prises dans les mêmes conditions.
 */
async function lockCamera() {
  const track = stream?.getVideoTracks()[0];
  if (!track?.getCapabilities) return;
  const caps = track.getCapabilities();
  const settings = track.getSettings();
  const adv = {};
  if (caps.exposureMode?.includes('manual') && settings.exposureTime) {
    Object.assign(adv, { exposureMode: 'manual', exposureTime: settings.exposureTime });
  }
  if (caps.whiteBalanceMode?.includes('manual') && settings.colorTemperature) {
    Object.assign(adv, { whiteBalanceMode: 'manual', colorTemperature: settings.colorTemperature });
  }
  if (!Object.keys(adv).length) return;
  try { await track.applyConstraints({ advanced: [adv] }); } catch { /* non pris en charge */ }
}

function stopCamera() {
  clearInterval(liveTimer);
  liveTimer = null;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

/** Dessine dans le canevas de travail le carré central de l'image (ce que montre le viseur). */
function drawVisibleSquare(source, srcW, srcH) {
  const canvas = $('work-canvas');
  canvas.width = WORK_SIZE;
  canvas.height = WORK_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const side = Math.min(srcW, srcH);
  ctx.drawImage(source, (srcW - side) / 2, (srcH - side) / 2, side, side, 0, 0, WORK_SIZE, WORK_SIZE);
  return ctx;
}

function readFace(ctx) {
  const size = WORK_SIZE * GRID_RATIO;
  const offset = (WORK_SIZE - size) / 2;
  return sampleFace(ctx, offset, offset, size);
}

function livePreview() {
  const video = $('video');
  if (state.pending || !video.videoWidth) return;
  paintGrid(readFace(drawVisibleSquare(video, video.videoWidth, video.videoHeight)));
}

// ---------- Écran de scan ----------

function currentScan() {
  if (state.singleFace) return SCAN_ORDER.find((s) => s.face === state.singleFace);
  return SCAN_ORDER[state.step];
}

function renderScan() {
  const scan = currentScan();
  const index = SCAN_ORDER.indexOf(scan);
  $('scan-title').textContent = state.singleFace
    ? `Reprendre la face ${FACE_NAMES[scan.face].toLowerCase()}`
    : `Face ${index + 1} / 6 — ${FACE_NAMES[scan.face]}`;
  $('scan-instruction').innerHTML = state.singleFace
    ? `Tiens le cube comme lors du premier scan de cette face. ${scan.instruction(chip)}`
    : scan.instruction(chip);

  $('progress').innerHTML = SCAN_ORDER.map((s, i) => {
    const hex = faceHex(s.face);
    const cls = ['dot', i === index && 'current', hex && 'done'].filter(Boolean).join(' ');
    return `<span class="${cls}" style="--c:${hex || '#374151'}"></span>`;
  }).join('');

  state.pending = null;
  $('still').classList.add('hidden');
  $('video').classList.remove('hidden');
  $('scan-warning').classList.add('hidden');
  $('camera-msg').classList.toggle('hidden', !!stream || !$('camera-msg').textContent);
  $('confirm-actions').classList.add('hidden');
  $('capture-actions').classList.remove('hidden');
  paintGrid(null);
}

function handleCapture(ctx) {
  const scan = currentScan();
  const rgbs = readFace(ctx);
  state.pending = rgbs;

  const still = $('still');
  still.src = $('work-canvas').toDataURL('image/jpeg', 0.85);
  still.classList.remove('hidden');
  $('video').classList.add('hidden');
  $('camera-msg').classList.add('hidden');
  paintGrid(rgbs);

  // Un centre identique à une face déjà scannée signale un mauvais mouvement du cube.
  const twin = FACE_ORDER.find((f) => f !== scan.face && state.faces[f]
    && colorDistance(state.faces[f][4].rgb, rgbs[4]) < SAME_CENTER_DISTANCE);
  const warn = $('scan-warning');
  if (twin) {
    warn.innerHTML = `Le centre ressemble beaucoup à celui de la face ${FACE_NAMES[twin].toLowerCase()} ${chip(twin)}. `
      + 'As-tu bien tourné le cube ? Si les deux couleurs sont vraiment différentes, valide quand même.';
    warn.classList.remove('hidden');
  } else {
    warn.classList.add('hidden');
  }

  $('capture-actions').classList.add('hidden');
  $('confirm-actions').classList.remove('hidden');
}

function captureFromVideo() {
  const video = $('video');
  if (!video.videoWidth) return;
  handleCapture(drawVisibleSquare(video, video.videoWidth, video.videoHeight));
}

function captureFromFile(file) {
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    handleCapture(drawVisibleSquare(img, img.naturalWidth, img.naturalHeight));
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(file);
}

function acceptFace() {
  const scan = currentScan();
  // Une reprise de face efface les corrections manuelles faites sur cette face.
  state.faces[scan.face] = state.pending.map((rgb, i) => ({
    rgb, color: i === 4 ? scan.face : null, manual: false,
  }));
  state.pending = null;
  save();

  if (state.singleFace) {
    state.singleFace = null;
    openReview();
    return;
  }
  if (state.step === 0) lockCamera();
  state.step++;
  if (state.step >= SCAN_ORDER.length) openReview();
  else renderScan();
}

// ---------- Écran de vérification ----------

function reclassify() {
  if (!FACE_ORDER.every((f) => state.faces[f])) return;
  const stickers = FACE_ORDER.flatMap((f) => state.faces[f]);
  const { colors, flags, rotations, suspicious } = recognize(stickers);
  // Photos prises le cube ou le téléphone tourné : on les remet dans le bon sens.
  for (const [f, q] of Object.entries(rotations)) {
    state.faces[f] = rotateFace(state.faces[f], q);
    state.rotated.add(f);
  }
  FACE_ORDER.flatMap((f) => state.faces[f]).forEach((st, i) => { st.color = colors[i]; st.flag = flags[i]; });
  state.suspicious = suspicious;
}

function facesAsColors() {
  return Object.fromEntries(FACE_ORDER.map((f) => [f, state.faces[f].map((s) => s.color)]));
}

function openReview() {
  reclassify();
  save();
  state.selected = null;
  show('review');
  renderReview();
}

function renderReview() {
  const net = $('net');
  net.innerHTML = '';
  for (const f of FACE_ORDER) {
    const face = document.createElement('div');
    face.className = `face face-${f}`;
    const label = document.createElement('button');
    label.className = 'face-label';
    label.textContent = `${FACE_NAMES[f]} ↻`;
    label.title = 'Reprendre cette face en photo';
    label.addEventListener('click', () => retakeFace(f));
    face.appendChild(label);
    const stickers = document.createElement('div');
    stickers.className = 'stickers';
    state.faces[f].forEach((st, i) => {
      const b = document.createElement('button');
      b.className = 'sticker';
      if (i === 4) b.classList.add('center');
      if (st.manual) b.classList.add('manual');
      if (st.flag) b.classList.add(`flag-${st.flag}`);
      if (state.selected && state.selected[0] === f && state.selected[1] === i) b.classList.add('selected');
      b.style.background = faceHex(st.color);
      b.setAttribute('aria-label', `${FACE_NAMES[f]} case ${i + 1} : couleur ${FACE_NAMES[st.color].toLowerCase()}`);
      if (i === 4) b.disabled = true; // le centre définit la couleur de la face
      else b.addEventListener('click', () => { state.selected = [f, i]; renderReview(); });
      stickers.appendChild(b);
    });
    face.appendChild(stickers);
    net.appendChild(face);
  }

  const palette = $('palette');
  palette.innerHTML = '';
  for (const f of FACE_ORDER) {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.style.background = faceHex(f);
    b.title = `Comme le centre de la face ${FACE_NAMES[f].toLowerCase()}`;
    b.setAttribute('aria-label', b.title);
    b.disabled = !state.selected;
    b.addEventListener('click', () => setSelectedColor(f));
    palette.appendChild(b);
  }

  const result = validateCube(facesAsColors());
  const box = $('validation');
  const flagged = FACE_ORDER.flatMap((f) => state.faces[f]).filter((st) => st.flag).length;
  const names = (fs) => fs.map((f) => `${FACE_NAMES[f].toLowerCase()} ${chip(f)}`).join(', ');
  const rotatedNote = state.rotated.size
    ? `<p>↻ Photo remise dans le bon sens : face ${names([...state.rotated])}. Vérifie qu'elle correspond à ton cube.</p>` : '';
  if (result.ok && state.suspicious.length) {
    result.ok = false;
    box.className = 'validation error';
    box.innerHTML = '<p>⚠️ Trop de cases ne correspondent pas à un vrai cube : une photo a sans doute été prise '
      + `avec le cube mal orienté. Reprends la face ${names(state.suspicious)} (touche son nom) en suivant bien la consigne.</p>`
      + rotatedNote;
  } else if (result.ok) {
    box.className = 'validation ok';
    box.innerHTML = '✅ Cube valide ! Tu peux passer à la résolution.'
      + (flagged ? `<p>👀 ${flagged === 1 ? '1 case est' : `${flagged} cases sont`} en pointillés : `
        + 'couleur douteuse ou corrigée grâce à la logique du cube. Compare-les avec ton cube.</p>' : '')
      + rotatedNote;
  } else {
    box.className = 'validation error';
    box.innerHTML = result.errors.map((e) => `<p>⚠️ ${e}</p>`).join('');
  }
  $('btn-solve').disabled = !result.ok;
}

function setSelectedColor(f) {
  if (!state.selected) return;
  const [face, i] = state.selected;
  const st = state.faces[face][i];
  st.color = f;
  st.manual = true;
  reclassify();
  save();
  renderReview();
}

function retakeFace(f) {
  state.rotated.delete(f);
  state.singleFace = f;
  show('scan');
  renderScan();
}

// ---------- Résolution pas à pas ----------

const STAGE_GOALS = {
  cross: (c) => `Objectif : une croix ${c('D')} sur la face du bas, chaque arête alignée avec le centre `
    + 'de la face voisine. Pas de formule à apprendre : on amène chaque arête à sa place.',
  corners: (c) => `Objectif : terminer la face ${c('D')} du bas et la première couronne. Méthode : amène le coin `
    + 'juste au-dessus de sa place, puis répète la formule « côté, haut, côté inverse, haut inverse » '
    + '(par exemple R U R\' U\') jusqu\'à ce qu\'il soit bien placé : 1, 3 ou 5 fois.',
  middle: () => 'Objectif : les 4 arêtes de la couronne du milieu. Amène l\'arête sur la face du haut, '
    + 'au-dessus du centre de sa couleur, puis insère-la vers la droite ou vers la gauche avec la formule.',
  topcross: (c) => `Objectif : une croix ${c('U')} sur le dessus (les côtés ne sont pas encore bons). `
    + 'Formule : F R U R\' U\' F\', 1 à 3 fois selon le dessin (point, L ou ligne).',
  topedges: () => 'Objectif : chaque arête du haut en face du centre de sa couleur. '
    + 'Formule : R U R\' U R U2 R\', qui échange des arêtes du haut.',
  topcorners: () => 'Objectif : chaque coin du haut à sa place, même s\'il est mal tourné. '
    + 'Formule : U R U\' L\' U R\' U\' L, qui fait tourner trois coins.',
  orient: (c) => `Objectif : finir ! Chaque coin du haut est tourné avec R' D' R D (2 ou 4 fois) jusqu'à avoir ${c('U')} au-dessus. `
    + '<b>Le bas a l\'air de se défaire : c\'est normal.</b> Ne t\'arrête pas au milieu et ne tourne pas tout le cube, '
    + 'seulement la face du haut entre deux coins.',
};

/** Pastille d'une face de résolution (le cube peut être tenu autrement qu'au scan). */
function sChip(f) {
  return chip(state.solution.faceMap[f]);
}

function pieceChips(name) {
  return [...name].map(sChip).join('');
}

function substepText(label) {
  switch (label.type) {
    case 'edge': {
      const n = EDGE_NAMES[label.piece];
      return n.includes('D')
        ? `Place l'arête ${pieceChips(n)} : ${sChip('D')} en bas, contre le centre ${sChip(n.replace('D', ''))}.`
        : `Place l'arête ${pieceChips(n)} entre les centres ${sChip(n[0])} et ${sChip(n[1])}.`;
    }
    case 'corner':
      return `Place le coin ${pieceChips(CORNER_NAMES[label.piece])} en bas, entre ses trois centres.`;
    case 'topcross': return `Forme la croix ${sChip('U')} sur le dessus.`;
    case 'topedges': return 'Aligne chaque arête du haut avec le centre de sa couleur.';
    case 'topcorners': return 'Mets chaque coin du haut à sa place.';
    case 'twist': return `Tourne le coin en haut, devant à droite, jusqu'à avoir ${sChip('U')} sur le dessus.`;
    case 'nextcorner': return 'Amène le coin suivant en haut, devant à droite (tourne seulement la face du haut).';
    case 'align': return 'Dernier tour de la face du haut !';
    default: return '';
  }
}

function startSolve() {
  const facelets = toFaceletString(facesAsColors());
  const btn = $('btn-solve');
  btn.disabled = true;
  btn.textContent = 'Recherche de la meilleure prise en main…';
  // On laisse l'affichage se mettre à jour avant le calcul (24 orientations essayées).
  setTimeout(() => {
    let best;
    try {
      best = bestSolve(facelets);
    } catch (err) {
      alert(`Impossible de résoudre ce cube : ${err.message}`);
      return;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Voir les étapes de résolution';
    }
    const result = best.solution;
    const steps = [];
    result.stages.forEach((st, si) => st.substeps.forEach((ss, ui) => ss.blocks.forEach((b, bi) =>
      b.moves.forEach((move, mi) => steps.push({ stage: si, substep: ui, block: bi, moveInBlock: mi, move })))));
    let cube = fromFacelets(best.facelets);
    const states = [toFacelets(cube)];
    for (const st of steps) { cube = applyMove(cube, st.move); states.push(toFacelets(cube)); }
    const alreadyDone = result.stages.map((st, k) => (st.substeps.length ? null : k + 1)).filter(Boolean)
      .filter((k, n, arr) => k === n + 1); // étapes faites d'affilée depuis le début
    state.solution = { stages: result.stages, steps, states, faceMap: best.faceMap, alreadyDone };
    state.index = 0;
    show('solve');
    renderSolve();
  }, 30);
}

// ---------- Lecture automatique ----------

const SPEED_KEY = 'rubik-coach-speed';
const play = { timer: null, stage: null, delay: Number(localStorage.getItem(SPEED_KEY)) || 1600 };

/** Fait défiler les mouvements jusqu'au début de l'étape suivante. */
function startPlay() {
  const { steps } = state.solution;
  if (state.index >= steps.length) return;
  play.stage = steps[state.index].stage;
  scheduleTick();
  renderPlay();
}

function scheduleTick() {
  clearTimeout(play.timer);
  play.timer = setTimeout(() => {
    const { steps } = state.solution;
    goTo(state.index + 1);
    $('move-card').classList.remove('tick');
    void $('move-card').offsetWidth; // relance l'animation
    $('move-card').classList.add('tick');
    const next = steps[state.index];
    if (!next || next.stage !== play.stage) stopPlay(); // étape terminée : on laisse lire l'explication suivante
    else scheduleTick();
  }, play.delay);
}

function stopPlay() {
  clearTimeout(play.timer);
  play.timer = null;
  renderPlay();
}

function renderPlay() {
  const btn = $('btn-play');
  const playing = !!play.timer;
  btn.textContent = playing ? '⏸ Pause' : '▶ Lecture';
  btn.classList.toggle('playing', playing);
  btn.disabled = !state.solution || state.index >= state.solution.steps.length;
  document.querySelectorAll('.speed button').forEach((b) => {
    b.setAttribute('aria-checked', String(Number(b.dataset.speed) === play.delay));
  });
}

function goTo(i) {
  const n = state.solution.steps.length;
  state.index = Math.max(0, Math.min(n, i));
  renderSolve();
}

function renderSolve() {
  const { stages, steps, states } = state.solution;
  const i = state.index;
  const done = i >= steps.length;
  const step = steps[Math.min(i, steps.length - 1)];
  const stageIdx = done ? stages.length - 1 : step?.stage ?? 0;
  const stage = stages[stageIdx];

  $('stage-pills').innerHTML = stages.map((st, k) => {
    const cls = k === stageIdx && !done ? 'pill current' : (k < stageIdx || done) ? 'pill done' : 'pill';
    return `<button class="${cls}" data-stage="${k}" title="${st.title}">${k + 1}</button>`;
  }).join('');
  $('stage-pills').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    stopPlay();
    const k = Number(b.dataset.stage);
    const first = steps.findIndex((s) => s.stage >= k);
    goTo(first < 0 ? steps.length : first);
  }));

  $('stage-title').textContent = done ? 'Cube résolu !' : `Étape ${stageIdx + 1} / 7 — ${stage.title}`;
  const { faceMap, alreadyDone } = state.solution;
  const sameAsScan = Object.entries(faceMap).every(([k, v]) => k === v);
  $('hold-reminder').innerHTML = `Tiens le cube : ${sChip('F')} devant toi, ${sChip('U')} en haut, ${sChip('D')} en bas.`
    + (sameAsScan ? ' (comme pour la 1re photo)' : ' <b>Attention, ce n\'est pas comme pour la 1re photo</b> : '
      + 'cette prise en main raccourcit la résolution.')
    + (i === 0 && alreadyDone.length
      ? `<br>👍 Déjà fait sur ton cube : étape${alreadyDone.length > 1 ? 's' : ''} ${alreadyDone.join(', ')}.` : '');
  $('stage-goal').innerHTML = done ? '' : STAGE_GOALS[stage.id](sChip);

  const colorOf = (f) => faceHex(faceMap[f]);
  renderCube($('cube-front'), states[i], colorOf, { view: 'front', move: done ? null : step.move });
  renderCube($('cube-back'), states[i], colorOf, { view: 'back' });

  $('move-card').classList.toggle('hidden', done);
  $('solved-card').classList.toggle('hidden', !done);
  if (!done) {
    const substep = stage.substeps[step.substep];
    $('substep-label').innerHTML = substepText(substep.label);
    // Mouvements de la sous-étape, regroupés par formule.
    let k = steps.findIndex((s) => s.stage === step.stage && s.substep === step.substep);
    $('move-seq').innerHTML = substep.blocks.map((b) => {
      const chips = b.moves.map((m) => {
        const cls = k === i ? 'mv current' : k < i ? 'mv done' : 'mv';
        k++;
        return `<span class="${cls}">${m}</span>`;
      }).join('');
      return `<span class="block ${b.kind}">${chips}</span>`;
    }).join('');
    $('move-name').textContent = step.move;
    $('move-desc').textContent = describeMove(step.move);
  }

  $('move-counter').textContent = done ? `${steps.length} mouvements` : `${i + 1} / ${steps.length}`;
  $('btn-prev').disabled = i === 0;
  renderPlay();
  $('btn-next').textContent = done ? 'Nouveau cube' : i === steps.length - 1 ? 'Terminer ✔' : 'Suivant ▶';
}

// ---------- Initialisation ----------

function startScan() {
  state.rotated = new Set();
  state.faces = {};
  state.step = 0;
  state.singleFace = null;
  localStorage.removeItem(STORAGE_KEY);
  show('scan');
  renderScan();
}

function init() {
  buildGrid();

  const saved = load();
  if (saved && FACE_ORDER.every((f) => saved[f])) $('btn-resume').classList.remove('hidden');

  $('btn-start').addEventListener('click', startScan);
  $('btn-resume').addEventListener('click', () => { state.faces = load(); openReview(); });
  $('btn-capture').addEventListener('click', captureFromVideo);
  $('file-input').addEventListener('change', (e) => { captureFromFile(e.target.files[0]); e.target.value = ''; });
  $('btn-retake').addEventListener('click', renderScan);
  $('btn-accept').addEventListener('click', acceptFace);
  $('btn-back-home').addEventListener('click', () => {
    if (state.singleFace) { state.singleFace = null; openReview(); } else show('home');
  });
  $('btn-restart').addEventListener('click', startScan);
  $('btn-solve').addEventListener('click', startSolve);
  $('btn-prev').addEventListener('click', () => { stopPlay(); goTo(state.index - 1); });
  $('btn-next').addEventListener('click', () => {
    stopPlay();
    if (state.index >= state.solution.steps.length) startScan(); else goTo(state.index + 1);
  });
  $('btn-play').addEventListener('click', () => (play.timer ? stopPlay() : startPlay()));
  document.querySelectorAll('.speed button').forEach((b) => b.addEventListener('click', () => {
    play.delay = Number(b.dataset.speed);
    localStorage.setItem(SPEED_KEY, play.delay);
    if (play.timer) scheduleTick();
    renderPlay();
  }));
  $('btn-back-review').addEventListener('click', openReview);
  document.addEventListener('keydown', (e) => {
    if (!$('screen-solve').classList.contains('active')) return;
    if (e.key === 'ArrowRight') { stopPlay(); goTo(state.index + 1); }
    if (e.key === 'ArrowLeft') { stopPlay(); goTo(state.index - 1); }
    if (e.key === ' ') { e.preventDefault(); if (play.timer) stopPlay(); else startPlay(); }
  });
}

// ---------- Installation (PWA) ----------

function setupInstall() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* hors ligne indisponible */ });
  }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return;

  let deferred = null;
  const btn = $('btn-install');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    btn.classList.remove('hidden');
    $('install-hint').classList.add('hidden');
  });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.classList.add('hidden');
  });
  window.addEventListener('appinstalled', () => btn.classList.add('hidden'));
  // Android sans invite automatique (navigateur autre que Chrome) : explication manuelle.
  if (/Android/i.test(navigator.userAgent)) {
    setTimeout(() => { if (!deferred) $('install-hint').classList.remove('hidden'); }, 3000);
  }
}

init();
setupInstall();
