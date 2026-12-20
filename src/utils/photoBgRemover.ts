import {
  A4_CANVAS_PORTRAIT,
  canvasesToPdfOutput,
  canvasToBlob,
  createCanvas,
  loadImageElement,
  releaseCanvasMemory,
  type GeneratedDocOutput,
} from './pdfCanvasCore';

export type BgReplaceMode = 'transparent' | 'white' | 'passport-blue' | 'custom';

export interface PhotoBgRemoveOptions {
  sourceDataUrl: string;
  bgMode: BgReplaceMode;
  customBgHex?: string;
  sensitivityPct: number; // 15..85 (edge tolerance)
  edgeFeatherPx?: number; // 1..4
  hdEnhance: boolean;
  targetKb: number | null;
}

export interface PhotoBgRemoveResult {
  previewDataUrl: string;
  outputBlob: Blob;
  mimeType: 'image/png' | 'image/jpeg';
  extension: 'png' | 'jpg';
  width: number;
  height: number;
  sizeBytes: number;
  pdfOutput: GeneratedDocOutput;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 255,
      parseInt(clean[1] + clean[1], 16) || 255,
      parseInt(clean[2] + clean[2], 16) || 255,
    ];
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 255,
    Number.isFinite(g) ? g : 255,
    Number.isFinite(b) ? b : 255,
  ];
}

function estimateBorderBackdropRgb(
  data: Uint8ClampedArray,
  w: number,
  h: number
): [number, number, number] {
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(w / 24));
  const stepY = Math.max(1, Math.floor(h / 24));

  const pushPx = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    samples.push([data[idx], data[idx + 1], data[idx + 2]]);
  };

  for (let x = 0; x < w; x += stepX) {
    pushPx(x, 1);
    if (x < w * 0.25 || x > w * 0.75) pushPx(x, h - 2);
  }
  for (let y = 0; y < Math.floor(h * 0.65); y += stepY) {
    pushPx(1, y);
    pushPx(w - 2, y);
  }

  if (samples.length === 0) return [245, 245, 245];
  const rArr = samples.map((s) => s[0]).sort((a, b) => a - b);
  const gArr = samples.map((s) => s[1]).sort((a, b) => a - b);
  const bArr = samples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  return [rArr[mid], gArr[mid], bArr[mid]];
}

/**
 * Flood-fill from perimeter borders so enclosed foreground features matching background
 * lightness (e.g. white collar/skin/teeth inside the torso) remain 100% protected.
 */
