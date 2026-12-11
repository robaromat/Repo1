// Détection des couleurs : échantillonnage d'image et classification.
//
// Aucune palette fixe : les 6 centres scannés servent de références. Cela
// fonctionne avec n'importe quel jeu de couleurs (pastels, teintes proches
// comme bleu clair / bleu foncé) et s'adapte à l'éclairage.

// ---------- Conversions ----------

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

/** Distance perceptuelle (CIE76). La luminosité compte autant que la teinte :
 *  c'est elle qui distingue un bleu clair d'un bleu foncé. */
export function colorDistance(rgbA, rgbB) {
  const a = rgbToLab(rgbA), b = rgbToLab(rgbB);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/**
 * Couleur d'affichage : la photo est souvent sombre et terne. On applique un
 * gain commun (pour garder l'écart clair / foncé entre couleurs) puis on
 * renforce la saturation.
 * @param gain facteur de luminosité commun à tout le cube
 */
export function displayRgb([r, g, b], gain = 1, saturation = 1.35) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  return [r, g, b].map((v) => Math.max(0, Math.min(255, (y + (v - y) * saturation) * gain)));
}

/** Gain qui amène le centre le plus lumineux vers 240. */
export function displayGain(centerRgbs) {
  const max = Math.max(...centerRgbs.flat(), 1);
  return Math.min(3, 240 / max);
}

// ---------- Classification (calibrée sur les centres) ----------

/**
 * Attribue à chaque case la lettre de la face dont le centre lui ressemble le
 * plus, avec la contrainte « 9 cases par couleur ».
 *
 * @param stickers tableau de 54 objets {rgb, color, manual} (ordre U R F D L B)
 * @param faceOrder lettres des faces dans le même ordre (U R F D L B)
 * @returns tableau de 54 lettres de face
 */
export function classifyAll(stickers, faceOrder) {
  const refs = {};
  faceOrder.forEach((f, k) => { refs[f] = rgbToLab(stickers[k * 9 + 4].rgb); });

  const result = new Array(54).fill(null);
  const remaining = Object.fromEntries(faceOrder.map((f) => [f, 9]));

  // Centres et corrections manuelles sont fixés.
  stickers.forEach((st, i) => {
    const isCenter = i % 9 === 4;
    if (isCenter) result[i] = faceOrder[Math.floor(i / 9)];
    else if (st.manual) result[i] = st.color;
    if (result[i]) remaining[result[i]]--;
  });

  // Toutes les paires (case, couleur) triées par distance ; affectation gloutonne.
  const pairs = [];
  const labs = stickers.map((st) => rgbToLab(st.rgb));
  stickers.forEach((st, i) => {
    if (result[i]) return;
    for (const f of faceOrder) {
      const a = labs[i], b = refs[f];
      pairs.push([Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), i, f]);
    }
  });
  pairs.sort((a, b) => a[0] - b[0]);

  for (const [, i, f] of pairs) {
    if (result[i] || remaining[f] <= 0) continue;
    result[i] = f;
    remaining[f]--;
  }
  // Quotas dépassés par des corrections manuelles incohérentes : on complète au plus proche.
  for (const [, i, f] of pairs) if (!result[i]) result[i] = f;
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
  const inner = cell * 0.45; // centre de chaque case seulement (évite les bords noirs)
  const out = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = x + cell * (col + 0.5);
      const cy = y + cell * (row + 0.5);
      const sw = Math.max(1, Math.round(inner));
      const data = ctx.getImageData(Math.round(cx - inner / 2), Math.round(cy - inner / 2), sw, sw).data;
      const rs = [], gs = [], bs = [];
      for (let p = 0; p < data.length; p += 4) {
        rs.push(data[p]); gs.push(data[p + 1]); bs.push(data[p + 2]);
      }
      // La médiane écarte les reflets et les petites rayures.
      out.push([median(rs), median(gs), median(bs)]);
    }
  }
  return out;
}
