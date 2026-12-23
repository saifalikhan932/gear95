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
 * Estimates dominant surface RGB using quantized bucketing so thin borders or occasional
 * adjacent text pixels never bias surface estimation.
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
 * Bridges any occasional dark-ink column gaps along the horizontal scanline using ONLY
 * nearest valid adjacent columns (never pulling from outside the erased X range).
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

function medianChannelRgb(pixels: Array<[number, number, number]>): [number, number, number] {
  if (pixels.length === 0) return [255, 255, 255];
  if (pixels.length === 1) return [...pixels[0]];
  const rs = pixels.map((p) => p[0]).sort((a, b) => a - b);
  const gs = pixels.map((p) => p[1]).sort((a, b) => a - b);
  const bs = pixels.map((p) => p[2]).sort((a, b) => a - b);
  const mid = Math.floor(pixels.length / 2);
  return [rs[mid], gs[mid], bs[mid]];
}

export interface ErasePatchRect {
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  padLeftNorm: number;
  padRightNorm: number;
  padTopNorm: number;
  padBottomNorm: number;
}

export interface EraseRectOptions {
  pageWidthPts: number;
  pageHeightPts: number;
  srcCanvas?: HTMLCanvasElement | null;
  hasUntouchedPrefix?: boolean;
  selfSpanId?: string;
  neighborSpans?: ReadonlyArray<{
    id?: string;
    nx: number;
    ny: number;
    nw: number;
    nh: number;
  }>;
}

/**
 * Expands the erase rectangle by +4px on all sides (left, right, top, bottom) so all
 * anti-aliased fringes of old glyphs are completely covered, while safely respecting:
 * - Any untouched surgical left prefix (stops inside the clean whitespace gutter)
 * - Adjacent rows/spans above or below on dense ID cards (never biting into neighbor text)
 */