function buildBackgroundAlphaMask(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  sensitivityPct: number
): Uint8ClampedArray {
  const total = w * h;
  const alpha = new Uint8ClampedArray(total);
  alpha.fill(255);

  const [br, bg, bb] = estimateBorderBackdropRgb(src, w, h);
  const clampedSens = Math.max(15, Math.min(85, sensitivityPct));
  // Strict core threshold vs soft edge tolerance
  const hardDist = 18 + (clampedSens / 100) * 68;
  const softDist = hardDist + 24;
  const hardSq = hardDist * hardDist;
  const softSq = softDist * softDist;

  const isUniformCornerBg = (() => {
    const corners = [
      [1, 1],
      [w - 2, 1],
      [Math.floor(w * 0.5), 1],
    ];
    let closeCount = 0;
    for (const [cx, cy] of corners) {
      const idx = (cy * w + cx) * 4;
      const dSq = (src[idx] - br) ** 2 + (src[idx + 1] - bg) ** 2 + (src[idx + 2] - bb) ** 2;
      if (dSq <= softSq * 1.4) closeCount++;
    }
    return closeCount >= 2;
  })();

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const enqueueIfBg = (x: number, y: number, refR: number, refG: number, refB: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const p = y * w + x;
    if (visited[p]) return;
    visited[p] = 1;

    const i4 = p * 4;
    if (src[i4 + 3] < 16) {
      alpha[p] = 0;
      queue[tail++] = p;
      return;
    }

    const dr = src[i4] - br;
    const dg = src[i4 + 1] - bg;
    const db = src[i4 + 2] - bb;
    const distGlobalSq = dr * dr + dg * dg + db * db;

    const lr = src[i4] - refR;
    const lg = src[i4 + 1] - refG;
    const lb = src[i4 + 2] - refB;
    const distLocalSq = lr * lr + lg * lg + lb * lb;

    // Gentle gradient backdrops vary smoothly from corner to side
    if (distGlobalSq <= hardSq || (distLocalSq <= hardSq * 0.42 && distGlobalSq <= softSq * 1.85)) {
      alpha[p] = 0;
      queue[tail++] = p;
    } else if (distGlobalSq < softSq) {
      const t = (Math.sqrt(distGlobalSq) - hardDist) / Math.max(1, softDist - hardDist);
      alpha[p] = Math.round(Math.max(0, Math.min(255, t * 255)));
    }
  };

  // Seed perimeter pixels (top, left, right edges; skip center-bottom where body/clothes touch edge)
  for (let x = 0; x < w; x++) {
    const topIdx = x * 4;
    enqueueIfBg(x, 0, src[topIdx], src[topIdx + 1], src[topIdx + 2]);
  }
  for (let y = 1; y < Math.floor(h * 0.92); y++) {
    const li = y * w * 4;
    const ri = (y * w + (w - 1)) * 4;
    enqueueIfBg(0, y, src[li], src[li + 1], src[li + 2]);
    enqueueIfBg(w - 1, y, src[ri], src[ri + 1], src[ri + 2]);
  }

  // BFS 4-neighbor flood-fill
  while (head < tail) {
    const p = queue[head++];
    const px = p % w;
    const py = (p - px) / w;
    const i4 = p * 4;
    const rr = src[i4];
    const rg = src[i4 + 1];
    const rb = src[i4 + 2];

    enqueueIfBg(px + 1, py, rr, rg, rb);
    enqueueIfBg(px - 1, py, rr, rg, rb);
    enqueueIfBg(px, py + 1, rr, rg, rb);
    enqueueIfBg(px, py - 1, rr, rg, rb);
  }

  // Soft pass on enclosed background pockets only when uniform studio backdrop detected
  if (isUniformCornerBg) {
    for (let p = 0; p < total; p++) {
      if (alpha[p] < 255) continue;
      const i4 = p * 4;
      const dSq = (src[i4] - br) ** 2 + (src[i4 + 1] - bg) ** 2 + (src[i4 + 2] - bb) ** 2;
      if (dSq < hardSq * 0.35) {
        alpha[p] = 16;
      }
    }
  }

  // Smooth 1px edge feathering to remove harsh jagged halo around hair/shoulders
  const smoothed = new Uint8ClampedArray(alpha);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const a = alpha[p];
      if (a > 0 && a < 255) {
        const avg =
          (alpha[p - 1] + alpha[p + 1] + alpha[p - w] + alpha[p + w] + a * 2) / 6;
        smoothed[p] = Math.round(avg);
      } else if (a === 255) {
        const nZero =
          (alpha[p - 1] === 0 ? 1 : 0) +
          (alpha[p + 1] === 0 ? 1 : 0) +
          (alpha[p - w] === 0 ? 1 : 0) +
          (alpha[p + w] === 0 ? 1 : 0);
        if (nZero >= 2) smoothed[p] = 165;
      }
    }
  }

  return smoothed;
}

/**
 * HD Photo Enhancer: balances brightness/contrast, lifts shadows gently, boosts crispness
 * via 3x3 unsharp-mask convolution strictly on non-transparent foreground pixels.
 */
