import { PDFDocument, PageSizes } from 'pdf-lib';
import { canvasToBlob, loadImageElement, releaseCanvasMemory } from './pdfCanvasCore';
import { applyTargetKbToPdf } from './pdfTools';

const IMGLY_CDN_ESM_URL = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm';
const IMGLY_PUBLIC_PATH = 'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/';

type ImgLyRemoveBgFn = (
  image: Blob | File | string | ImageData,
  config?: {
    publicPath?: string;
    model?: 'isnet' | 'isnet_fp16' | 'isnet_quint8';
    device?: 'cpu' | 'gpu';
    proxyToWorker?: boolean;
    output?: {
      format?: 'image/png' | 'image/jpeg' | 'image/webp';
      quality?: number;
    };
    progress?: (key: string, current: number, total: number) => void;
  }
) => Promise<Blob>;

let cachedRemoveBgPromise: Promise<ImgLyRemoveBgFn> | null = null;

async function loadDynamicImglyRemoveBackground(): Promise<ImgLyRemoveBgFn> {
  if (!cachedRemoveBgPromise) {
    cachedRemoveBgPromise = import(/* @vite-ignore */ IMGLY_CDN_ESM_URL)
      .then((mod: { removeBackground?: ImgLyRemoveBgFn; default?: ImgLyRemoveBgFn }) => {
        const fn = mod.removeBackground || mod.default;
        if (typeof fn !== 'function') {
          throw new Error('AI background removal module failed to initialize.');
        }
        return fn;
      })
      .catch((err) => {
        cachedRemoveBgPromise = null;
        throw err;
      });
  }
  return cachedRemoveBgPromise;
}

export type BgRemovalMode = 'ai-photo' | 'ink-signature';
export type BgReplaceMode = 'transparent' | 'white' | 'passport-blue' | 'custom';
export type SignatureInkColor = 'original' | 'pure-black' | 'royal-blue' | 'crimson-stamp';

export interface PhotoBgRemoveOptions {
  file: File;
  mode?: BgRemovalMode;
  bgMode: BgReplaceMode;
  customColor: string;
  hdEnhance: boolean;
  tolerance: number;
  inkColor?: SignatureInkColor;
  autoCropSignature?: boolean;
  targetKb: number | null;
  preferFormat?: 'auto' | 'png' | 'jpeg';
  onProgress?: (stage: string, percent: number) => void;
}

export interface PhotoBgRemoveResult {
  outputBlob: Blob;
  previewUrl: string;
  originalPreviewUrl: string;
  pdfBytes: Uint8Array;
  mimeType: 'image/png' | 'image/jpeg';
  extension: 'png' | 'jpg';
  width: number;
  height: number;
  usedAiModel: boolean;
  usedFallbackSegmentation: boolean;
  fallbackReason?: string;
  modeUsed: BgRemovalMode;
}

const MAX_PROCESS_DIM = 1800;

