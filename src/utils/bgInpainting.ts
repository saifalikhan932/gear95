import { releaseCanvasMemory } from './pdfCanvasCore';

function colorDistSq(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Estimates dominant surface RGB from exterior background ring samples using quantized
 * bucketing so dark strokes from adjacent lines or table rules never bias surface selection.
 */
function findSurfaceReferenceRgb(
  samples: Array<[number, number, number]>
): [number, number, number] {
  if (samples.length === 0) return [255, 255, 255];

  const buckets = new Map<
    string,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();

  for (const [r, g, b] of samples) {
    const key = `${r >> 3},${g >> 3},${b >> 3}`;
    const entry = buckets.get(key);
    if (entry) {
      entry.count++;
      entry.sumR += r;
      entry.sumG += g;
      entry.sumB += b;
    } else {
      buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
    }
  }

  let best = { count: 0, sumR: 255, sumG: 255, sumB: 255 };
  for (const entry of buckets.values()) {
    if (entry.count > best.count) best = entry;
  }

  return [
    Math.round(best.sumR / Math.max(1, best.count)),
    Math.round(best.sumG / Math.max(1, best.count)),
    Math.round(best.sumB / Math.max(1, best.count)),
  ];
}

/**
 * Fills any null entries along a 1D perimeter scanline via smooth linear interpolation
 * between nearest clean neighbor pixels, preventing adjacent text/grid strokes from bleeding.
 */
function interpolateScanline(
  line: Array<[number, number, number] | null>,
  fallback: [number, number, number]
): Array<[number, number, number]> {
  const len = line.length;
  const out: Array<[number, number, number]> = new Array(len);

  let firstValid = -1;
  for (let i = 0; i < len; i++) {
    if (line[i] !== null) {
      firstValid = i;
      break;
    }
  }
  if (firstValid === -1) {
    for (let i = 0; i < len; i++) out[i] = [...fallback];
    return out;
  }

  for (let i = 0; i < firstValid; i++) {
    out[i] = [...line[firstValid]!];
  }

  let lastValid = firstValid;
  out[firstValid] = [...line[firstValid]!];

  for (let i = firstValid + 1; i < len; i++) {
    const val = line[i];
    if (val !== null) {
      if (i - lastValid > 1) {
        const startRgb = line[lastValid]!;
        const span = i - lastValid;
        for (let k = lastValid + 1; k < i; k++) {
          const t = (k - lastValid) / span;
          out[k] = [
            startRgb[0] * (1 - t) + val[0] * t,
            startRgb[1] * (1 - t) + val[1] * t,
            startRgb[2] * (1 - t) + val[2] * t,
          ];
        }
      }
      out[i] = [...val];
      lastValid = i;
    }
  }

  for (let i = lastValid + 1; i < len; i++) {
    out[i] = [...line[lastValid]!];
  }

  return out;
}

/**
 * Clones the exact surrounding background texture, card tint, gradient, and horizontal/vertical
 * pattern lines around a text bounding box using outlier-filtered 4-band Coons patch inpainting
 * directly on source canvas pixels. Never flattens patterned card backgrounds into white boxes.
 */
export function renderInpaintedPatchCanvas(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number
): { canvas: HTMLCanvasElement; fallbackColor: string } {
  const cw = srcCanvas.width;
  const ch = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });

  const px = Math.max(0, Math.min(cw - 1, Math.floor(nx * cw)));
  const py = Math.max(0, Math.min(ch - 1, Math.floor(ny * ch)));
  const pw = Math.max(4, Math.min(cw - px, Math.ceil(nw * cw)));
  const ph = Math.max(4, Math.min(ch - py, Math.ceil(nh * ch)));

  const out = document.createElement('canvas');
  out.width = pw;
  out.height = ph;
  const oCtx = out.getContext('2d');
  if (!srcCtx || !oCtx || cw < 4 || ch < 4) {
    if (oCtx) {
      oCtx.fillStyle = '#FFFFFF';
      oCtx.fillRect(0, 0, pw, ph);
    }
    return { canvas: out, fallbackColor: '#FFFFFF' };
  }

  // Separate exterior band by a tiny haloGap so anti-aliased dark glyph fringes aren't cloned
  const haloGap = Math.max(1, Math.min(4, Math.round(ph * 0.07)));
  const bandDepth = Math.max(3, Math.min(10, Math.round(ph * 0.24)));

  const rx = Math.max(0, px - haloGap - bandDepth);
  const ry = Math.max(0, py - haloGap - bandDepth);
  const rxEnd = Math.min(cw, px + pw + haloGap + bandDepth);
  const ryEnd = Math.min(ch, py + ph + haloGap + bandDepth);
  const rw = Math.max(1, rxEnd - rx);
  const rh = Math.max(1, ryEnd - ry);

  const imgData = srcCtx.getImageData(rx, ry, rw, rh).data;
  const getPx = (absX: number, absY: number): [number, number, number] => {
    const x = Math.max(rx, Math.min(rxEnd - 1, absX)) - rx;
    const y = Math.max(ry, Math.min(ryEnd - 1, absY)) - ry;
    const idx = (y * rw + x) * 4;
    return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
  };

  // Pass 1: Gather exterior pixels to find authentic card/paper surface tint
  const allBandPixels: Array<[number, number, number]> = [];
  for (let c = 0; c < pw; c += Math.max(1, Math.floor(pw / 48))) {
    const absX = px + c;
    allBandPixels.push(getPx(absX, py - haloGap - 1));
    allBandPixels.push(getPx(absX, py - haloGap - 2));
    allBandPixels.push(getPx(absX, py + ph + haloGap));
    allBandPixels.push(getPx(absX, py + ph + haloGap + 1));
  }
  for (let r = 0; r < ph; r += Math.max(1, Math.floor(ph / 16))) {
    const absY = py + r;
    allBandPixels.push(getPx(px - haloGap - 1, absY));
    allBandPixels.push(getPx(px - haloGap - 2, absY));
    allBandPixels.push(getPx(px + pw + haloGap, absY));
    allBandPixels.push(getPx(px + pw + haloGap + 1, absY));
  }

  const refRgb = findSurfaceReferenceRgb(allBandPixels);
  // Allow subtle tinted waves/stripes/gradients while rejecting dark ink characters and sharp table lines
  const cleanDistSqThreshold = 52 * 52;

  // Estimate natural paper/card micro-grain stdDev from exterior pixels near surface tint
  let grainVarianceSum = 0;
  let grainCount = 0;
  for (const p of allBandPixels) {
    const dSq = colorDistSq(p, refRgb);
    if (dSq <= cleanDistSqThreshold) {
      const lumaDiff = ((p[0] - refRgb[0]) * 0.299 + (p[1] - refRgb[1]) * 0.587 + (p[2] - refRgb[2]) * 0.114);
      grainVarianceSum += lumaDiff * lumaDiff;
      grainCount++;
    }
  }
  const naturalGrainAmplitude = Math.min(3.2, Math.sqrt(grainVarianceSum / Math.max(1, grainCount)) * 0.45);

  const sampleCleanBandPixel = (
    coords: Array<[number, number]>
  ): [number, number, number] | null => {
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;
    for (const [ax, ay] of coords) {
      if (ax < 0 || ax >= cw || ay < 0 || ay >= ch) continue;
      const p = getPx(ax, ay);
      if (colorDistSq(p, refRgb) <= cleanDistSqThreshold) {
        sumR += p[0];
        sumG += p[1];
        sumB += p[2];
        count++;
      }
    }
    if (count === 0) return null;
    return [sumR / count, sumG / count, sumB / count];
  };

  // Pass 2: Extract outlier-filtered top, bottom, left, right perimeter scanlines
  const topRaw: Array<[number, number, number] | null> = new Array(pw);
  const bottomRaw: Array<[number, number, number] | null> = new Array(pw);
  for (let c = 0; c < pw; c++) {
    const absX = px + c;
    const tCoords: Array<[number, number]> = [];
    const bCoords: Array<[number, number]> = [];
    for (let d = 0; d < bandDepth; d++) {
      tCoords.push([absX, py - haloGap - 1 - d]);
      bCoords.push([absX, py + ph + haloGap + d]);
    }
    topRaw[c] = sampleCleanBandPixel(tCoords);
    bottomRaw[c] = sampleCleanBandPixel(bCoords);
  }

  const leftRaw: Array<[number, number, number] | null> = new Array(ph);
  const rightRaw: Array<[number, number, number] | null> = new Array(ph);
  for (let r = 0; r < ph; r++) {
    const absY = py + r;
    const lCoords: Array<[number, number]> = [];
    const rCoords: Array<[number, number]> = [];
    for (let d = 0; d < bandDepth; d++) {
      lCoords.push([px - haloGap - 1 - d, absY]);
      rCoords.push([px + pw + haloGap + d, absY]);
    }
    leftRaw[r] = sampleCleanBandPixel(lCoords);
    rightRaw[r] = sampleCleanBandPixel(rCoords);
  }

  const topLine = interpolateScanline(topRaw, refRgb);
  const bottomLine = interpolateScanline(bottomRaw, refRgb);
  const leftLine = interpolateScanline(leftRaw, refRgb);
  const rightLine = interpolateScanline(rightRaw, refRgb);

  const cTL = topLine[0];
  const cTR = topLine[pw - 1];
  const cBL = bottomLine[0];
  const cBR = bottomLine[pw - 1];

  // Pass 3: Directional Coons Patch reconstruction (H + V - B) preserving gradients, horizontal card bands & vertical stripes
  const patchImageData = oCtx.createImageData(pw, ph);
  const dest = patchImageData.data;

  for (let r = 0; r < ph; r++) {
    const v = (r + 0.5) / ph;
    const oneMinusV = 1 - v;
    const lPx = leftLine[r];
    const rPx = rightLine[r];

    for (let c = 0; c < pw; c++) {
      const u = (c + 0.5) / pw;
      const oneMinusU = 1 - u;
      const tPx = topLine[c];
      const bPx = bottomLine[c];

      const edgeDist = Math.min(r, ph - 1 - r, c, pw - 1 - c);
      // Deterministic lightweight paper/card micro-texture so scanned/textured PDFs don't look plastic-flat
      const hash = Math.sin((r + 1) * 12.9898 + (c + 1) * 78.233) * 43758.5453;
      const noiseSigned = ((hash - Math.floor(hash)) - 0.5) * 2 * naturalGrainAmplitude;

      const idx = (r * pw + c) * 4;
      for (let chIdx = 0; chIdx < 3; chIdx++) {
        const horiz = oneMinusU * lPx[chIdx] + u * rPx[chIdx];
        const vert = oneMinusV * tPx[chIdx] + v * bPx[chIdx];
        const bilin =
          oneMinusU * oneMinusV * cTL[chIdx] +
          u * oneMinusV * cTR[chIdx] +
          oneMinusU * v * cBL[chIdx] +
          u * v * cBR[chIdx];

        const coonsVal = horiz + vert - bilin;
        // Preserve full directional gradient & stripe texture with subtle grain matching
        dest[idx + chIdx] = clampByte(coonsVal * 0.96 + refRgb[chIdx] * 0.04 + noiseSigned);
      }

      // Smooth outer 2px feather so edges meld invisibly into any colored/textured card background
      dest[idx + 3] =
        edgeDist === 0 && pw > 8 && ph > 8
          ? 210
          : edgeDist === 1 && pw > 10 && ph > 10
            ? 242
            : 255;
    }
  }

  oCtx.putImageData(patchImageData, 0, 0);

  const fallbackColor =
    '#' +
    [refRgb[0], refRgb[1], refRgb[2]]
      .map((n) => clampByte(n).toString(16).padStart(2, '0'))
      .join('');

  return { canvas: out, fallbackColor };
}

export function generateInpaintedPatchDataUrl(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number
): string {
  const { canvas } = renderInpaintedPatchCanvas(srcCanvas, nx, ny, nw, nh);
  try {
    return canvas.toDataURL('image/png');
  } finally {
    releaseCanvasMemory(canvas);
  }
}

export async function generateInpaintedPatchPngBytes(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number
): Promise<Uint8Array> {
  const { canvas } = renderInpaintedPatchCanvas(srcCanvas, nx, ny, nw, nh);
  try {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode inpainted PNG patch.'))),
        'image/png',
        1
      );
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    releaseCanvasMemory(canvas);
  }
}