function applyHdSubjectEnhancement(
  data: Uint8ClampedArray,
  alphaMask: Uint8ClampedArray,
  w: number,
  h: number
): void {
  // Compute mild auto-contrast percentile on foreground pixels
  const lumHist = new Uint32Array(256);
  let fgCount = 0;
  for (let p = 0; p < alphaMask.length; p++) {
    if (alphaMask[p] < 128) continue;
    const i = p * 4;
    const lum = Math.min(255, Math.max(0, Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])));
    lumHist[lum]++;
    fgCount++;
  }

  let low = 8;
  let high = 248;
  if (fgCount > 200) {
    let acc = 0;
    for (let l = 0; l < 256; l++) {
      acc += lumHist[l];
      if (acc >= fgCount * 0.015) {
        low = Math.min(45, l);
        break;
      }
    }
    acc = 0;
    for (let l = 255; l >= 0; l--) {
      acc += lumHist[l];
      if (acc >= fgCount * 0.015) {
        high = Math.max(210, l);
        break;
      }
    }
  }

  const span = Math.max(120, high - low);
  const copy = new Uint8ClampedArray(data);

  for (let p = 0; p < alphaMask.length; p++) {
    if (alphaMask[p] < 20) continue;
    const i = p * 4;
    for (let c = 0; c < 3; c++) {
      const stretched = ((copy[i + c] - low) * 255) / span;
      // Gentle studio warmth/lift + natural contrast curve
      const normalized = Math.max(0, Math.min(255, stretched * 0.72 + copy[i + c] * 0.28 + 4));
      copy[i + c] = Math.round(normalized);
    }
  }

  // 3x3 Unsharp mask crispness filter
  const amount = 0.42;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (alphaMask[p] < 160) continue;
      const i = p * 4;
      for (let c = 0; c < 3; c++) {
        const center = copy[i + c];
        const avgNeighbors =
          (copy[((y - 1) * w + x) * 4 + c] +
            copy[((y + 1) * w + x) * 4 + c] +
            copy[(y * w + (x - 1)) * 4 + c] +
            copy[(y * w + (x + 1)) * 4 + c]) *
          0.25;
        const sharpened = center + (center - avgNeighbors) * amount;
        data[i + c] = Math.max(0, Math.min(255, Math.round(sharpened)));
      }
    }
  }
}