function getBackgroundFillColor(bgMode: BgReplaceMode, customColor: string): string | null {
  if (bgMode === 'transparent') return null;
  if (bgMode === 'white') return '#FFFFFF';
  if (bgMode === 'passport-blue') return '#2563EB';
  return /^#[0-9a-f]{3,8}$/i.test(customColor.trim()) ? customColor.trim() : '#FFFFFF';
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Fallback 100% offline border flood-fill segmentation if AI ONNX model has never been cached
 * yet and the device is completely offline.
 */
function applyFallbackFloodFillMask(data: Uint8ClampedArray, w: number, h: number, tolerance: number): void {
  const total = w * h;
  const bgDistThreshold = 18 + (tolerance / 100) * 95;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  // Sample border ring average & variance
  const borderColors: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(w / 24));
  const stepY = Math.max(1, Math.floor(h / 24));
  for (let x = 0; x < w; x += stepX) {
    const t = x * 4;
    const b = ((h - 1) * w + x) * 4;
    borderColors.push([data[t], data[t + 1], data[t + 2]]);
    borderColors.push([data[b], data[b + 1], data[b + 2]]);
  }
  for (let y = 0; y < h; y += stepY) {
    const l = y * w * 4;
    const r = (y * w + (w - 1)) * 4;
    borderColors.push([data[l], data[l + 1], data[l + 2]]);
    borderColors.push([data[r], data[r + 1], data[r + 2]]);
  }

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  for (const [r, g, b] of borderColors) {
    rSum += r;
    gSum += g;
    bSum += b;
  }
  const refR = rSum / Math.max(1, borderColors.length);
  const refG = gSum / Math.max(1, borderColors.length);
  const refB = bSum / Math.max(1, borderColors.length);

  const colorDist = (idx: number, oR: number, oG: number, oB: number) => {
    const p = idx * 4;
    const dr = data[p] - oR;
    const dg = data[p + 1] - oG;
    const db = data[p + 2] - oB;
    return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
  };

  let head = 0;
  let tail = 0;
  const seed = (idx: number) => {
    if (visited[idx]) return;
    if (colorDist(idx, refR, refG, refB) <= bgDistThreshold * 1.15) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + (w - 1));
  }

  const localThresh = bgDistThreshold * 0.52;
  while (head < tail) {
    const idx = queue[head++];
    const p = idx * 4;
    const cR = data[p];
    const cG = data[p + 1];
    const cB = data[p + 2];
    const x = idx % w;
    const y = (idx - x) / w;

    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < w - 1 ? idx + 1 : -1,
      y > 0 ? idx - w : -1,
      y < h - 1 ? idx + w : -1,
    ];
    for (const n of neighbors) {
      if (n < 0 || visited[n]) continue;
      if (
        colorDist(n, refR, refG, refB) <= bgDistThreshold &&
        colorDist(n, cR, cG, cB) <= localThresh
      ) {
        visited[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (visited[i]) {
      data[i * 4 + 3] = 0;
    }
  }
}

/**
 * Crisp Ink Signature Extractor (100% Offline):
 * Adaptive tile-based paper lighting estimation strips off-white/gray paper shadows and
 * extracts crisp anti-aliased signature ink with optional recolor and tight auto-crop.
 */
function extractCrispInkSignatureData(
  sourceCanvas: HTMLCanvasElement,
  tolerance: number,
  inkColor: SignatureInkColor,
  autoCrop: boolean
): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) throw new Error('Canvas context unavailable for signature extraction.');

  const img = srcCtx.getImageData(0, 0, w, h);
  const d = img.data;

  // Compute local paper baseline on a coarse tile grid (handles shadow gradients across paper)
  const tileSize = Math.max(20, Math.round(Math.min(w, h) / 14));
  const cols = Math.max(1, Math.ceil(w / tileSize));
  const rows = Math.max(1, Math.ceil(h / tileSize));
  const tilePaperR = new Float32Array(cols * rows);
  const tilePaperG = new Float32Array(cols * rows);
  const tilePaperB = new Float32Array(cols * rows);

  for (let ty = 0; ty < rows; ty++) {
    const y0 = ty * tileSize;
    const y1 = Math.min(h, y0 + tileSize);
    for (let tx = 0; tx < cols; tx++) {
      const x0 = tx * tileSize;
      const x1 = Math.min(w, x0 + tileSize);
      // Pick top-25% brightest pixels in tile to represent clean paper tone ignoring ink strokes
      const samples: Array<{ luma: number; r: number; g: number; b: number }> = [];
      const stride = Math.max(1, Math.floor((x1 - x0) / 8));
      for (let y = y0; y < y1; y += stride) {
        for (let x = x0; x < x1; x += stride) {
          const p = (y * w + x) * 4;
          const luma = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
          samples.push({ luma, r: d[p], g: d[p + 1], b: d[p + 2] });
        }
      }
      samples.sort((a, b) => a.luma - b.luma);
      const startTop = Math.floor(samples.length * 0.7);
      let sR = 0;
      let sG = 0;
      let sB = 0;
      let cnt = 0;
      for (let k = startTop; k < samples.length; k++) {
        sR += samples[k].r;
        sG += samples[k].g;
        sB += samples[k].b;
        cnt++;
      }
      const idx = ty * cols + tx;
      tilePaperR[idx] = cnt > 0 ? sR / cnt : 245;
      tilePaperG[idx] = cnt > 0 ? sG / cnt : 245;
      tilePaperB[idx] = cnt > 0 ? sB / cnt : 245;
    }
  }

  // Higher tolerance = stricter paper removal (only bold strokes); lower tolerance = captures faint pen hairlines
  const sensitivity = 12 + ((100 - Math.max(10, Math.min(100, tolerance))) / 90) * 32;
  const lowCut = Math.max(8, sensitivity * 0.58);
  const highCut = lowCut + 28;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const ty = Math.min(rows - 1, Math.floor(y / tileSize));
    for (let x = 0; x < w; x++) {
      const tx = Math.min(cols - 1, Math.floor(x / tileSize));
      const tIdx = ty * cols + tx;
      const pR = tilePaperR[tIdx];
      const pG = tilePaperG[tIdx];
      const pB = tilePaperB[tIdx];
      const pLuma = 0.299 * pR + 0.587 * pG + 0.114 * pB;

      const p = (y * w + x) * 4;
      const r = d[p];
      const g = d[p + 1];
      const b = d[p + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      const darknessDrop = Math.max(0, pLuma - luma);
      const chromaShift = Math.sqrt(
        (r - pR) * (r - pR) * 0.32 + (g - pG) * (g - pG) * 0.38 + (b - pB) * (b - pB) * 0.3
      );
      const inkMetric = darknessDrop * 0.78 + chromaShift * 0.45;
      const alphaNorm = smoothstep(lowCut, highCut, inkMetric);
      const outA = clampByte(alphaNorm * 255);
      d[p + 3] = outA;

      if (outA > 18) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }

      if (outA > 0) {
        if (inkColor === 'pure-black') {
          d[p] = 11;
          d[p + 1] = 15;
          d[p + 2] = 25;
        } else if (inkColor === 'royal-blue') {
          d[p] = 24;
          d[p + 1] = 68;
          d[p + 2] = 206;
        } else if (inkColor === 'crimson-stamp') {
          d[p] = 185;
          d[p + 1] = 28;
          d[p + 2] = 28;
        } else {
          // Deepen original ink slightly so scanned strokes don't look washed out
          d[p] = clampByte(r * 0.78);
          d[p + 1] = clampByte(g * 0.78);
          d[p + 2] = clampByte(b * 0.82);
        }
      }
    }
  }

  const outCanvas = document.createElement('canvas');
  if (autoCrop && maxX > minX && maxY > minY) {
    const padX = Math.max(18, Math.round((maxX - minX) * 0.08));
    const padY = Math.max(14, Math.round((maxY - minY) * 0.12));
    const sx = Math.max(0, minX - padX);
    const sy = Math.max(0, minY - padY);
    const sw = Math.min(w - sx, maxX - minX + 1 + padX * 2);
    const sh = Math.min(h - sy, maxY - minY + 1 + padY * 2);

    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tCtx = tmp.getContext('2d');
    if (tCtx) {
      tCtx.putImageData(img, 0, 0);
      outCanvas.width = sw;
      outCanvas.height = sh;
      outCanvas.getContext('2d')?.drawImage(tmp, sx, sy, sw, sh, 0, 0, sw, sh);
    }
    releaseCanvasMemory(tmp);
    return outCanvas;
  }

  outCanvas.width = w;
  outCanvas.height = h;
  outCanvas.getContext('2d')?.putImageData(img, 0, 0);
  return outCanvas;
}