export function computeExpandedEraseRect(
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  opts: EraseRectOptions
): ErasePatchRect {
  const pwPts = Math.max(1, opts.pageWidthPts);
  const phPts = Math.max(1, opts.pageHeightPts);
  const canvas = opts.srcCanvas;
  const cw = canvas?.width || pwPts;
  const ch = canvas?.height || phPts;
  const ctx = canvas ? canvas.getContext('2d', { willReadFrequently: true }) : null;

  const basePadPts = 4;
  const minBitmapPx = 4;

  let padLeftNorm = Math.max(basePadPts / pwPts, minBitmapPx / cw);
  let padRightNorm = Math.max(basePadPts / pwPts, minBitmapPx / cw);
  let padTopNorm = Math.max(basePadPts / phPts, minBitmapPx / ch);
  let padBottomNorm = Math.max(basePadPts / phPts, minBitmapPx / ch);

  // 1. Clamp cleanly against known neighbor spans so adjacent rows/fields stay intact
  if (opts.neighborSpans && opts.neighborSpans.length > 0) {
    const hPadMargin = 1.2 / pwPts;
    const vPadMargin = 1.2 / phPts;
    for (const nb of opts.neighborSpans) {
      if (opts.selfSpanId && nb.id === opts.selfSpanId) continue;

      const xOverlap =
        Math.min(nx + nw, nb.nx + nb.nw) - Math.max(nx, nb.nx) > -0.002;
      const yOverlap =
        Math.min(ny + nh, nb.ny + nb.nh) - Math.max(ny, nb.ny) > -0.002;

      if (xOverlap) {
        if (nb.ny + nb.nh <= ny + 0.002) {
          const gapAbove = Math.max(0, ny - (nb.ny + nb.nh));
          padTopNorm = Math.min(
            padTopNorm,
            Math.max(minBitmapPx / ch, gapAbove - vPadMargin)
          );
        }
        if (nb.ny >= ny + nh - 0.002) {
          const gapBelow = Math.max(0, nb.ny - (ny + nh));
          padBottomNorm = Math.min(
            padBottomNorm,
            Math.max(minBitmapPx / ch, gapBelow - vPadMargin)
          );
        }
      }

      if (yOverlap && !opts.hasUntouchedPrefix) {
        if (nb.nx + nb.nw <= nx + 0.002) {
          const gapLeft = Math.max(0, nx - (nb.nx + nb.nw));
          padLeftNorm = Math.min(
            padLeftNorm,
            Math.max(minBitmapPx / cw, gapLeft - hPadMargin)
          );
        }
        if (nb.nx >= nx + nw - 0.002) {
          const gapRight = Math.max(0, nb.nx - (nx + nw));
          padRightNorm = Math.min(
            padRightNorm,
            Math.max(minBitmapPx / cw, gapRight - hPadMargin)
          );
        }
      }
    }
  }

  // 2. Canvas ink-aware guard: keeps surgical prefix crisp on left & avoids touching neighbor lines
  if (ctx && cw > 16 && ch > 16) {
    try {
      const boxPxX = Math.max(0, Math.min(cw - 1, Math.floor(nx * cw)));
      const boxPxY = Math.max(0, Math.min(ch - 1, Math.floor(ny * ch)));
      const boxPxW = Math.max(4, Math.min(cw - boxPxX, Math.ceil(nw * cw)));
      const boxPxH = Math.max(4, Math.min(ch - boxPxY, Math.ceil(nh * ch)));

      // Establish clean local background reference from exterior strip directly above/below
      const probePad = Math.max(
        14,
        Math.min(
          32,
          Math.ceil(
            Math.max(
              padLeftNorm * cw,
              padRightNorm * cw,
              padTopNorm * ch,
              padBottomNorm * ch
            )
          ) + 4
        )
      );
      const pX = Math.max(0, boxPxX - probePad);
      const pY = Math.max(0, boxPxY - probePad);
      const pW = Math.min(cw - pX, boxPxW + probePad * 2);
      const pH = Math.min(ch - pY, boxPxH + probePad * 2);
      const buf = ctx.getImageData(pX, pY, pW, pH).data;
      const getBufPx = (ax: number, ay: number): [number, number, number] => {
        const lx = Math.max(0, Math.min(pW - 1, ax - pX));
        const ly = Math.max(0, Math.min(pH - 1, ay - pY));
        const i = (ly * pW + lx) * 4;
        return [buf[i], buf[i + 1], buf[i + 2]];
      };

      const surfSamples: Array<[number, number, number]> = [];
      for (let c = boxPxX; c < boxPxX + boxPxW; c += Math.max(1, Math.floor(boxPxW / 24))) {
        if (boxPxY - 4 >= pY) surfSamples.push(getBufPx(c, boxPxY - 4));
        if (boxPxY + boxPxH + 3 < pY + pH) surfSamples.push(getBufPx(c, boxPxY + boxPxH + 3));
      }
      const surfRef = findSurfaceReferenceRgb(surfSamples);
      const inkThreshSq = 36 * 36;

      // Protect untouched surgical prefix on the left (expand only inside clean gutter)
      if (opts.hasUntouchedPrefix) {
        const maxLeftPx = Math.min(
          boxPxX,
          Math.max(minBitmapPx, Math.round(padLeftNorm * cw))
        );
        const y0 = boxPxY + Math.max(1, Math.floor(boxPxH * 0.18));
        const y1 = boxPxY + Math.min(boxPxH - 1, Math.ceil(boxPxH * 0.82));
        let cleanLeftSteps = 0;
        let sawCleanGap = false;
        for (let dx = 1; dx <= maxLeftPx; dx++) {
          const ax = boxPxX - dx;
          let colHasInk = false;
          for (let ay = y0; ay < y1; ay++) {
            if (colorDistSq(getBufPx(ax, ay), surfRef) > inkThreshSq) {
              colHasInk = true;
              break;
            }
          }
          if (!colHasInk) {
            sawCleanGap = true;
            cleanLeftSteps = dx;
          } else if (sawCleanGap) {
            // Reached the rightmost ink edge of untouched prefix -> stop cleanly before it
            cleanLeftSteps = Math.max(0, cleanLeftSteps - 1);
            break;
          } else {
            // Immediate adjacent fringe right at split edge -> absorb up to 2px
            cleanLeftSteps = dx;
          }
        }
        padLeftNorm = Math.min(padLeftNorm, cleanLeftSteps / cw);
      }

      // Guard top/bottom expansion against separate adjacent rows separated by a clean gap
      const scanVerticalGuard = (dir: -1 | 1, currentNorm: number): number => {
        const maxSteps = Math.min(
          dir === -1 ? boxPxY : ch - (boxPxY + boxPxH),
          Math.max(minBitmapPx, Math.round(currentNorm * ch))
        );
        if (maxSteps <= minBitmapPx) return Math.min(currentNorm, maxSteps / ch);

        let cleanRowStreak = 0;
        let lastSafeStep = minBitmapPx;
        for (let d = 1; d <= maxSteps; d++) {
          const ay = dir === -1 ? boxPxY - d : boxPxY + boxPxH - 1 + d;
          let rowInkCols = 0;
          for (let c = boxPxX; c < boxPxX + boxPxW; c++) {
            if (colorDistSq(getBufPx(c, ay), surfRef) > inkThreshSq) {
              rowInkCols++;
            }
          }
          const inkFrac = rowInkCols / Math.max(1, boxPxW);
          if (inkFrac < 0.025) {
            cleanRowStreak++;
            lastSafeStep = d;
          } else if (cleanRowStreak >= 2 && inkFrac >= 0.04) {
            // Crossed clean inter-line gap into another text line or border rule
            return Math.min(currentNorm, Math.max(minBitmapPx, lastSafeStep - 1) / ch);
          } else if (cleanRowStreak === 0) {
            lastSafeStep = d;
          }
        }
        return currentNorm;
      };

      padTopNorm = scanVerticalGuard(-1, padTopNorm);
      padBottomNorm = scanVerticalGuard(1, padBottomNorm);
    } catch {
      // keep neighbor-clamped +4px padding on any read error
    }
  }

  const left = Math.max(0, nx - padLeftNorm);
  const top = Math.max(0, ny - padTopNorm);
  const right = Math.min(1, nx + nw + padRightNorm);
  const bottom = Math.min(1, ny + nh + padBottomNorm);

  return {
    nx: left,
    ny: top,
    nw: Math.max(0.002, right - left),
    nh: Math.max(0.002, bottom - top),
    padLeftNorm: nx - left,
    padRightNorm: right - (nx + nw),
    padTopNorm: ny - top,
    padBottomNorm: bottom - (ny + nh),
  };
}

