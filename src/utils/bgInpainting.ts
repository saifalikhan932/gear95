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
 * Multi-directional neighborhood texture cloning for seamless inline PDF text replacement:
 * Detects ONLY the old text glyph strokes inside the box (leaving untouched card background pixels,
 * gradients, horizontal bars, and diagonal guilloche lines transparent/intact), then reconstructs
 * erased stroke pixels via 8-direction (0°, 90°, +45°, -45°) nearest clean neighbor cloning.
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
      oCtx.clearRect(0, 0, pw, ph);
    }
    return { canvas: out, fallbackColor: '#FFFFFF' };
  }

  // Separate exterior band by a small haloGap so glyph edge bleed never seeds exterior background tint
  const haloGap = Math.max(1, Math.min(3, Math.round(ph * 0.05)));
  const bandDepth = Math.max(4, Math.min(10, Math.round(ph * 0.25)));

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

  // Pass 1: Gather exterior perimeter samples to establish authentic background surface cluster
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
  const cleanDistSqThreshold = 58 * 58;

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

  // Pass 2: Extract row/column exterior clean lines (preserving gradients & horizontal/vertical waves)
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

  // Estimate dominant ink contrast intensity inside the text box
  const srcInside = new Uint8Array(pw * ph * 3);
  let maxInnerDist = 0;
  for (let r = 0; r < ph; r++) {
    for (let c = 0; c < pw; c++) {
      const p = getPx(px + c, py + r);
      const baseOff = (r * pw + c) * 3;
      srcInside[baseOff] = p[0];
      srcInside[baseOff + 1] = p[1];
      srcInside[baseOff + 2] = p[2];
      const dSq = Math.min(
        colorDistSq(p, refRgb),
        colorDistSq(p, topLine[c]),
        colorDistSq(p, leftLine[r])
      );
      if (dSq > maxInnerDist) maxInnerDist = dSq;
    }
  }

  // Adaptive ink threshold: catches dark or colored glyphs without stripping subtle card waves/stripes
  const inkDistSqThresh = Math.max(28 * 28, Math.min(54 * 54, maxInnerDist * 0.16));
  const rawInk = new Uint8Array(pw * ph);

  for (let r = 0; r < ph; r++) {
    const lPx = leftLine[r];
    const rPx = rightLine[r];
    for (let c = 0; c < pw; c++) {
      const off = (r * pw + c) * 3;
      const p: [number, number, number] = [srcInside[off], srcInside[off + 1], srcInside[off + 2]];
      const minSurfaceDist = Math.min(
        colorDistSq(p, refRgb),
        colorDistSq(p, topLine[c]),
        colorDistSq(p, bottomLine[c]),
        colorDistSq(p, lPx),
        colorDistSq(p, rPx)
      );
      if (minSurfaceDist > inkDistSqThresh) {
        rawInk[r * pw + c] = 1;
      }
    }
  }

  // Dilate ink mask slightly to absorb soft anti-aliased glyph halos without blotting out surrounding waves
  const dilateR = ph > 36 ? 2 : 1;
  const inkMask = new Uint8Array(pw * ph);
  for (let r = 0; r < ph; r++) {
    for (let c = 0; c < pw; c++) {
      if (rawInk[r * pw + c]) {
        inkMask[r * pw + c] = 2; // solid ink core
        continue;
      }
      let nearInk = false;
      for (let dy = -dilateR; dy <= dilateR && !nearInk; dy++) {
        const nyIdx = r + dy;
        if (nyIdx < 0 || nyIdx >= ph) continue;
        for (let dx = -dilateR; dx <= dilateR; dx++) {
          const nxIdx = c + dx;
          if (nxIdx >= 0 && nxIdx < pw && rawInk[nyIdx * pw + nxIdx]) {
            nearInk = true;
            break;
          }
        }
      }
      if (nearInk) {
        inkMask[r * pw + c] = 1; // fringe halo
      }
    }
  }

  // Pass 3: Multi-directional (0°, 90°, +45°, -45°) clean neighborhood cloning strictly over ink pixels
  const patchImageData = oCtx.createImageData(pw, ph);
  const dest = patchImageData.data;
  const dirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
  ];
  const maxRayDist = Math.max(12, Math.min(pw, Math.round(ph * 1.15)));

  for (let r = 0; r < ph; r++) {
    const v = (r + 0.5) / ph;
    const rowSurf: [number, number, number] = [
      leftLine[r][0] * 0.5 + rightLine[r][0] * 0.5,
      leftLine[r][1] * 0.5 + rightLine[r][1] * 0.5,
      leftLine[r][2] * 0.5 + rightLine[r][2] * 0.5,
    ];

    for (let c = 0; c < pw; c++) {
      const idx4 = (r * pw + c) * 4;
      const maskState = inkMask[r * pw + c];

      if (maskState === 0) {
        // Untouched clean background pixel (diagonal lines, texture, card gradient) stays 100% transparent!
        dest[idx4] = 0;
        dest[idx4 + 1] = 0;
        dest[idx4 + 2] = 0;
        dest[idx4 + 3] = 0;
        continue;
      }

      let wSumR = 0;
      let wSumG = 0;
      let wSumB = 0;
      let wTotal = 0;

      for (const [dx, dy] of dirs) {
        for (let step = 1; step <= maxRayDist; step++) {
          const nc = c + dx * step;
          const nr = r + dy * step;
          if (nc < 0 || nc >= pw || nr < 0 || nr >= ph) {
            const boundPx = getPx(px + nc, py + nr);
            if (colorDistSq(boundPx, refRgb) <= cleanDistSqThreshold * 1.35) {
              const weight = 1 / Math.pow(step + 0.6, 1.45);
              wSumR += boundPx[0] * weight;
              wSumG += boundPx[1] * weight;
              wSumB += boundPx[2] * weight;
              wTotal += weight;
            }
            break;
          }
          if (inkMask[nr * pw + nc] === 0) {
            const off3 = (nr * pw + nc) * 3;
            const weight = 1 / Math.pow(step + 0.4, 1.5);
            wSumR += srcInside[off3] * weight;
            wSumG += srcInside[off3 + 1] * weight;
            wSumB += srcInside[off3 + 2] * weight;
            wTotal += weight;
            break;
          }
        }
      }

      if (wTotal > 0) {
        dest[idx4] = clampByte(wSumR / wTotal);
        dest[idx4 + 1] = clampByte(wSumG / wTotal);
        dest[idx4 + 2] = clampByte(wSumB / wTotal);
      } else {
        const u = (c + 0.5) / pw;
        const colSurf: [number, number, number] = [
          topLine[c][0] * (1 - v) + bottomLine[c][0] * v,
          topLine[c][1] * (1 - v) + bottomLine[c][1] * v,
          topLine[c][2] * (1 - v) + bottomLine[c][2] * v,
        ];
        dest[idx4] = clampByte(colSurf[0] * 0.6 + rowSurf[0] * 0.4 * (1 - u) + refRgb[0] * 0.4 * u);
        dest[idx4 + 1] = clampByte(colSurf[1] * 0.6 + rowSurf[1] * 0.4 * (1 - u) + refRgb[1] * 0.4 * u);
        dest[idx4 + 2] = clampByte(colSurf[2] * 0.6 + rowSurf[2] * 0.4 * (1 - u) + refRgb[2] * 0.4 * u);
      }

      // Full opacity over core old glyph strokes, smooth feather over 1px outer fringe
      dest[idx4 + 3] = maskState === 2 ? 255 : 225;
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