/**
 * HD Enhancer for foreground subject pixels only (keeps alpha edges uncorrupted):
 * applies percentile contrast balancing, slight natural vibrance, and crisp unsharp detail.
 */
function applyHdSubjectEnhancement(canvas: HTMLCanvasElement, skipToneCurve = false): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const copy = new Uint8ClampedArray(d);

  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < d.length; i += 16) {
    if (d[i + 3] < 40) continue;
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }

  const lumaScale = !skipToneCurve && maxL - minL > 28 ? 242 / (maxL - minL) : 1;
  const lumaShift = !skipToneCurve && maxL - minL > 28 ? 6 - minL * lumaScale : 0;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = (y * w + x) * 4;
      if (copy[idx + 3] < 24) continue;

      for (let c = 0; c < 3; c++) {
        const center = copy[idx + c];
        const neighborsAvg =
          (copy[((y - 1) * w + x) * 4 + c] +
            copy[((y + 1) * w + x) * 4 + c] +
            copy[(y * w + (x - 1)) * 4 + c] +
            copy[(y * w + (x + 1)) * 4 + c]) *
          0.25;
        const sharpened = center + (center - neighborsAvg) * 0.42;
        const leveled = sharpened * lumaScale + lumaShift;
        d[idx + c] = clampByte(leveled);
      }

      if (!skipToneCurve) {
        const r = d[idx];
        const g = d[idx + 1];
        const b = d[idx + 2];
        const avg = (r + g + b) / 3;
        d[idx] = clampByte(avg + (r - avg) * 1.1);
        d[idx + 1] = clampByte(avg + (g - avg) * 1.1);
        d[idx + 2] = clampByte(avg + (b - avg) * 1.1);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
}