export interface InpaintPatchOptions {
  /** Logical page width in PDF points / CSS px at zoom 1 so 4px-8px bands stay consistent across DPIs */
  pageWidthPts?: number;
}

/**
 * Strict vertical-column background reconstruction for colored & textured PDFs (Voter ID,
 * Aadhaar, gradients, horizontal bands):
 * - Samples clean background pixels STRICTLY directly ABOVE (4px-8px above) and directly
 *   BELOW (4px-8px below) each erased X-coordinate inside [px .. px + pw - 1] — never pulling
 *   pale/bluish colors from far left or right areas.
 * - Filters out any adjacent-row dark ink outliers per local column cluster.
 * - Fills the entire +4px-expanded erase rectangle 100% OPAQUE (alpha = 255) by interpolating
 *   top-to-bottom per X column, eliminating 100% of faint old-text ghosting.
 */
export function renderInpaintedPatchCanvas(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  opts?: InpaintPatchOptions
): { canvas: HTMLCanvasElement; fallbackColor: string } {
  const cw = srcCanvas.width;
  const ch = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });

  const px = Math.max(0, Math.min(cw - 1, Math.floor(nx * cw)));
  const py = Math.max(0, Math.min(ch - 1, Math.floor(ny * ch)));
  const xEnd = Math.min(cw, Math.max(px + 4, Math.ceil((nx + nw) * cw)));
  const yEnd = Math.min(ch, Math.max(py + 4, Math.ceil((ny + nh) * ch)));
  const pw = xEnd - px;
  const ph = yEnd - py;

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

  // Scale 4px-8px vertical sampling band cleanly to canvas DPI (matches preview and 300-DPI export)
  const effectiveDpr = opts?.pageWidthPts ? cw / Math.max(1, opts.pageWidthPts) : 2.5;
  const bandScale = Math.max(1, Math.min(2, effectiveDpr / 2.5));
  const bandMin = Math.max(4, Math.round(4 * bandScale));
  const bandMax = Math.max(8, Math.round(8 * bandScale));

  // Read strictly vertical strip [px .. px + pw - 1] above and below (NEVER outside horizontal bounds!)
  const ry = Math.max(0, py - bandMax);
  const ryEnd = Math.min(ch, py + ph + bandMax);
  const rh = Math.max(1, ryEnd - ry);

  const imgData = srcCtx.getImageData(px, ry, pw, rh).data;
  const getColPx = (col: number, absY: number): [number, number, number] => {
    const c = Math.max(0, Math.min(pw - 1, col));
    const y = Math.max(ry, Math.min(ryEnd - 1, absY)) - ry;
    const idx = (y * pw + c) * 4;
    return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
  };

  // Row bounds strictly 4px-8px ABOVE py and 4px-8px BELOW (py + ph - 1)
  const aboveYStart = Math.max(0, py - bandMax);
  const aboveYEnd = Math.max(0, py - bandMin); // inclusive when aboveYStart <= aboveYEnd
  const hasAboveBand = py - bandMin >= 0 && aboveYEnd >= aboveYStart;

  const bottomEdgeY = py + ph - 1;
  const belowYStart = Math.min(ch - 1, bottomEdgeY + bandMin);
  const belowYEnd = Math.min(ch - 1, bottomEdgeY + bandMax);
  const hasBelowBand = bottomEdgeY + bandMin < ch && belowYEnd >= belowYStart;

  const collectBandSamples = (y0: number, y1: number): Array<[number, number, number]> => {
    const pts: Array<[number, number, number]> = [];
    const colStep = Math.max(1, Math.floor(pw / 64));
    for (let c = 0; c < pw; c += colStep) {
      for (let ay = y0; ay <= y1; ay++) {
        pts.push(getColPx(c, ay));
      }
    }
    return pts;
  };

  const aboveAll = hasAboveBand ? collectBandSamples(aboveYStart, aboveYEnd) : [];
  const belowAll = hasBelowBand ? collectBandSamples(belowYStart, belowYEnd) : [];

  const globalTopRef =
    aboveAll.length > 0
      ? findSurfaceReferenceRgb(aboveAll)
      : findSurfaceReferenceRgb(belowAll);
  const globalBottomRef =
    belowAll.length > 0
      ? findSurfaceReferenceRgb(belowAll)
      : globalTopRef;

  const cleanDistSqThresh = 42 * 42;

  const sampleColumnBand = (
    col: number,
    y0: number,
    y1: number,
    fallbackY0: number,
    fallbackY1: number,
    hasMain: boolean,
    hasFallback: boolean,
    globalRef: [number, number, number]
  ): [number, number, number] | null => {
    // Compute tight local surface ref (+/- 10px around col) to preserve gradual horizontal card tints
    let localRef = globalRef;
    if (pw > 24 && hasMain) {
      const localPts: Array<[number, number, number]> = [];
      const lcStart = Math.max(0, col - 10);
      const lcEnd = Math.min(pw - 1, col + 10);
      for (let lc = lcStart; lc <= lcEnd; lc += 2) {
        for (let ay = y0; ay <= y1; ay++) {
          localPts.push(getColPx(lc, ay));
        }
      }
      if (localPts.length >= 6) {
        localRef = findSurfaceReferenceRgb(localPts);
      }
    }

    const collectCleanInCol = (sy0: number, sy1: number): Array<[number, number, number]> => {
      const matches: Array<[number, number, number]> = [];
      for (let ay = sy0; ay <= sy1; ay++) {
        const p = getColPx(col, ay);
        if (colorDistSq(p, localRef) <= cleanDistSqThresh) {
          matches.push(p);
        }
      }
      return matches;
    };

    if (hasMain) {
      const cleanMain = collectCleanInCol(y0, y1);
      if (cleanMain.length > 0) {
        return medianChannelRgb(cleanMain);
      }
    }

    // Immediate fallback strictly in the same vertical column (just outside the +4px erase border)
    if (hasFallback) {
      const cleanClose = collectCleanInCol(fallbackY0, fallbackY1);
      if (cleanClose.length > 0) {
        return medianChannelRgb(cleanClose);
      }
    }

    return null;
  };

  const aboveFallbackY0 = Math.max(0, py - (bandMin - 1));
  const aboveFallbackY1 = py - 1;
  const hasAboveFallback = py - 1 >= 0 && aboveFallbackY1 >= aboveFallbackY0;

  const belowFallbackY0 = Math.min(ch - 1, bottomEdgeY + 1);
  const belowFallbackY1 = Math.min(ch - 1, bottomEdgeY + (bandMin - 1));
  const hasBelowFallback = bottomEdgeY + 1 < ch && belowFallbackY1 >= belowFallbackY0;

  const topRaw: Array<[number, number, number] | null> = new Array(pw);
  const bottomRaw: Array<[number, number, number] | null> = new Array(pw);

  for (let c = 0; c < pw; c++) {
    topRaw[c] = sampleColumnBand(
      c,
      aboveYStart,
      aboveYEnd,
      aboveFallbackY0,
      aboveFallbackY1,
      hasAboveBand,
      hasAboveFallback,
      globalTopRef
    );
    bottomRaw[c] = sampleColumnBand(
      c,
      belowYStart,
      belowYEnd,
      belowFallbackY0,
      belowFallbackY1,
      hasBelowBand,
      hasBelowFallback,
      globalBottomRef
    );
  }

  let topLine = interpolateScanline(topRaw, globalTopRef);
  let bottomLine = interpolateScanline(bottomRaw, globalBottomRef);

  // If box sits directly against the top/bottom page edge without exterior samples on one side,
  // mirror cleanly from the opposite valid vertical column
  if (!hasAboveBand && !hasAboveFallback && (hasBelowBand || hasBelowFallback)) {
    topLine = bottomLine.map((pxRgb) => [...pxRgb]);
  } else if (!hasBelowBand && !hasBelowFallback && (hasAboveBand || hasAboveFallback)) {
    bottomLine = topLine.map((pxRgb) => [...pxRgb]);
  }

  // Reconstruct 100% OPAQUE background via strict per-column top-to-bottom linear interpolation
  const patchImageData = oCtx.createImageData(pw, ph);
  const dest = patchImageData.data;

  for (let r = 0; r < ph; r++) {
    const v = ph <= 1 ? 0.5 : (r + 0.5) / ph;
    for (let c = 0; c < pw; c++) {
      const tPx = topLine[c];
      const bPx = bottomLine[c];
      const idx4 = (r * pw + c) * 4;
      dest[idx4] = clampByte(tPx[0] * (1 - v) + bPx[0] * v);
      dest[idx4 + 1] = clampByte(tPx[1] * (1 - v) + bPx[1] * v);
      dest[idx4 + 2] = clampByte(tPx[2] * (1 - v) + bPx[2] * v);
      dest[idx4 + 3] = 255;
    }
  }

  oCtx.putImageData(patchImageData, 0, 0);

  const avgRef: [number, number, number] = [
    Math.round((globalTopRef[0] + globalBottomRef[0]) * 0.5),
    Math.round((globalTopRef[1] + globalBottomRef[1]) * 0.5),
    Math.round((globalTopRef[2] + globalBottomRef[2]) * 0.5),
  ];

  const fallbackColor =
    '#' +
    avgRef
      .map((n) => clampByte(n).toString(16).padStart(2, '0'))
      .join('');

  return { canvas: out, fallbackColor };
}

export function generateInpaintedPatchDataUrl(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  opts?: InpaintPatchOptions
): string {
  const { canvas } = renderInpaintedPatchCanvas(srcCanvas, nx, ny, nw, nh, opts);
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
  nh: number,
  opts?: InpaintPatchOptions
): Promise<Uint8Array> {
  const { canvas } = renderInpaintedPatchCanvas(srcCanvas, nx, ny, nw, nh, opts);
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
