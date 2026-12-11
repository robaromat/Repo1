import {
  COLORS, COLOR_INFO, FACE_ORDER, FACE_NAMES, SCAN_ORDER,
  validateCube, toFaceletString,
} from './cube.js';
import { guessColor, classifyAll, sampleFace } from './colors.js';

const STORAGE_KEY = 'rubik-coach-scan-v1';
const GRID_RATIO = 0.8;   // la grille occupe 80 % du viseur
const WORK_SIZE = 600;    // taille du carré de travail (px)

const $ = (id) => document.getElementById(id);

const state = {
  faces: {},          // { F: [{rgb, color, manual}, ×9], ... }
  step: 0,            // index dans SCAN_ORDER
  singleFace: null,   // face reprise depuis l'écran de vérification
  pending: null,      // face capturée en attente de validation
  selected: null,     // [face, index] case sélectionnée pour correction
};

let stream = null;
let liveTimer = null;

// ---------- Navigation ----------

function show(screen) {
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

function paintGrid(colors) {
  $('grid').querySelectorAll('.cell').forEach((cell, i) => {
    const c = colors?.[i];
    cell.style.setProperty('--sticker', c ? COLOR_INFO[c].hex : 'transparent');
    cell.classList.toggle('filled', !!c);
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
  } catch (err) {
    msg.textContent = 'Accès à la caméra refusé ou impossible. Tu peux importer une photo à la place.';
    msg.classList.remove('hidden');
  }
}

function stopCamera() {
  clearInterval(liveTimer);
  liveTimer = null;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

/** Dessine dans le canevas de travail la zone carrée visible du viseur. */
function drawVisibleSquare(source, srcW, srcH) {
  const canvas = $('work-canvas');
  canvas.width = WORK_SIZE;
  canvas.height = WORK_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // Le viseur est carré et l'image est en « object-fit: cover » : on garde le carré central.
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
  const ctx = drawVisibleSquare(video, video.videoWidth, video.videoHeight);
  paintGrid(readFace(ctx).map(guessColor));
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
  $('scan-instruction').innerHTML = scan.instruction;

  $('progress').innerHTML = SCAN_ORDER.map((s, i) => {
    const done = !!state.faces[s.face];
    const cls = i === index ? 'dot current' : done ? 'dot done' : 'dot';
    return `<span class="${cls}" style="--c:${COLOR_INFO[s.center].hex}"></span>`;
  }).join('');

  state.pending = null;
  $('still').classList.add('hidden');
  $('video').classList.remove('hidden');
  $('scan-warning').classList.add('hidden');
  $('camera-msg').classList.toggle('hidden', !!stream || !$('camera-msg').textContent);
  $('confirm-actions').classList.add('hidden');
  document.querySelector('.scan-actions:not(.confirm)').classList.remove('hidden');
  paintGrid(null);
}

function handleCapture(ctx) {
  const scan = currentScan();
  const rgbs = readFace(ctx);
  const colors = rgbs.map(guessColor);
  state.pending = rgbs.map((rgb, i) => ({ rgb, color: colors[i], manual: false }));

  const still = $('still');
  still.src = $('work-canvas').toDataURL('image/jpeg', 0.85);
  still.classList.remove('hidden');
  $('video').classList.add('hidden');
  paintGrid(colors);
  $('camera-msg').classList.add('hidden');

  const warn = $('scan-warning');
  if (colors[4] !== scan.center) {
    warn.innerHTML = `Le centre détecté semble <b>${COLOR_INFO[colors[4]].name.toLowerCase()}</b> alors que `
      + `<b>${COLOR_INFO[scan.center].name.toLowerCase()}</b> est attendu. Vérifie l'orientation du cube `
      + 'ou l\'éclairage (tu pourras corriger à la fin).';
    warn.classList.remove('hidden');
  } else {
    warn.classList.add('hidden');
  }

  document.querySelector('.scan-actions:not(.confirm)').classList.add('hidden');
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
  // Le centre définit la face : on le force à la couleur attendue,
  // l'utilisateur pourra corriger à l'écran de vérification.
  state.pending[4].color = scan.center;
  state.faces[scan.face] = state.pending;
  state.pending = null;
  save();

  if (state.singleFace) {
    state.singleFace = null;
    openReview();
    return;
  }
  state.step++;
  if (state.step >= SCAN_ORDER.length) openReview();
  else renderScan();
}

// ---------- Écran de vérification ----------

function allStickers() {
  return FACE_ORDER.flatMap((f) => state.faces[f]);
}

function reclassify() {
  if (!FACE_ORDER.every((f) => state.faces[f])) return;
  const stickers = allStickers();
  const colors = classifyAll(stickers);
  stickers.forEach((st, i) => { st.color = colors[i]; });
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
      if (st.manual) b.classList.add('manual');
      if (state.selected && state.selected[0] === f && state.selected[1] === i) b.classList.add('selected');
      b.style.background = COLOR_INFO[st.color].hex;
      b.setAttribute('aria-label', `${FACE_NAMES[f]} case ${i + 1} : ${COLOR_INFO[st.color].name}`);
      b.addEventListener('click', () => { state.selected = [f, i]; renderReview(); });
      stickers.appendChild(b);
    });
    face.appendChild(stickers);
    net.appendChild(face);
  }

  const palette = $('palette');
  palette.innerHTML = '';
  palette.classList.toggle('disabled', !state.selected);
  for (const c of COLORS) {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.style.background = COLOR_INFO[c].hex;
    b.title = COLOR_INFO[c].name;
    b.setAttribute('aria-label', COLOR_INFO[c].name);
    b.disabled = !state.selected;
    b.addEventListener('click', () => setSelectedColor(c));
    palette.appendChild(b);
  }

  const result = validateCube(facesAsColors());
  const box = $('validation');
  if (result.ok) {
    box.className = 'validation ok';
    box.innerHTML = '✅ Cube valide ! Tu peux passer à la résolution.';
  } else {
    box.className = 'validation error';
    box.innerHTML = result.errors.map((e) => `<p>⚠️ ${e}</p>`).join('');
  }
  $('btn-solve').disabled = !result.ok;
}

function setSelectedColor(c) {
  if (!state.selected) return;
  const [f, i] = state.selected;
  const st = state.faces[f][i];
  st.color = c;
  st.manual = true;
  reclassify();
  save();
  renderReview();
}

function retakeFace(f) {
  state.singleFace = f;
  show('scan');
  renderScan();
}

// ---------- Initialisation ----------

function startScan() {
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
  $('btn-solve').addEventListener('click', () => {
    // Étape suivante : générer et expliquer la résolution (méthode débutant).
    console.info('Facettes :', toFaceletString(facesAsColors()));
    alert('Scan terminé ! Les étapes de résolution arrivent dans la prochaine version.');
  });
}

init();