async function encodeImageToTargetKb(
  fgCanvas: HTMLCanvasElement,
  bgColor: string | null,
  targetKb: number | null,
  preferFormat: 'auto' | 'png' | 'jpeg'
): Promise<{ blob: Blob; mimeType: 'image/png' | 'image/jpeg'; extension: 'png' | 'jpg'; width: number; height: number }> {
  const wantsTransparent = bgColor === null && preferFormat !== 'jpeg';
  const mimeType: 'image/png' | 'image/jpeg' = wantsTransparent ? 'image/png' : 'image/jpeg';
  const extension: 'png' | 'jpg' = wantsTransparent ? 'png' : 'jpg';

  const compositeAtScale = (scale: number): HTMLCanvasElement => {
    const out = document.createElement('canvas');
    out.width = Math.max(16, Math.round(fgCanvas.width * scale));
    out.height = Math.max(16, Math.round(fgCanvas.height * scale));
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, out.width, out.height);
      } else if (mimeType === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, out.width, out.height);
      }
      ctx.drawImage(fgCanvas, 0, 0, out.width, out.height);
    }
    return out;
  };

  if (!targetKb || !Number.isFinite(targetKb) || targetKb <= 0) {
    const full = compositeAtScale(1);
    try {
      const blob = await canvasToBlob(full, mimeType, mimeType === 'image/jpeg' ? 0.94 : 1);
      return { blob, mimeType, extension, width: full.width, height: full.height };
    } finally {
      releaseCanvasMemory(full);
    }
  }

  const maxBytes = Math.max(8 * 1024, Math.floor(targetKb * 1024));

  if (mimeType === 'image/png') {
    const scaleSteps = [1, 0.85, 0.7, 0.56, 0.45, 0.35, 0.25, 0.18];
    let smallest: { blob: Blob; width: number; height: number } | null = null;
    for (const scale of scaleSteps) {
      const c = compositeAtScale(scale);
      try {
        const b = await canvasToBlob(c, 'image/png', 1);
        if (!smallest || b.size < smallest.blob.size) {
          smallest = { blob: b, width: c.width, height: c.height };
        }
        if (b.size <= maxBytes) {
          return { blob: b, mimeType, extension, width: c.width, height: c.height };
        }
      } finally {
        releaseCanvasMemory(c);
      }
    }
    return {
      blob: smallest!.blob,
      mimeType,
      extension,
      width: smallest!.width,
      height: smallest!.height,
    };
  }

  // Binary search JPEG quality across scale tiers cleanly
  const scaleTiers = [1, 0.82, 0.65, 0.48, 0.34, 0.24];
  let smallest: { blob: Blob; width: number; height: number } | null = null;

  for (const scale of scaleTiers) {
    const c = compositeAtScale(scale);
    let low = 0.08;
    let high = 0.96;
    let bestAtTier: Blob | null = null;
    try {
      for (let i = 0; i < 8; i++) {
        const mid = (low + high) / 2;
        const candidate = await canvasToBlob(c, 'image/jpeg', mid);
        if (!smallest || candidate.size < smallest.blob.size) {
          smallest = { blob: candidate, width: c.width, height: c.height };
        }
        if (candidate.size <= maxBytes) {
          bestAtTier = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }
      if (bestAtTier) {
        return { blob: bestAtTier, mimeType, extension, width: c.width, height: c.height };
      }
    } finally {
      releaseCanvasMemory(c);
    }
  }

  return {
    blob: smallest!.blob,
    mimeType,
    extension,
    width: smallest!.width,
    height: smallest!.height,
  };
}

