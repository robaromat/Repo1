// Détection des couleurs : échantillonnage d'image et classification.

import { COLORS } from './cube.js';

// ---------- Conversions ----------

export function rgbToHsv([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max];
}

export function rgbToLab([r, g, b]) {
  const lin = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labDistance(a, b) {
  // Distance Lab où la luminosité compte moins que la teinte :
  // une même couleur varie surtout en luminosité selon l'éclairage.
  const dL = (a[0] - b[0]) * 0.5;
  return Math.hypot(dL, a[1] - b[1], a[2] - b[2]);
}

// ---------- Classification « à froid » (aperçu en direct) ----------

/** Devine une couleur à partir de la teinte, sans calibration. */
export function guessColor(rgb) {
  const [h, s, v] = rgbToHsv(rgb);
  if (s < 0.28 && v > 0.35) return 'W';
  if (h >= 330 || h < 14) return 'R';
  if (h < 38) return 'O';
  if (h < 75) return 'Y';
  if (h < 170) return 'G';
  if (h < 265) return 'B';
  return 'R';
}

// ---------- Classification finale (calibrée sur les centres) ----------

/**
 * Attribue une couleur à chaque case en prenant les 6 centres comme
 * références, avec la contrainte « 9 cases par couleur ».
 *
 * @param stickers tableau de 54 objets {rgb, color, manual} (ordre U R F D L B)
 * @returns tableau de 54 couleurs
 */
export function classifyAll(stickers) {
  const centerIdx = [4, 13, 22, 31, 40, 49];
  const refs = {};
  for (const i of centerIdx) {
    const st = stickers[i];
    refs[st.color] = rgbToLab(st.rgb);
  }
  // Si deux centres ont la même couleur, on ne peut pas calibrer : on garde la devinette.
  if (Object.keys(refs).length !== 6) {
    return stickers.map((st) => st.color);
  }

  const result = new Array(54).fill(null);
  const remaining = Object.fromEntries(COLORS.map((c) => [c, 9]));

  // Centres et corrections manuelles sont fixés.
  stickers.forEach((st, i) => {
    if (centerIdx.includes(i) || st.manual) {
      result[i] = st.color;
      remaining[st.color]--;
    }
  });

  // Toutes les paires (case, couleur) triées par distance ; affectation gloutonne.
  const pairs = [];
  stickers.forEach((st, i) => {
    if (result[i]) return;
    const lab = rgbToLab(st.rgb);
    for (const c of COLORS) pairs.push([labDistance(lab, refs[c]), i, c]);
  });
  pairs.sort((a, b) => a[0] - b[0]);

  for (const [, i, c] of pairs) {
    if (result[i] || remaining[c] <= 0) continue;
    result[i] = c;
    remaining[c]--;
  }
  // Si les quotas sont dépassés (corrections manuelles incohérentes), on complète au plus proche.
  stickers.forEach((st, i) => {
    if (!result[i]) result[i] = guessColor(st.rgb);
  });
  return result;
}

// ---------- Échantillonnage d'image ----------

function median(values) {
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
}

/**
 * Lit les 9 couleurs d'une face dans une zone carrée d'une image.
 * @param ctx contexte 2D contenant l'image
 * @param x,y,size zone carrée (en pixels) couvrant toute la face
 * @returns 9 couleurs RGB [r,g,b], ligne par ligne
 */
export function sampleFace(ctx, x, y, size) {
  const cell = size / 3;
  const inner = cell * 0.45; // on échantillonne le centre de chaque case (évite les bords noirs)
  const out = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = x + cell * (col + 0.5);
      const cy = y + cell * (row + 0.5);
      const sx = Math.round(cx - inner / 2);
      const sy = Math.round(cy - inner / 2);
      const sw = Math.max(1, Math.round(inner));
      const data = ctx.getImageData(sx, sy, sw, sw).data;
      const rs = [], gs = [], bs = [];
      for (let p = 0; p < data.length; p += 4) {
        rs.push(data[p]); gs.push(data[p + 1]); bs.push(data[p + 2]);
      }
      out.push([median(rs), median(gs), median(bs)]);
    }
  }
  return out;
}