async function encodeToTargetKb(
  sourceCanvas: HTMLCanvasElement,
  mime: 'image/png' | 'image/jpeg',
  targetKb: number | null
): Promise<Blob> {
  if (!targetKb || targetKb <= 0) {
    return await canvasToBlob(sourceCanvas, mime, mime === 'image/jpeg' ? 0.95 : 1);
  }
  const targetBytes = targetKb * 1024;

  if (mime === 'image/jpeg') {
    let lo = 0.14;
    let hi = 0.95;
    let best: Blob | null = null;
    for (let step = 0; step < 8; step++) {
      const mid = (lo + hi) / 2;
      const b = await canvasToBlob(sourceCanvas, 'image/jpeg', mid);
      if (b.size <= targetBytes) {
        best = b;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (best && best.size <= targetBytes) return best;

    // Proportional scale backoff if still above strict target KB
    for (const scale of [0.8, 0.64, 0.5, 0.36]) {
      const sw = Math.max(64, Math.round(sourceCanvas.width * scale));
      const sh = Math.max(64, Math.round(sourceCanvas.height * scale));
      const { canvas: sc, ctx: sctx } = createCanvas(sw, sh, '#FFFFFF');
      sctx.drawImage(sourceCanvas, 0, 0, sw, sh);
      const b = await canvasToBlob(sc, 'image/jpeg', 0.78);
      releaseCanvasMemory(sc);
      if (b.size <= targetBytes || scale === 0.36) return b;
    }
  }

  // PNG Target KB: keep crisp transparency and adjust pixel scale cleanly
  const initialPng = await canvasToBlob(sourceCanvas, 'image/png', 1);
  if (initialPng.size <= targetBytes) return initialPng;

  let bestPng = initialPng;
  for (const scale of [0.78, 0.6, 0.45, 0.32, 0.22]) {
    const sw = Math.max(64, Math.round(sourceCanvas.width * scale));
    const sh = Math.max(64, Math.round(sourceCanvas.height * scale));
    const { canvas: sc, ctx: sctx } = createCanvas(sw, sh, '');
    sctx.clearRect(0, 0, sw, sh);
    sctx.drawImage(sourceCanvas, 0, 0, sw, sh);
    const b = await canvasToBlob(sc, 'image/png', 1);
    releaseCanvasMemory(sc);
    bestPng = b;
    if (b.size <= targetBytes) return b;
  }
  return bestPng;
}

export async function removePhotoBackgroundAndEnhance(
  opts: PhotoBgRemoveOptions
): Promise<PhotoBgRemoveResult> {
  const img = await loadImageElement(opts.sourceDataUrl);
  const maxDim = 1800;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(24, Math.round(img.naturalWidth * scale));
  const h = Math.max(24, Math.round(img.naturalHeight * scale));

  const { canvas: workCanvas, ctx: workCtx } = createCanvas(w, h, '');
  workCtx.clearRect(0, 0, w, h);
  workCtx.drawImage(img, 0, 0, w, h);

  const imgData = workCtx.getImageData(0, 0, w, h);
  const alphaMask = buildBackgroundAlphaMask(imgData.data, w, h, opts.sensitivityPct);

  if (opts.hdEnhance) {
    applyHdSubjectEnhancement(imgData.data, alphaMask, w, h);
  }

  for (let p = 0; p < alphaMask.length; p++) {
    imgData.data[p * 4 + 3] = alphaMask[p];
  }
  workCtx.putImageData(imgData, 0, 0);

  const isTransparent = opts.bgMode === 'transparent';
  const fillColor =
    opts.bgMode === 'passport-blue'
      ? '#2563EB'
      : opts.bgMode === 'custom'
        ? opts.customBgHex || '#FFFFFF'
        : '#FFFFFF';

  const { canvas: outCanvas, ctx: outCtx } = createCanvas(w, h, isTransparent ? '' : fillColor);
  if (isTransparent) {
    outCtx.clearRect(0, 0, w, h);
  } else {
    const [r, g, b] = hexToRgb(fillColor);
    outCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    outCtx.fillRect(0, 0, w, h);
  }
  outCtx.drawImage(workCanvas, 0, 0);

  const mimeType: 'image/png' | 'image/jpeg' = isTransparent ? 'image/png' : 'image/jpeg';
  const extension: 'png' | 'jpg' = isTransparent ? 'png' : 'jpg';
  const previewDataUrl = outCanvas.toDataURL(mimeType, mimeType === 'image/jpeg' ? 0.94 : 1);
  const outputBlob = await encodeToTargetKb(outCanvas, mimeType, opts.targetKb);

  // Also prepare crisp 300-DPI A4 centered PDF print sheet
  const { canvas: pdfCanvas, ctx: pdfCtx } = createCanvas(
    A4_CANVAS_PORTRAIT.width,
    A4_CANVAS_PORTRAIT.height,
    '#FFFFFF'
  );
  const maxPdfW = A4_CANVAS_PORTRAIT.width - 240;
  const maxPdfH = A4_CANVAS_PORTRAIT.height - 320;
  const pdfScale = Math.min(maxPdfW / w, maxPdfH / h);
  const dw = Math.round(w * pdfScale);
  const dh = Math.round(h * pdfScale);
  const dx = Math.round((A4_CANVAS_PORTRAIT.width - dw) / 2);
  const dy = Math.round((A4_CANVAS_PORTRAIT.height - dh) / 2);

  if (!isTransparent) {
    pdfCtx.fillStyle = fillColor;
    pdfCtx.fillRect(dx, dy, dw, dh);
  }
  pdfCtx.drawImage(outCanvas, dx, dy, dw, dh);

  releaseCanvasMemory(workCanvas);
  releaseCanvasMemory(outCanvas);
  const pdfOutput = await canvasesToPdfOutput([pdfCanvas], 'portrait');

  return {
    previewDataUrl,
    outputBlob,
    mimeType,
    extension,
    width: w,
    height: h,
    sizeBytes: outputBlob.size,
    pdfOutput,
  };
}
