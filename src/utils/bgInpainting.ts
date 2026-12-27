import { releaseCanvasMemory } from './pdfCanvasCore';

function colorDistSq(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function rgbLuminance(p: [number, number, number]): number {
  return p[0] * 0.299 + p[1] * 0.587 + p[2] * 0.114;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function clampDelta(v: number, maxAbs = 22): number {
  return Math.max(-maxAbs, Math.min(maxAbs, v));
}

const DARK_INK_LUMINANCE_CUTOFF = 165;

function isDarkInkSample(
  p: [number, number, number],
  surfaceLum: number
): boolean {
  const lum = rgbLuminance(p);
  if (surfaceLum >= DARK_INK_LUMINANCE_CUTOFF) {
    return lum < DARK_INK_LUMINANCE_CUTOFF || surfaceLum - lum > 30;
  }
  return surfaceLum - lum > 30;
}

/**
 * Estimates dominant surface RGB using quantized bucketing, strictly rejecting dark ink pixels
 * (luminance < 165) when light/tinted card samples exist so adjacent dark lines never pull down tint.
 */
function findSurfaceReferenceRgb(
  samples: Array<[number, number, number]>
): [number, number, number] {
  if (samples.length === 0) return [255, 255, 255];

  const brightSamples = samples.filter((p) => rgbLuminance(p) >= DARK_INK_LUMINANCE_CUTOFF);
  const pool = brightSamples.length >= 4 ? brightSamples : samples;

  const buckets = new Map<
    string,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();

  for (const [r, g, b] of pool) {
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
  /** Rendered width of replacement text in PDF points; expands box to max(oldWidth, newWidth) + 2px */
  targetNewWidthPts?: number;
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
  neighborImages?: ReadonlyArray<{
    id?: string;
    nx: number;
    ny: number;
    nw: number;
    nh: number;
  }>;
}

/**
 * Expands the clean erase box vertically to full ascender-to-descender ink bounds (+3px above top
 * ascenders and +3px below bottom descenders) and horizontally to Math.max(oldWidth, newTextWidth) + 2px
 * with 0px left overhang (keeping left labels like ":" in "DOB:" / "Address:" and nearby QR codes 100% intact).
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

  const rightPadPts = 2;
  const minRightBitmapPx = 2;
  const vertPadPts = 3;
  const minVertBitmapPx = 3;

  // NEVER expand to the left of the selected text item's exact X-origin
  const padLeftNorm = 0;

  const newNormW =
    opts.targetNewWidthPts && opts.targetNewWidthPts > 0
      ? opts.targetNewWidthPts / pwPts
      : nw;
  const coreNormW = Math.max(nw, newNormW);

  let effectiveTopNorm = ny;
  let effectiveBottomNorm = ny + nh;
  let rightUnclamped = nx + coreNormW + Math.max(rightPadPts / pwPts, minRightBitmapPx / cw);
  let padTopNorm = Math.max(vertPadPts / phPts, minVertBitmapPx / ch);
  let padBottomNorm = Math.max(vertPadPts / phPts, minVertBitmapPx / ch);

  // 1. Canvas ink-aware ascender/descender detector so top glyph caps ("S/O Tofeek Khan") are 100% captured
  let maxSafeTopNorm = Math.max(0, ny - Math.max((vertPadPts + 6) / phPts, 10 / ch));
  let maxSafeBottomNorm = Math.min(1, ny + nh + Math.max((vertPadPts + 6) / phPts, 10 / ch));

  if (opts.neighborSpans && opts.neighborSpans.length > 0) {
    const hPadMargin = 1.2 / pwPts;
    const vPadMargin = 1.0 / phPts;
    for (const nb of opts.neighborSpans) {
      if (opts.selfSpanId && nb.id === opts.selfSpanId) continue;

      const xOverlapOld =
        Math.min(nx + nw, nb.nx + nb.nw) - Math.max(nx, nb.nx) > -0.002;
      const yOverlap =
        Math.min(ny + nh, nb.ny + nb.nh) - Math.max(ny, nb.ny) > -0.002;

      if (xOverlapOld) {
        if (nb.ny + nb.nh <= ny + 0.002) {
          maxSafeTopNorm = Math.max(maxSafeTopNorm, nb.ny + nb.nh + vPadMargin);
        }
        if (nb.ny >= ny + nh - 0.002) {
          maxSafeBottomNorm = Math.min(maxSafeBottomNorm, nb.ny - vPadMargin);
        }
      }

      // Clamp right ONLY against separate non-overlapping right-hand columns (never self-split word chunks)
      if (yOverlap && !opts.hasUntouchedPrefix) {
        if (nb.nx > nx + nw + 1.5 / pwPts && nb.nx < rightUnclamped) {
          rightUnclamped = Math.max(nx + nw, nb.nx - hPadMargin);
        }
      }
    }
  }

  // Never extend the background mask over side-by-side embedded images / QR codes (e.g. Aadhaar back QR)
  if (opts.neighborImages && opts.neighborImages.length > 0) {
    const imgMargin = 1.5 / pwPts;
    for (const img of opts.neighborImages) {
      if (img.nw > 0.85 && img.nh > 0.85) continue; // ignore full-card background templates enclosing text
      const yOverlap =
        Math.min(ny + nh, img.ny + img.nh) - Math.max(ny, img.ny) > -0.002;
      if (yOverlap && img.nx >= nx + nw * 0.85 && img.nx < rightUnclamped) {
        rightUnclamped = Math.max(nx + nw, img.nx - imgMargin);
      }
    }
  }

  let usedCanvasVertGuard = false;
  if (ctx && cw > 16 && ch > 16) {
    try {
      const boxPxX = Math.max(0, Math.min(cw - 1, Math.floor(nx * cw)));
      const boxPxY = Math.max(0, Math.min(ch - 1, Math.floor(ny * ch)));
      const boxPxW = Math.max(4, Math.min(cw - boxPxX, Math.ceil(nw * cw)));
      const boxPxH = Math.max(4, Math.min(ch - boxPxY, Math.ceil(nh * ch)));

      const vertDpr = ch / phPts;
      const scanExtPx = Math.max(8, Math.round(8 * vertDpr));
      const padVertPx = Math.max(minVertBitmapPx, Math.round(vertPadPts * vertDpr));
      const totalReachPx = scanExtPx + padVertPx + 4;

      const pX = Math.max(0, boxPxX);
      const pY = Math.max(0, boxPxY - totalReachPx);
      const pW = Math.min(cw - pX, boxPxW);
      const pH = Math.min(ch - pY, boxPxH + totalReachPx * 2);
      const buf = ctx.getImageData(pX, pY, pW, pH).data;
      const getBufPx = (ax: number, ay: number): [number, number, number] => {
        const lx = Math.max(0, Math.min(pW - 1, ax - pX));
        const ly = Math.max(0, Math.min(pH - 1, ay - pY));
        const i = (ly * pW + lx) * 4;
        return [buf[i], buf[i + 1], buf[i + 2]];
      };

      const surfSamples: Array<[number, number, number]> = [];
      for (let c = boxPxX; c < boxPxX + pW; c += Math.max(1, Math.floor(pW / 24))) {
        if (boxPxY - 6 >= pY) surfSamples.push(getBufPx(c, boxPxY - 6));
        if (boxPxY + boxPxH + 5 < pY + pH) surfSamples.push(getBufPx(c, boxPxY + boxPxH + 5));
      }
      const surfRef = findSurfaceReferenceRgb(surfSamples);
      const surfLum = rgbLuminance(surfRef);

      const measureRowInkFrac = (ay: number): number => {
        let darkCols = 0;
        for (let c = boxPxX; c < boxPxX + pW; c++) {
          const p = getBufPx(c, ay);
          if (isDarkInkSample(p, surfLum) || colorDistSq(p, surfRef) > 38 * 38) {
            darkCols++;
          }
        }
        return darkCols / Math.max(1, pW);
      };

      // Walk upward/downward from [boxPxY .. boxPxY + boxPxH] to capture true full ascenders & descenders
      let visualTopPx = boxPxY;
      let cleanStreakUp = 0;
      for (let d = 1; d <= scanExtPx && boxPxY - d >= pY; d++) {
        const frac = measureRowInkFrac(boxPxY - d);
        if (frac >= 0.014) {
          if (cleanStreakUp >= 2) break; // crossed clean gap into separate upper line
          visualTopPx = boxPxY - d;
          cleanStreakUp = 0;
        } else {
          cleanStreakUp++;
          if (cleanStreakUp >= 2) break;
        }
      }

      let visualBotPx = boxPxY + boxPxH;
      let cleanStreakDown = 0;
      for (let d = 0; d < scanExtPx && boxPxY + boxPxH + d < pY + pH; d++) {
        const frac = measureRowInkFrac(boxPxY + boxPxH + d);
        if (frac >= 0.014) {
          if (cleanStreakDown >= 2) break;
          visualBotPx = boxPxY + boxPxH + d + 1;
          cleanStreakDown = 0;
        } else {
          cleanStreakDown++;
          if (cleanStreakDown >= 2) break;
        }
      }

      effectiveTopNorm = visualTopPx / ch;
      effectiveBottomNorm = visualBotPx / ch;

      // Guard the extra +3px clearance against touching a neighboring line across a blank gap
      const scanCleanClearance = (startY: number, dir: -1 | 1): number => {
        let lastSafe = minVertBitmapPx;
        let streak = 0;
        for (let d = 1; d <= padVertPx; d++) {
          const ay = dir === -1 ? startY - d : startY + d - 1;
          if (ay < pY || ay >= pY + pH) break;
          const frac = measureRowInkFrac(ay);
          if (frac < 0.02) {
            streak++;
            lastSafe = d;
          } else if (streak >= 1 && frac >= 0.04) {
            return Math.max(minVertBitmapPx, lastSafe);
          } else {
            lastSafe = d;
          }
        }
        return padVertPx;
      };

      padTopNorm = scanCleanClearance(visualTopPx, -1) / ch;
      padBottomNorm = scanCleanClearance(visualBotPx, 1) / ch;
      usedCanvasVertGuard = true;
    } catch {
      // keep safe vertical bounds on canvas read error
    }
  }

  const desiredTop = effectiveTopNorm - padTopNorm;
  const top = Math.max(
    0,
    !usedCanvasVertGuard && opts.neighborSpans && opts.neighborSpans.length > 0
      ? Math.max(maxSafeTopNorm, desiredTop)
      : desiredTop
  );
  const desiredBottom = effectiveBottomNorm + padBottomNorm;
  const bottom = Math.min(
    1,
    !usedCanvasVertGuard && opts.neighborSpans && opts.neighborSpans.length > 0
      ? Math.max(effectiveBottomNorm, Math.min(maxSafeBottomNorm, desiredBottom))
      : desiredBottom
  );

  const left = Math.max(0, nx);
  const right = Math.min(1, Math.max(nx + nw, rightUnclamped));

  return {
    nx: left,
    ny: top,
    nw: Math.max(0.002, right - left),
    nh: Math.max(0.002, bottom - top),
    padLeftNorm,
    padRightNorm: right - (nx + nw),
    padTopNorm: Math.max(0, ny - top),
    padBottomNorm: Math.max(0, bottom - (ny + nh)),
  };
}

export interface InpaintPatchOptions {
  /** Logical page width in PDF points / CSS px at zoom 1 so 5px-12px bands stay consistent across DPIs */
  pageWidthPts?: number;
}

/**
 * Wave-Line & Texture Pattern Background Reconstruction:
 * 1. Builds a strict >= 3px dark-ink exclusion mask so NO pixel inside the box OR within 3px of
 *    old/adjacent character ink is ever sampled.
 * 2. Samples background texture strips 5px-12px directly ABOVE & BELOW (top-to-bottom per X column)
 *    plus matching surface 5px-12px LEFT & RIGHT horizontal phase-shifted texture strips.
 * 3. Blends vertical base tint + diagonal/wave slope projection + high-pass phase-shifted wave
 *    detail into a 100% opaque (alpha=255) patch preserving golden-cream tint & fine security waves.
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

  // Scale 5px-12px sampling annulus & 3px ink halo cleanly to canvas DPI (2.5x preview vs 4x export)
  const effectiveDpr = opts?.pageWidthPts ? cw / Math.max(1, opts.pageWidthPts) : 2.5;
  const bandScale = Math.max(1, Math.min(2.2, effectiveDpr / 2.5));
  const bandMin = Math.max(5, Math.round(5 * bandScale));
  const bandMax = Math.max(12, Math.round(12 * bandScale));
  const inkExclRad = Math.max(3, Math.round(3 * bandScale));

  const rx = Math.max(0, px - bandMax);
  const ry = Math.max(0, py - bandMax);
  const rxEnd = Math.min(cw, px + pw + bandMax);
  const ryEnd = Math.min(ch, py + ph + bandMax);
  const rw = Math.max(1, rxEnd - rx);
  const rh = Math.max(1, ryEnd - ry);

  const imgData = srcCtx.getImageData(rx, ry, rw, rh).data;
  const getPx = (absX: number, absY: number): [number, number, number] => {
    const x = Math.max(rx, Math.min(rxEnd - 1, absX)) - rx;
    const y = Math.max(ry, Math.min(ryEnd - 1, absY)) - ry;
    const idx = (y * rw + x) * 4;
    return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
  };

  // Vertical sampling rows strictly 5px-12px above & below [px .. px + pw - 1]
  const aboveYStart = Math.max(0, py - bandMax);
  const aboveYEnd = Math.max(0, py - bandMin);
  const hasAbove = py - bandMin >= 0 && aboveYEnd >= aboveYStart;

  const bottomEdgeY = py + ph - 1;
  const belowYStart = Math.min(ch - 1, bottomEdgeY + bandMin);
  const belowYEnd = Math.min(ch - 1, bottomEdgeY + bandMax);
  const hasBelow = bottomEdgeY + bandMin < ch && belowYEnd >= belowYStart;

  // Establish clean vertical surface cluster reference strictly from vertical 5px-12px strips
  const collectVertSamples = (y0: number, y1: number): Array<[number, number, number]> => {
    const pts: Array<[number, number, number]> = [];
    const cStep = Math.max(1, Math.floor(pw / 64));
    for (let c = 0; c < pw; c += cStep) {
      for (let ay = y0; ay <= y1; ay++) {
        pts.push(getPx(px + c, ay));
      }
    }
    return pts;
  };

  const aboveRawPts = hasAbove ? collectVertSamples(aboveYStart, aboveYEnd) : [];
  const belowRawPts = hasBelow ? collectVertSamples(belowYStart, belowYEnd) : [];
  const aboveBright = aboveRawPts.filter((p) => rgbLuminance(p) >= DARK_INK_LUMINANCE_CUTOFF);
  const belowBright = belowRawPts.filter((p) => rgbLuminance(p) >= DARK_INK_LUMINANCE_CUTOFF);

  let topGlobalRef =
    aboveBright.length >= 4
      ? findSurfaceReferenceRgb(aboveBright)
      : belowBright.length >= 4
        ? findSurfaceReferenceRgb(belowBright)
        : findSurfaceReferenceRgb(aboveRawPts.length > 0 ? aboveRawPts : belowRawPts);
  let bottomGlobalRef =
    belowBright.length >= 4
      ? findSurfaceReferenceRgb(belowBright)
      : aboveBright.length >= 4
        ? findSurfaceReferenceRgb(aboveBright)
        : findSurfaceReferenceRgb(belowRawPts.length > 0 ? belowRawPts : aboveRawPts);

  const topLum = rgbLuminance(topGlobalRef);
  const botLum = rgbLuminance(bottomGlobalRef);
  if (topLum < DARK_INK_LUMINANCE_CUTOFF && botLum >= DARK_INK_LUMINANCE_CUTOFF) {
    topGlobalRef = bottomGlobalRef;
  } else if (botLum < DARK_INK_LUMINANCE_CUTOFF && topLum >= DARK_INK_LUMINANCE_CUTOFF) {
    bottomGlobalRef = topGlobalRef;
  }

  const cardSurfaceRef: [number, number, number] = [
    Math.round((topGlobalRef[0] + bottomGlobalRef[0]) * 0.5),
    Math.round((topGlobalRef[1] + bottomGlobalRef[1]) * 0.5),
    Math.round((topGlobalRef[2] + bottomGlobalRef[2]) * 0.5),
  ];
  const cardSurfaceLum = rgbLuminance(cardSurfaceRef);

  // Build strict 3px-dilated dark-ink exclusion mask across the full outer window
  // Filtering ALL dark ink pixels (luminance < 165 on bright/colored cards) + 3px halo
  const inkExcluded = new Uint8Array(rw * rh);
  const rawDark = new Uint8Array(rw * rh);

  for (let y = 0; y < rh; y++) {
    const absY = ry + y;
    for (let x = 0; x < rw; x++) {
      const absX = rx + x;
      const inOrNearBox =
        absX >= px - inkExclRad &&
        absX < px + pw + inkExclRad &&
        absY >= py - inkExclRad &&
        absY < py + ph + inkExclRad;
      if (inOrNearBox) {
        inkExcluded[y * rw + x] = 1;
        continue;
      }

      const p = getPx(absX, absY);
      const ref = absY < py + ph * 0.5 ? topGlobalRef : bottomGlobalRef;
      const refLum = rgbLuminance(ref);
      // Strictly exclude all dark ink pixels (luminance < 165) from adjacent lines above/below
      if (isDarkInkSample(p, Math.max(refLum, cardSurfaceLum)) || colorDistSq(p, ref) > 46 * 46) {
        rawDark[y * rw + x] = 1;
      }
    }
  }

  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      if (!rawDark[y * rw + x]) continue;
      const yMin = Math.max(0, y - inkExclRad);
      const yMax = Math.min(rh - 1, y + inkExclRad);
      const xMin = Math.max(0, x - inkExclRad);
      const xMax = Math.min(rw - 1, x + inkExclRad);
      for (let yy = yMin; yy <= yMax; yy++) {
        for (let xx = xMin; xx <= xMax; xx++) {
          inkExcluded[yy * rw + xx] = 1;
        }
      }
    }
  }

  const isCleanValid = (absX: number, absY: number): boolean => {
    if (absX < rx || absX >= rxEnd || absY < ry || absY >= ryEnd) return false;
    return inkExcluded[(absY - ry) * rw + (absX - rx)] === 0;
  };

  // Sample per-column clean vertical bases strictly from 5px-12px ABOVE and BELOW
  const cleanToleranceSq = 40 * 40;
  const sampleVertColumn = (
    col: number,
    y0: number,
    y1: number,
    globalRef: [number, number, number]
  ): [number, number, number] | null => {
    const absX = px + col;
    let localRef = globalRef;
    if (pw > 24) {
      const lPts: Array<[number, number, number]> = [];
      for (let lc = Math.max(0, col - 10); lc <= Math.min(pw - 1, col + 10); lc += 2) {
        for (let ay = y0; ay <= y1; ay++) {
          if (isCleanValid(px + lc, ay)) {
            lPts.push(getPx(px + lc, ay));
          }
        }
      }
      if (lPts.length >= 6) {
        localRef = findSurfaceReferenceRgb(lPts);
      }
    }

    const validPts: Array<[number, number, number]> = [];
    const localLum = rgbLuminance(localRef);
    for (let ay = y0; ay <= y1; ay++) {
      if (!isCleanValid(absX, ay)) continue;
      const p = getPx(absX, ay);
      if (isDarkInkSample(p, Math.max(localLum, cardSurfaceLum))) continue;
      if (colorDistSq(p, localRef) <= cleanToleranceSq) {
        validPts.push(p);
      }
    }
    if (validPts.length === 0) return null;
    return medianChannelRgb(validPts);
  };

  const topRaw: Array<[number, number, number] | null> = new Array(pw);
  const bottomRaw: Array<[number, number, number] | null> = new Array(pw);
  let topValidCount = 0;
  let bottomValidCount = 0;

  for (let c = 0; c < pw; c++) {
    topRaw[c] = hasAbove ? sampleVertColumn(c, aboveYStart, aboveYEnd, topGlobalRef) : null;
    if (topRaw[c] !== null) topValidCount++;
    bottomRaw[c] = hasBelow ? sampleVertColumn(c, belowYStart, belowYEnd, bottomGlobalRef) : null;
    if (bottomRaw[c] !== null) bottomValidCount++;
  }

  let topLine = interpolateScanline(topRaw, topGlobalRef);
  let bottomLine = interpolateScanline(bottomRaw, bottomGlobalRef);

  if ((!hasAbove || topValidCount < pw * 0.2) && bottomValidCount >= Math.max(2, pw * 0.35)) {
    topLine = bottomLine.map((p) => [...p]);
  } else if ((!hasBelow || bottomValidCount < pw * 0.2) && topValidCount >= Math.max(2, pw * 0.35)) {
    bottomLine = topLine.map((p) => [...p]);
  }

  // Detect subtle diagonal/wave slope inside 5px-12px vertical strips for continuous wave propagation
  let bestWaveSlope = 0;
  if (hasAbove && aboveYEnd - aboveYStart >= 3 && pw >= 16) {
    const candidateSlopes = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5];
    let bestEnergy = Infinity;
    for (const s of candidateSlopes) {
      let diffSum = 0;
      let count = 0;
      for (let ay = aboveYStart + 2; ay <= aboveYEnd; ay++) {
        for (let c = 4; c < pw - 4; c += 2) {
          const sx = Math.round(px + c - s * 2);
          if (!isCleanValid(px + c, ay) || !isCleanValid(sx, ay - 2)) continue;
          const p1 = getPx(px + c, ay);
          const p2 = getPx(sx, ay - 2);
          diffSum += colorDistSq(p1, p2);
          count++;
        }
      }
      if (count >= 12) {
        const avgErr = diffSum / count;
        // Prefer crisp directional match, slight bias toward gentle non-zero diagonal waves only if clearly better
        const penalty = s === 0 ? 0 : 4;
        if (avgErr + penalty < bestEnergy) {
          bestEnergy = avgErr + penalty;
          bestWaveSlope = s;
        }
      }
    }
  }

  // Inspect 5px-12px LEFT & RIGHT horizontal texture strips (only blend if matching card surface tint)
  const leftXStart = Math.max(0, px - bandMax);
  const leftXEnd = Math.max(0, px - bandMin);
  const hasLeftZone = px - bandMin >= 0 && leftXEnd >= leftXStart;

  const rightEdgeX = px + pw - 1;
  const rightXStart = Math.min(cw - 1, rightEdgeX + bandMin);
  const rightXEnd = Math.min(cw - 1, rightEdgeX + bandMax);
  const hasRightZone = rightEdgeX + bandMin < cw && rightXEnd >= rightXStart;

  const buildMatchingHorizStrip = (
    hxStart: number,
    hxEnd: number
  ): {
    enabled: boolean;
    cols: number;
    grid: Array<Array<[number, number, number] | null>>;
    rowMean: Array<[number, number, number]>;
  } => {
    const hCols = Math.max(0, hxEnd - hxStart + 1);
    const pts: Array<[number, number, number]> = [];
    const grid: Array<Array<[number, number, number] | null>> = new Array(ph);
    const rowMean: Array<[number, number, number]> = new Array(ph);

    for (let r = 0; r < ph; r++) {
      const rowArr: Array<[number, number, number] | null> = new Array(hCols).fill(null);
      const cleanInRow: Array<[number, number, number]> = [];
      for (let hc = 0; hc < hCols; hc++) {
        const ax = hxStart + hc;
        const ay = py + r;
        if (!isCleanValid(ax, ay)) continue;
        const p = getPx(ax, ay);
        if (colorDistSq(p, cardSurfaceRef) <= 30 * 30) {
          rowArr[hc] = p;
          cleanInRow.push(p);
          pts.push(p);
        }
      }
      grid[r] = rowArr;
      rowMean[r] = cleanInRow.length > 0 ? medianChannelRgb(cleanInRow) : [...cardSurfaceRef];
    }

    if (pts.length < Math.max(8, ph)) {
      return { enabled: false, cols: hCols, grid, rowMean };
    }
    const stripRef = findSurfaceReferenceRgb(pts);
    // Reject foreign color zones (e.g. bluish header / white photo margin on left of Voter ID)
    const matchesCardSurface = colorDistSq(stripRef, cardSurfaceRef) <= 28 * 28;
    return { enabled: matchesCardSurface, cols: hCols, grid, rowMean };
  };

  const leftStrip = hasLeftZone
    ? buildMatchingHorizStrip(leftXStart, leftXEnd)
    : { enabled: false, cols: 0, grid: [], rowMean: [] };
  const rightStrip = hasRightZone
    ? buildMatchingHorizStrip(rightXStart, rightXEnd)
    : { enabled: false, cols: 0, grid: [], rowMean: [] };

  const aboveBandRows = Math.max(1, aboveYEnd - aboveYStart + 1);
  const belowBandRows = Math.max(1, belowYEnd - belowYStart + 1);

  // Reconstruct 100% opaque surface combining:
  // (A) vertical top-to-bottom per-column interpolation,
  // (B) diagonal/wave phase texture from 5px-12px above/below strips,
  // (C) matching phase-shifted 5px-12px left/right horizontal texture strips.
  const patchImageData = oCtx.createImageData(pw, ph);
  const dest = patchImageData.data;

  for (let r = 0; r < ph; r++) {
    const v = ph <= 1 ? 0.5 : (r + 0.5) / ph;
    const distToEdgeY = Math.min(r, ph - 1 - r);
    const seamSmoothY = Math.min(1, (distToEdgeY + 0.5) / Math.max(2, ph * 0.12));

    for (let c = 0; c < pw; c++) {
      const u = pw <= 1 ? 0.5 : (c + 0.5) / pw;
      const tPx = topLine[c];
      const bPx = bottomLine[c];

      let outR = tPx[0] * (1 - v) + bPx[0] * v;
      let outG = tPx[1] * (1 - v) + bPx[1] * v;
      let outB = tPx[2] * (1 - v) + bPx[2] * v;

      // Blend fine diagonal / wave texture detail projected from 5px-12px above/below
      let waveR = 0;
      let waveG = 0;
      let waveB = 0;
      let waveWeight = 0;

      if (hasAbove) {
        const srcColTop = Math.max(
          0,
          Math.min(pw - 1, Math.round(c - bestWaveSlope * (r + bandMin)))
        );
        const phaseRowTop = aboveYEnd - (r % aboveBandRows);
        if (isCleanValid(px + srcColTop, phaseRowTop)) {
          const texTop = getPx(px + srcColTop, phaseRowTop);
          const baseTop = topLine[srcColTop];
          const wTop = (1 - v) * seamSmoothY;
          waveR += clampDelta(texTop[0] - baseTop[0]) * wTop;
          waveG += clampDelta(texTop[1] - baseTop[1]) * wTop;
          waveB += clampDelta(texTop[2] - baseTop[2]) * wTop;
          waveWeight += wTop;
        }
      }

      if (hasBelow) {
        const srcColBot = Math.max(
          0,
          Math.min(pw - 1, Math.round(c + bestWaveSlope * (ph - 1 - r + bandMin)))
        );
        const phaseRowBot = belowYStart + ((ph - 1 - r) % belowBandRows);
        if (isCleanValid(px + srcColBot, phaseRowBot)) {
          const texBot = getPx(px + srcColBot, phaseRowBot);
          const baseBot = bottomLine[srcColBot];
          const wBot = v * seamSmoothY;
          waveR += clampDelta(texBot[0] - baseBot[0]) * wBot;
          waveG += clampDelta(texBot[1] - baseBot[1]) * wBot;
          waveB += clampDelta(texBot[2] - baseBot[2]) * wBot;
          waveWeight += wBot;
        }
      }

      // Blend horizontal phase-shifted texture strips (only from matching card surface zones)
      let horizR = 0;
      let horizG = 0;
      let horizB = 0;
      let horizWeight = 0;

      if (leftStrip.enabled && leftStrip.cols > 0) {
        const hCol = c % leftStrip.cols;
        const pLeft = leftStrip.grid[r][hCol];
        if (pLeft) {
          const mLeft = leftStrip.rowMean[r];
          const wL = (1 - u) * 0.55;
          horizR += clampDelta(pLeft[0] - mLeft[0], 18) * wL;
          horizG += clampDelta(pLeft[1] - mLeft[1], 18) * wL;
          horizB += clampDelta(pLeft[2] - mLeft[2], 18) * wL;
          horizWeight += wL;
        }
      }

      if (rightStrip.enabled && rightStrip.cols > 0) {
        const hCol = (pw - 1 - c) % rightStrip.cols;
        const pRight = rightStrip.grid[r][hCol];
        if (pRight) {
          const mRight = rightStrip.rowMean[r];
          const wR = u * 0.55;
          horizR += clampDelta(pRight[0] - mRight[0], 18) * wR;
          horizG += clampDelta(pRight[1] - mRight[1], 18) * wR;
          horizB += clampDelta(pRight[2] - mRight[2], 18) * wR;
          horizWeight += wR;
        }
      }

      if (waveWeight > 0) {
        outR += (waveR / waveWeight) * 0.65;
        outG += (waveG / waveWeight) * 0.65;
        outB += (waveB / waveWeight) * 0.65;
      }
      if (horizWeight > 0) {
        outR += (horizR / horizWeight) * 0.45;
        outG += (horizG / horizWeight) * 0.45;
        outB += (horizB / horizWeight) * 0.45;
      }

      // Strictly reject dark ink or smudged luminance (< 165 on bright/colored cards)
      const idx4 = (r * pw + c) * 4;
      const candLum = outR * 0.299 + outG * 0.587 + outB * 0.114;
      const minSafeLum =
        cardSurfaceLum >= DARK_INK_LUMINANCE_CUTOFF
          ? Math.max(DARK_INK_LUMINANCE_CUTOFF, cardSurfaceLum - 26)
          : cardSurfaceLum - 32;
      if (candLum < minSafeLum) {
        dest[idx4] = clampByte(tPx[0] * (1 - v) + bPx[0] * v);
        dest[idx4 + 1] = clampByte(tPx[1] * (1 - v) + bPx[1] * v);
        dest[idx4 + 2] = clampByte(tPx[2] * (1 - v) + bPx[2] * v);
      } else {
        dest[idx4] = clampByte(outR);
        dest[idx4 + 1] = clampByte(outG);
        dest[idx4 + 2] = clampByte(outB);
      }
      dest[idx4 + 3] = 255;
    }
  }

  oCtx.putImageData(patchImageData, 0, 0);

  const fallbackColor =
    '#' +
    cardSurfaceRef
      .map((n) => clampByte(n).toString(16).padStart(2, '0'))
      .join('');

  return { canvas: out, fallbackColor };
}

export function generateInpaintedPatchResult(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  opts?: InpaintPatchOptions
): { dataUrl: string; fallbackColor: string } {
  const { canvas, fallbackColor } = renderInpaintedPatchCanvas(srcCanvas, nx, ny, nw, nh, opts);
  try {
    return {
      dataUrl: canvas.toDataURL('image/png'),
      fallbackColor,
    };
  } finally {
    releaseCanvasMemory(canvas);
  }
}

export function generateInpaintedPatchDataUrl(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  opts?: InpaintPatchOptions
): string {
  return generateInpaintedPatchResult(srcCanvas, nx, ny, nw, nh, opts).dataUrl;
}

export interface SurfaceClassification {
  isUniformSolid: boolean;
  solidColorHex: string;
}

/**
 * Inspects clean background samples strictly 5px-12px directly above & below the erase box
 * (excluding any dark ink pixels within 3px) to determine whether the PDF region is a uniform
 * white/tinted solid fill (suitable for a crisp pure vector rectangle) or a textured/patterned/
 * gradient surface (such as Voter ID golden-cream guilloche waves).
 */
export function classifyEraseBackgroundSurface(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  opts?: InpaintPatchOptions
): SurfaceClassification {
  const cw = srcCanvas.width;
  const ch = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx || cw < 4 || ch < 4) {
    return { isUniformSolid: true, solidColorHex: '#FFFFFF' };
  }

  const px = Math.max(0, Math.min(cw - 1, Math.floor(nx * cw)));
  const py = Math.max(0, Math.min(ch - 1, Math.floor(ny * ch)));
  const xEnd = Math.min(cw, Math.max(px + 4, Math.ceil((nx + nw) * cw)));
  const yEnd = Math.min(ch, Math.max(py + 4, Math.ceil((ny + nh) * ch)));
  const pw = xEnd - px;
  const ph = yEnd - py;

  const effectiveDpr = opts?.pageWidthPts ? cw / Math.max(1, opts.pageWidthPts) : 2.5;
  const bandScale = Math.max(1, Math.min(2.2, effectiveDpr / 2.5));
  const bandMin = Math.max(5, Math.round(5 * bandScale));
  const bandMax = Math.max(12, Math.round(12 * bandScale));

  const ry = Math.max(0, py - bandMax);
  const ryEnd = Math.min(ch, py + ph + bandMax);
  const rh = Math.max(1, ryEnd - ry);

  try {
    const imgData = srcCtx.getImageData(px, ry, pw, rh).data;
    const getColPx = (col: number, absY: number): [number, number, number] => {
      const c = Math.max(0, Math.min(pw - 1, col));
      const y = Math.max(ry, Math.min(ryEnd - 1, absY)) - ry;
      const idx = (y * pw + c) * 4;
      return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
    };

    const aboveYStart = Math.max(0, py - bandMax);
    const aboveYEnd = Math.max(0, py - bandMin);
    const hasAbove = py - bandMin >= 0 && aboveYEnd >= aboveYStart;

    const bottomEdgeY = py + ph - 1;
    const belowYStart = Math.min(ch - 1, bottomEdgeY + bandMin);
    const belowYEnd = Math.min(ch - 1, bottomEdgeY + bandMax);
    const hasBelow = bottomEdgeY + bandMin < ch && belowYEnd >= belowYStart;

    const collectPts = (y0: number, y1: number): Array<[number, number, number]> => {
      const pts: Array<[number, number, number]> = [];
      const cStep = Math.max(1, Math.floor(pw / 48));
      for (let c = 0; c < pw; c += cStep) {
        for (let ay = y0; ay <= y1; ay++) {
          pts.push(getColPx(c, ay));
        }
      }
      return pts;
    };

    const abovePts = hasAbove ? collectPts(aboveYStart, aboveYEnd) : [];
    const belowPts = hasBelow ? collectPts(belowYStart, belowYEnd) : [];
    const combined = [...abovePts, ...belowPts];
    if (combined.length < 6) {
      return { isUniformSolid: true, solidColorHex: '#FFFFFF' };
    }

    const topRef = abovePts.length > 0 ? findSurfaceReferenceRgb(abovePts) : findSurfaceReferenceRgb(belowPts);
    const botRef = belowPts.length > 0 ? findSurfaceReferenceRgb(belowPts) : topRef;
    const surfRef: [number, number, number] = [
      Math.round((topRef[0] + botRef[0]) * 0.5),
      Math.round((topRef[1] + botRef[1]) * 0.5),
      Math.round((topRef[2] + botRef[2]) * 0.5),
    ];

    const surfLum = rgbLuminance(surfRef);
    // Strictly ignore all dark ink pixels (luminance < 165 on bright cards) from adjacent lines
    const cleanPts = combined.filter(
      (p) => !isDarkInkSample(p, surfLum) && colorDistSq(p, surfRef) <= 44 * 44
    );
    const pool = cleanPts.length >= 6 ? cleanPts : combined;

    const rs = pool.map((p) => p[0]).sort((a, b) => a - b);
    const gs = pool.map((p) => p[1]).sort((a, b) => a - b);
    const bs = pool.map((p) => p[2]).sort((a, b) => a - b);
    const lo = Math.floor(pool.length * 0.1);
    const hi = Math.max(lo, Math.floor(pool.length * 0.9));
    const maxSpread = Math.max(rs[hi] - rs[lo], gs[hi] - gs[lo], bs[hi] - bs[lo]);
    const topBotDistSq = colorDistSq(topRef, botRef);

    const solidColorHex =
      '#' +
      surfRef.map((n) => clampByte(n).toString(16).padStart(2, '0')).join('');

    return {
      isUniformSolid: maxSpread <= 7 && topBotDistSq <= 6 * 6,
      solidColorHex,
    };
  } catch {
    return { isUniformSolid: true, solidColorHex: '#FFFFFF' };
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