async function buildPrintablePdfFromImage(
  blob: Blob,
  mimeType: 'image/png' | 'image/jpeg',
  width: number,
  height: number,
  targetKb: number | null
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const [a4W, a4H] = PageSizes.A4;
  const page = doc.addPage([a4W, a4H]);
  const bytes = await blob.arrayBuffer();
  const embedded = mimeType === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);

  const margin = 44;
  const maxW = a4W - margin * 2;
  const maxH = a4H - margin * 2;
  const fit = Math.min(maxW / Math.max(1, width), maxH / Math.max(1, height));
  const drawW = width * fit;
  const drawH = height * fit;

  page.drawImage(embedded, {
    x: (a4W - drawW) / 2,
    y: (a4H - drawH) / 2,
    width: drawW,
    height: drawH,
  });

  const rawPdf = await doc.save({ useObjectStreams: true });
  return await applyTargetKbToPdf(rawPdf, targetKb);
}

/**
 * Main AI Photo Cutout (@imgly/background-removal) + 100% Offline Ink Signature Extractor.
 */
export async function removePhotoBackgroundAndEnhance(
  options: PhotoBgRemoveOptions
): Promise<PhotoBgRemoveResult> {
  const mode: BgRemovalMode = options.mode || 'ai-photo';
  const inkColor: SignatureInkColor = options.inkColor || 'original';
  const autoCropSignature = options.autoCropSignature !== false;

  const originalPreviewUrl = URL.createObjectURL(options.file);
  const srcImg = await loadImageElement(originalPreviewUrl);

  const origW = srcImg.naturalWidth || srcImg.width;
  const origH = srcImg.naturalHeight || srcImg.height;
  const downScale = Math.min(1, MAX_PROCESS_DIM / Math.max(1, origW, origH));
  const procW = Math.max(32, Math.round(origW * downScale));
  const procH = Math.max(32, Math.round(origH * downScale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = procW;
  workCanvas.height = procH;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) {
    releaseCanvasMemory(workCanvas);
    throw new Error('Could not initialize image processing canvas.');
  }
  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(srcImg, 0, 0, procW, procH);

  let fgCanvas: HTMLCanvasElement = workCanvas;
  let usedAiModel = false;
  let usedFallbackSegmentation = false;
  let fallbackReason: string | undefined;

  try {
    if (mode === 'ink-signature') {
      options.onProgress?.('Extracting clean ink strokes...', 45);
      fgCanvas = extractCrispInkSignatureData(
        workCanvas,
        options.tolerance,
        inkColor,
        autoCropSignature
      );
      if (options.hdEnhance) {
        options.onProgress?.('Sharpening signature edges...', 75);
        applyHdSubjectEnhancement(fgCanvas, true);
      }
    } else {
      options.onProgress?.('Loading AI background model...', 12);
      const inputPng = await canvasToBlob(workCanvas, 'image/png', 1);
      try {
        const removeBackground = await loadDynamicImglyRemoveBackground();
        const aiCutoutBlob = await removeBackground(inputPng, {
          publicPath: IMGLY_PUBLIC_PATH,
          model: 'isnet_fp16',
          device: 'cpu',
          proxyToWorker: false,
          output: { format: 'image/png', quality: 1 },
          progress: (key, current, total) => {
            if (!total || total <= 0) return;
            const ratio = Math.max(0, Math.min(1, current / total));
            const label = key.startsWith('fetch:')
              ? 'Downloading offline AI model (cached for future use)...'
              : 'Removing background with AI precision...';
            options.onProgress?.(label, Math.round(12 + ratio * 65));
          },
        });
        usedAiModel = true;
        const cutoutUrl = URL.createObjectURL(aiCutoutBlob);
        try {
          const cutImg = await loadImageElement(cutoutUrl);
          const aiCanvas = document.createElement('canvas');
          aiCanvas.width = cutImg.naturalWidth || procW;
          aiCanvas.height = cutImg.naturalHeight || procH;
          const aiCtx = aiCanvas.getContext('2d', { willReadFrequently: true });
          if (aiCtx) {
            aiCtx.drawImage(cutImg, 0, 0, aiCanvas.width, aiCanvas.height);
            // Apply subtle edge feather/defringe if user raised edge tolerance above neutral 45
            if (options.tolerance > 50) {
              const id = aiCtx.getImageData(0, 0, aiCanvas.width, aiCanvas.height);
              const px = id.data;
              const cutFloor = Math.round(((options.tolerance - 50) / 50) * 60);
              for (let i = 3; i < px.length; i += 4) {
                if (px[i] > 0 && px[i] < cutFloor) {
                  px[i] = 0;
                }
              }
              aiCtx.putImageData(id, 0, 0);
            }
          }
          fgCanvas = aiCanvas;
        } finally {
          URL.revokeObjectURL(cutoutUrl);
        }
      } catch (aiErr) {
        // Fallback smoothly to offline corner flood-fill if uncached offline or WASM failed
        usedFallbackSegmentation = true;
        fallbackReason =
          aiErr instanceof Error
            ? aiErr.message
            : 'AI model unavailable offline; applied local edge cutout.';
        options.onProgress?.('Applying offline fallback cutout...', 65);
        const imgData = wCtx.getImageData(0, 0, procW, procH);
        applyFallbackFloodFillMask(imgData.data, procW, procH, options.tolerance);
        wCtx.putImageData(imgData, 0, 0);
        fgCanvas = workCanvas;
      }

      if (options.hdEnhance) {
        options.onProgress?.('Enhancing HD photo clarity...', 84);
        applyHdSubjectEnhancement(fgCanvas, false);
      }
    }

    options.onProgress?.('Finalizing output & target KB...', 92);
    const fillHex = getBackgroundFillColor(options.bgMode, options.customColor);
    const encoded = await encodeImageToTargetKb(
      fgCanvas,
      fillHex,
      options.targetKb,
      options.preferFormat || 'auto'
    );
    const pdfBytes = await buildPrintablePdfFromImage(
      encoded.blob,
      encoded.mimeType,
      encoded.width,
      encoded.height,
      options.targetKb
    );
    const previewUrl = URL.createObjectURL(encoded.blob);
    options.onProgress?.('Done!', 100);

    return {
      outputBlob: encoded.blob,
      previewUrl,
      originalPreviewUrl,
      pdfBytes,
      mimeType: encoded.mimeType,
      extension: encoded.extension,
      width: encoded.width,
      height: encoded.height,
      usedAiModel,
      usedFallbackSegmentation,
      fallbackReason,
      modeUsed: mode,
    };
  } finally {
    if (fgCanvas !== workCanvas) {
      releaseCanvasMemory(fgCanvas);
    }
    releaseCanvasMemory(workCanvas);
  }
}
