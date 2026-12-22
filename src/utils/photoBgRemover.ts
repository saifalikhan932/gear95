import { PDFDocument, PageSizes } from 'pdf-lib';
import { canvasToBlob, releaseCanvasMemory } from './pdfCanvasCore';
import { applyTargetKbToPdf } from './pdfTools';
import {
  MAX_SAFE_IMAGE_DIM,
  loadBoundedCanvasFromSource,
  yieldToUiThread,
} from './safeImageRuntime';

export type BgRemovalMode = 'ai-photo' | 'ink-signature';
export type AiSubjectTarget = 'portrait' | 'object';
export type BgReplaceMode = 'transparent' | 'white' | 'passport-blue' | 'custom';
export type SignatureInkColor = 'original' | 'pure-black' | 'royal-blue' | 'crimson-stamp';

export interface PhotoBgRemoveOptions {
  file: File;
  mode?: BgRemovalMode;
  aiTarget?: AiSubjectTarget;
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

const MEDIAPIPE_ESM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/+esm';
const MEDIAPIPE_WASM_DIR = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const PORTRAIT_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const OBJECT_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite';

interface MediaPipeMaskLike {
  width: number;
  height: number;
  getAsFloat32Array?: () => Float32Array;
  getAsUint8Array?: () => Uint8Array;
  close?: () => void;
}

interface MediaPipeSegmenterResultLike {
  confidenceMasks?: MediaPipeMaskLike[];
  categoryMask?: MediaPipeMaskLike;
  close?: () => void;
}

interface MediaPipeImageSegmenterLike {
  segment: (
    image: HTMLCanvasElement,
    callback: (result: MediaPipeSegmenterResultLike) => void
  ) => void;
}

interface MediaPipeVisionModule {
  FilesetResolver: {
    forVisionTasks: (wasmPath: string) => Promise<unknown>;
  };
  ImageSegmenter: {
    createFromOptions: (
      fileset: unknown,
      options: {
        baseOptions: { modelAssetPath: string; delegate?: 'CPU' | 'GPU' };
        runningMode: 'IMAGE';
        outputConfidenceMasks?: boolean;
        outputCategoryMask?: boolean;
      }
    ) => Promise<MediaPipeImageSegmenterLike>;
  };
}

let visionFilesetPromise: Promise<{ mod: MediaPipeVisionModule; fileset: unknown }> | null = null;
const segmenterCache = new Map<AiSubjectTarget, Promise<MediaPipeImageSegmenterLike>>();

async function getMediaPipeSegmenter(
  target: AiSubjectTarget
): Promise<MediaPipeImageSegmenterLike> {
  const cached = segmenterCache.get(target);
  if (cached) return cached;

  const initPromise = (async () => {
    if (!visionFilesetPromise) {
      visionFilesetPromise = (async () => {
        const mod = (await import(/* @vite-ignore */ MEDIAPIPE_ESM_URL)) as MediaPipeVisionModule;
        if (!mod?.FilesetResolver || !mod?.ImageSegmenter) {
          throw new Error('MediaPipe Vision runtime unavailable.');
        }
        const fileset = await mod.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_DIR);
        return { mod, fileset };
      })().catch((err) => {
        visionFilesetPromise = null;
        throw err;
      });
    }

    const { mod, fileset } = await visionFilesetPromise;
    return await mod.ImageSegmenter.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: target === 'object' ? OBJECT_MODEL_URL : PORTRAIT_MODEL_URL,
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      outputConfidenceMasks: target === 'portrait',
      outputCategoryMask: target === 'object',
    });
  })().catch((err) => {
    segmenterCache.delete(target);
    throw err;
  });

  segmenterCache.set(target, initPromise);
  return initPromise;
}

function getBackgroundFillColor(bgMode: BgReplaceMode, customColor: string): string | null {
  if (bgMode === 'transparent') return null;
  if (bgMode === 'white') return '#FFFFFF';
  if (bgMode === 'passport-blue') return '#2563EB';
  return /^#[0-9a-f]{3,8}$/i.test(customColor.trim()) ? customColor.trim() : '#FFFFFF';
}

/* -------------------------------------------------------------------------- */
/*  OFF-THREAD WEB WORKER FOR EDGE FALLBACK, CRISP INK & HD ENHANCE           */
/* -------------------------------------------------------------------------- */
const PIXEL_WORKER_SOURCE = `
function clampByte(n) { return n < 0 ? 0 : n > 255 ? 255 : Math.round(n); }
function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  var t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function floodFillMask(data, w, h, tolerance) {
  var total = w * h;
  var bgDistThreshold = 18 + (tolerance / 100) * 95;
  var visited = new Uint8Array(total);
  var queue = new Int32Array(total);
  var borderColors = [];
  var stepX = Math.max(1, Math.floor(w / 24));
  var stepY = Math.max(1, Math.floor(h / 24));
  for (var x = 0; x < w; x += stepX) {
    var t = x * 4, b = ((h - 1) * w + x) * 4;
    borderColors.push([data[t], data[t + 1], data[t + 2]]);
    borderColors.push([data[b], data[b + 1], data[b + 2]]);
  }
  for (var y = 0; y < h; y += stepY) {
    var l = y * w * 4, r = (y * w + (w - 1)) * 4;
    borderColors.push([data[l], data[l + 1], data[l + 2]]);
    borderColors.push([data[r], data[r + 1], data[r + 2]]);
  }
  var rSum = 0, gSum = 0, bSum = 0;
  for (var k = 0; k < borderColors.length; k++) {
    rSum += borderColors[k][0]; gSum += borderColors[k][1]; bSum += borderColors[k][2];
  }
  var len = Math.max(1, borderColors.length);
  var refR = rSum / len, refG = gSum / len, refB = bSum / len;
  function colorDist(idx, oR, oG, oB) {
    var p = idx * 4;
    var dr = data[p] - oR, dg = data[p + 1] - oG, db = data[p + 2] - oB;
    return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
  }
  var head = 0, tail = 0;
  function seed(idx) {
    if (visited[idx]) return;
    if (colorDist(idx, refR, refG, refB) <= bgDistThreshold * 1.15) {
      visited[idx] = 1; queue[tail++] = idx;
    }
  }
  for (var x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (var y = 0; y < h; y++) { seed(y * w); seed(y * w + (w - 1)); }
  var localThresh = bgDistThreshold * 0.52;
  while (head < tail) {
    var idx = queue[head++];
    var p = idx * 4, cR = data[p], cG = data[p + 1], cB = data[p + 2];
    var px = idx % w, py = (idx - px) / w;
    var neighbors = [px > 0 ? idx - 1 : -1, px < w - 1 ? idx + 1 : -1, py > 0 ? idx - w : -1, py < h - 1 ? idx + w : -1];
    for (var nIdx = 0; nIdx < 4; nIdx++) {
      var n = neighbors[nIdx];
      if (n < 0 || visited[n]) continue;
      if (colorDist(n, refR, refG, refB) <= bgDistThreshold && colorDist(n, cR, cG, cB) <= localThresh) {
        visited[n] = 1; queue[tail++] = n;
      }
    }
  }
  for (var i = 0; i < total; i++) {
    if (visited[i]) data[i * 4 + 3] = 0;
  }
  // 1px erosion + 3x3 Gaussian feather along cutout boundary so fallback edges stay silky smooth
  var tempAlpha = new Uint8Array(total);
  for (var i = 0; i < total; i++) tempAlpha[i] = data[i * 4 + 3];
  for (var y = 1; y < h - 1; y++) {
    var rowOff = y * w;
    for (var x = 1; x < w - 1; x++) {
      var idx = rowOff + x;
      var curA = tempAlpha[idx];
      if (curA === 0) continue;
      var nMin = Math.min(tempAlpha[idx - 1], tempAlpha[idx + 1], tempAlpha[idx - w], tempAlpha[idx + w]);
      if (nMin === 0) {
        data[idx * 4 + 3] = Math.round(
          (tempAlpha[idx - w - 1] + 2 * tempAlpha[idx - w] + tempAlpha[idx - w + 1] +
           2 * tempAlpha[idx - 1] + 2 * curA + 2 * tempAlpha[idx + 1] +
           tempAlpha[idx + w - 1] + 2 * tempAlpha[idx + w] + tempAlpha[idx + w + 1]) / 16
        );
      }
    }
  }
}

function inkSignaturePass(d, w, h, tolerance, inkColor) {
  var tileSize = Math.max(20, Math.round(Math.min(w, h) / 14));
  var cols = Math.max(1, Math.ceil(w / tileSize));
  var rows = Math.max(1, Math.ceil(h / tileSize));
  var tilePaperR = new Float32Array(cols * rows);
  var tilePaperG = new Float32Array(cols * rows);
  var tilePaperB = new Float32Array(cols * rows);
  for (var ty = 0; ty < rows; ty++) {
    var y0 = ty * tileSize, y1 = Math.min(h, y0 + tileSize);
    for (var tx = 0; tx < cols; tx++) {
      var x0 = tx * tileSize, x1 = Math.min(w, x0 + tileSize);
      var samples = [];
      var stride = Math.max(1, Math.floor((x1 - x0) / 8));
      for (var y = y0; y < y1; y += stride) {
        for (var x = x0; x < x1; x += stride) {
          var p = (y * w + x) * 4;
          samples.push([0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2], d[p], d[p + 1], d[p + 2]]);
        }
      }
      samples.sort(function(a, b) { return a[0] - b[0]; });
      var startTop = Math.floor(samples.length * 0.7);
      var sR = 0, sG = 0, sB = 0, cnt = 0;
      for (var k = startTop; k < samples.length; k++) {
        sR += samples[k][1]; sG += samples[k][2]; sB += samples[k][3]; cnt++;
      }
      var idx = ty * cols + tx;
      tilePaperR[idx] = cnt > 0 ? sR / cnt : 245;
      tilePaperG[idx] = cnt > 0 ? sG / cnt : 245;
      tilePaperB[idx] = cnt > 0 ? sB / cnt : 245;
    }
  }
  var sensitivity = 12 + ((100 - Math.max(10, Math.min(100, tolerance))) / 90) * 32;
  var lowCut = Math.max(8, sensitivity * 0.58);
  var highCut = lowCut + 28;
  var minX = w, minY = h, maxX = -1, maxY = -1;
  for (var y = 0; y < h; y++) {
    var ty = Math.min(rows - 1, Math.floor(y / tileSize));
    for (var x = 0; x < w; x++) {
      var tx = Math.min(cols - 1, Math.floor(x / tileSize));
      var tIdx = ty * cols + tx;
      var pR = tilePaperR[tIdx], pG = tilePaperG[tIdx], pB = tilePaperB[tIdx];
      var pLuma = 0.299 * pR + 0.587 * pG + 0.114 * pB;
      var p = (y * w + x) * 4;
      var r = d[p], g = d[p + 1], b = d[p + 2];
      var luma = 0.299 * r + 0.587 * g + 0.114 * b;
      var darknessDrop = Math.max(0, pLuma - luma);
      var chromaShift = Math.sqrt((r - pR) * (r - pR) * 0.32 + (g - pG) * (g - pG) * 0.38 + (b - pB) * (b - pB) * 0.3);
      var outA = clampByte(smoothstep(lowCut, highCut, darknessDrop * 0.78 + chromaShift * 0.45) * 255);
      d[p + 3] = outA;
      if (outA > 18) {
        if (x < minX) minX = x; if (y < minY) minY = y;
        if (x > maxX) maxX = x; if (y > maxY) maxY = y;
      }
      if (outA > 0) {
        if (inkColor === 'pure-black') { d[p] = 11; d[p + 1] = 15; d[p + 2] = 25; }
        else if (inkColor === 'royal-blue') { d[p] = 24; d[p + 1] = 68; d[p + 2] = 206; }
        else if (inkColor === 'crimson-stamp') { d[p] = 185; d[p + 1] = 28; d[p + 2] = 28; }
        else { d[p] = clampByte(r * 0.78); d[p + 1] = clampByte(g * 0.78); d[p + 2] = clampByte(b * 0.82); }
      }
    }
  }
  return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
}

function hdEnhancePass(d, w, h, skipToneCurve) {
  var copy = new Uint8ClampedArray(d);
  var minL = 255, maxL = 0;
  for (var i = 0; i < d.length; i += 16) {
    if (d[i + 3] < 40) continue;
    var l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }
  var lumaScale = !skipToneCurve && maxL - minL > 28 ? 242 / (maxL - minL) : 1;
  var lumaShift = !skipToneCurve && maxL - minL > 28 ? 6 - minL * lumaScale : 0;
  for (var y = 1; y < h - 1; y++) {
    for (var x = 1; x < w - 1; x++) {
      var idx = (y * w + x) * 4;
      if (copy[idx + 3] < 24) continue;
      for (var c = 0; c < 3; c++) {
        var center = copy[idx + c];
        var avg = (copy[((y - 1) * w + x) * 4 + c] + copy[((y + 1) * w + x) * 4 + c] + copy[(y * w + (x - 1)) * 4 + c] + copy[(y * w + (x + 1)) * 4 + c]) * 0.25;
        d[idx + c] = clampByte((center + (center - avg) * 0.42) * lumaScale + lumaShift);
      }
      if (!skipToneCurve) {
        var r = d[idx], g = d[idx + 1], b = d[idx + 2], m = (r + g + b) / 3;
        d[idx] = clampByte(m + (r - m) * 1.1);
        d[idx + 1] = clampByte(m + (g - m) * 1.1);
        d[idx + 2] = clampByte(m + (b - m) * 1.1);
      }
    }
  }
}

self.onmessage = function(ev) {
  var msg = ev.data;
  var d = new Uint8ClampedArray(msg.buffer);
  var bounds = null;
  if (msg.task === 'flood-fill') floodFillMask(d, msg.width, msg.height, msg.tolerance);
  else if (msg.task === 'ink-signature') bounds = inkSignaturePass(d, msg.width, msg.height, msg.tolerance, msg.inkColor);
  else if (msg.task === 'hd-enhance') hdEnhancePass(d, msg.width, msg.height, msg.skipToneCurve);
  self.postMessage({ buffer: d.buffer, bounds: bounds }, [d.buffer]);
};
`;

async function runPixelTaskInWorker(payload: {
  task: 'flood-fill' | 'ink-signature' | 'hd-enhance';
  buffer: ArrayBuffer;
  width: number;
  height: number;
  tolerance?: number;
  inkColor?: SignatureInkColor;
  skipToneCurve?: boolean;
}): Promise<{
  buffer: ArrayBuffer;
  bounds?: { minX: number; minY: number; maxX: number; maxY: number } | null;
}> {
  if (typeof Worker !== 'undefined') {
    const workerBlobUrl = URL.createObjectURL(
      new Blob([PIXEL_WORKER_SOURCE], { type: 'application/javascript' })
    );
    try {
      return await new Promise((resolve, reject) => {
        const w = new Worker(workerBlobUrl);
        w.onmessage = (e) => {
          w.terminate();
          resolve(e.data);
        };
        w.onerror = (err) => {
          w.terminate();
          reject(new Error(err.message || 'Web Worker pixel task failed.'));
        };
        w.postMessage(payload, [payload.buffer]);
      });
    } catch {
      // Fallback below if strict CSP blocks Blob Workers
    } finally {
      URL.revokeObjectURL(workerBlobUrl);
    }
  }

  // Non-blocking fallback executing asynchronously on yielded main thread
  await yieldToUiThread();
  const d = new Uint8ClampedArray(payload.buffer);
  let bounds: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
  const w = payload.width;
  const h = payload.height;

  if (payload.task === 'flood-fill') {
    const tol = payload.tolerance ?? 45;
    const bgDistThreshold = 18 + (tol / 100) * 95;
    const total = w * h;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    const refR = d[0], refG = d[1], refB = d[2];
    const dist = (idx: number) => {
      const p = idx * 4;
      const dr = d[p] - refR, dg = d[p + 1] - refG, db = d[p + 2] - refB;
      return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
    };
    let head = 0, tail = 0;
    const seed = (idx: number) => {
      if (!visited[idx] && dist(idx) <= bgDistThreshold * 1.15) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };
    for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + (w - 1)); }
    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w, y = (idx - x) / w;
      if (x > 0 && !visited[idx - 1] && dist(idx - 1) <= bgDistThreshold) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
      if (x < w - 1 && !visited[idx + 1] && dist(idx + 1) <= bgDistThreshold) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
      if (y > 0 && !visited[idx - w] && dist(idx - w) <= bgDistThreshold) { visited[idx - w] = 1; queue[tail++] = idx - w; }
      if (y < h - 1 && !visited[idx + w] && dist(idx + w) <= bgDistThreshold) { visited[idx + w] = 1; queue[tail++] = idx + w; }
    }
    for (let i = 0; i < total; i++) {
      if (visited[i]) d[i * 4 + 3] = 0;
    }
  } else if (payload.task === 'ink-signature') {
    const lowCut = 10 + ((100 - (payload.tolerance ?? 45)) / 90) * 24;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const luma = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
        const drop = 240 - luma;
        const alpha = drop <= lowCut ? 0 : drop >= lowCut + 28 ? 255 : Math.round(((drop - lowCut) / 28) * 255);
        d[p + 3] = alpha;
        if (alpha > 18) {
          if (x < minX) minX = x; if (y < minY) minY = y;
          if (x > maxX) maxX = x; if (y > maxY) maxY = y;
        }
      }
    }
    bounds = { minX, minY, maxX, maxY };
  }

  return { buffer: d.buffer, bounds };
}

/**
 * Retains primary foreground connected component(s) via iterative 4-neighbor BFS
 * and removes stray disconnected background blobs near shoulders, ears, or borders.
 */
function retainMainSubjectComponents(
  alphaBuf: Uint8Array,
  w: number,
  h: number,
  aiTarget: AiSubjectTarget
): void {
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  interface CompRecord {
    pixels: number[];
    area: number;
  }
  const components: CompRecord[] = [];
  let maxArea = 0;

  for (let i = 0; i < total; i++) {
    if (visited[i] || alphaBuf[i] < 28) continue;
    let head = 0;
    let tail = 0;
    visited[i] = 1;
    queue[tail++] = i;
    const pixels: number[] = [];

    while (head < tail) {
      const idx = queue[head++];
      pixels.push(idx);
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) {
        const l = idx - 1;
        if (!visited[l] && alphaBuf[l] >= 28) {
          visited[l] = 1;
          queue[tail++] = l;
        }
      }
      if (x < w - 1) {
        const r = idx + 1;
        if (!visited[r] && alphaBuf[r] >= 28) {
          visited[r] = 1;
          queue[tail++] = r;
        }
      }
      if (y > 0) {
        const u = idx - w;
        if (!visited[u] && alphaBuf[u] >= 28) {
          visited[u] = 1;
          queue[tail++] = u;
        }
      }
      if (y < h - 1) {
        const d = idx + w;
        if (!visited[d] && alphaBuf[d] >= 28) {
          visited[d] = 1;
          queue[tail++] = d;
        }
      }
    }

    const area = pixels.length;
    if (area > maxArea) maxArea = area;
    components.push({ pixels, area });
  }

  if (components.length <= 1 || maxArea < 120) return;

  // In portrait mode, strip all disconnected stray blobs smaller than 22% of the main person
  // In object mode, allow secondary product elements >= 10% of the largest object
  const minKeepRatio = aiTarget === 'portrait' ? 0.22 : 0.1;
  const minKeepArea = Math.max(240, Math.round(maxArea * minKeepRatio));

  for (const comp of components) {
    if (comp.area < minKeepArea) {
      for (let k = 0; k < comp.pixels.length; k++) {
        alphaBuf[comp.pixels[k]] = 0;
      }
    }
  }
}

/**
 * Applies bilinear MediaPipe alpha mask onto workCanvas RGBA data, followed by:
 * 1) Low-confidence tensor border artifact stripping (eliminates inner rectangular frames),
 * 2) Morphological mask erosion along transition fringes (removes background halos),
 * 3) Largest-connected-component cleanup (removes stray blobs near shoulders/ears),
 * 4) Separable 2D Gaussian edge feathering for natural hair, clothing, and object edges.
 */
function applyMediaPipeAlphaMaskToCanvas(
  canvas: HTMLCanvasElement,
  maskData: Float32Array | Uint8Array,
  maskW: number,
  maskH: number,
  isCategoryMask: boolean,
  tolerance: number,
  aiTarget: AiSubjectTarget
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const total = w * h;
  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;

  // Tolerance tunes foreground cutoff cleanly (default 45 -> ~0.36 cutoff)
  const floorCutoff = 0.16 + (Math.max(10, Math.min(95, tolerance)) / 100) * 0.42;
  const ceilCutoff = Math.min(0.96, floorCutoff + 0.24);
  const invSpan = 1 / Math.max(0.01, ceilCutoff - floorCutoff);

  const rawAlpha = new Uint8Array(total);
  const rimPx = Math.max(2, Math.round(Math.min(w, h) * 0.006));

  // Sample safely inside [0..maskW-1] without reading uninitialized perimeter padding artifacts
  const maxMx = Math.max(0, maskW - 1);
  const maxMy = Math.max(0, maskH - 1);

  for (let y = 0; y < h; y++) {
    const my = (y / Math.max(1, h - 1)) * maxMy;
    const y0 = Math.min(maxMy, Math.max(0, Math.floor(my)));
    const y1 = Math.min(maxMy, y0 + 1);
    const fy = my - y0;
    const nearRimY = y < rimPx || y >= h - rimPx;

    for (let x = 0; x < w; x++) {
      const mx = (x / Math.max(1, w - 1)) * maxMx;
      const x0 = Math.min(maxMx, Math.max(0, Math.floor(mx)));
      const x1 = Math.min(maxMx, x0 + 1);
      const fx = mx - x0;

      const s00 = isCategoryMask ? (maskData[y0 * maskW + x0] > 0 ? 1 : 0) : maskData[y0 * maskW + x0];
      const s10 = isCategoryMask ? (maskData[y0 * maskW + x1] > 0 ? 1 : 0) : maskData[y0 * maskW + x1];
      const s01 = isCategoryMask ? (maskData[y1 * maskW + x0] > 0 ? 1 : 0) : maskData[y1 * maskW + x0];
      const s11 = isCategoryMask ? (maskData[y1 * maskW + x1] > 0 ? 1 : 0) : maskData[y1 * maskW + x1];

      const top = s00 * (1 - fx) + s10 * fx;
      const bot = s01 * (1 - fx) + s11 * fx;
      const conf = top * (1 - fy) + bot * fy;

      // Suppress MediaPipe tensor perimeter halo / faint rectangular border artifact
      const nearRim = nearRimY || x < rimPx || x >= w - rimPx;
      if (nearRim && conf < 0.72) {
        rawAlpha[y * w + x] = 0;
        continue;
      }

      const t = Math.max(0, Math.min(1, (conf - floorCutoff) * invSpan));
      rawAlpha[y * w + x] = Math.round(t * t * (3 - 2 * t) * 255);
    }
  }

  // Pass 2: Morphological erosion (~1.5px transition tightening) + noise island cleanup
  const eroded = new Uint8Array(total);
  for (let y = 0; y < h; y++) {
    const ym1 = Math.max(0, y - 1);
    const yp1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const c = rawAlpha[idx];
      if (c === 0) {
        eroded[idx] = 0;
        continue;
      }
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(w - 1, x + 1);
      const nMin = Math.min(
        rawAlpha[ym1 * w + x],
        rawAlpha[yp1 * w + x],
        rawAlpha[y * w + xm1],
        rawAlpha[y * w + xp1],
        rawAlpha[ym1 * w + xm1],
        rawAlpha[ym1 * w + xp1],
        rawAlpha[yp1 * w + xm1],
        rawAlpha[yp1 * w + xp1]
      );
      if (c < 252 || nMin < 24) {
        // Strip isolated semi-transparent rectangular/halo specks
        eroded[idx] = nMin < 16 && c < 110 ? 0 : Math.min(c, Math.round(nMin * 0.72 + c * 0.28));
      } else {
        eroded[idx] = c;
      }
    }
  }

  // Pass 2b: Connected-component cleanup strips stray blobs near shoulders, ears, or corners
  retainMainSubjectComponents(eroded, w, h, aiTarget);

  // Pass 3: Separable 2D Gaussian Feathering ([1, 4, 6, 4, 1] / 16, r=2) on contour zone
  const blurH = new Uint8Array(total);
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const c = eroded[rowOff + x];
      const xm2 = Math.max(0, x - 2);
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(w - 1, x + 1);
      const xp2 = Math.min(w - 1, x + 2);
      const aM2 = eroded[rowOff + xm2];
      const aM1 = eroded[rowOff + xm1];
      const aP1 = eroded[rowOff + xp1];
      const aP2 = eroded[rowOff + xp2];
      if (c === 255 && aM2 === 255 && aM1 === 255 && aP1 === 255 && aP2 === 255) {
        blurH[rowOff + x] = 255;
      } else if (c === 0 && aM2 === 0 && aM1 === 0 && aP1 === 0 && aP2 === 0) {
        blurH[rowOff + x] = 0;
      } else {
        blurH[rowOff + x] = Math.round((aM2 + 4 * aM1 + 6 * c + 4 * aP1 + aP2) / 16);
      }
    }
  }

  for (let y = 0; y < h; y++) {
    const ym2 = Math.max(0, y - 2) * w;
    const ym1 = Math.max(0, y - 1) * w;
    const y0 = y * w;
    const yp1 = Math.min(h - 1, y + 1) * w;
    const yp2 = Math.min(h - 1, y + 2) * w;
    for (let x = 0; x < w; x++) {
      const c = blurH[y0 + x];
      const aM2 = blurH[ym2 + x];
      const aM1 = blurH[ym1 + x];
      const aP1 = blurH[yp1 + x];
      const aP2 = blurH[yp2 + x];
      let finalAlpha: number;
      if (c === 255 && aM2 === 255 && aM1 === 255 && aP1 === 255 && aP2 === 255) {
        finalAlpha = 255;
      } else if (c === 0 && aM2 === 0 && aM1 === 0 && aP1 === 0 && aP2 === 0) {
        finalAlpha = 0;
      } else {
        const gauss = Math.round((aM2 + 4 * aM1 + 6 * c + 4 * aP1 + aP2) / 16);
        finalAlpha = gauss < 10 ? 0 : gauss > 246 ? 255 : gauss;
      }
      px[(y0 + x) * 4 + 3] = finalAlpha;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

async function segmentWithMediaPipe(
  workCanvas: HTMLCanvasElement,
  aiTarget: AiSubjectTarget,
  tolerance: number
): Promise<boolean> {
  const segmenter = await getMediaPipeSegmenter(aiTarget);

  // Run fast neural inference on a lightweight <= 512px canvas (~0.15s - 0.3s)
  const infScale = Math.min(1, 512 / Math.max(1, workCanvas.width, workCanvas.height));
  const infCanvas = document.createElement('canvas');
  infCanvas.width = Math.max(32, Math.round(workCanvas.width * infScale));
  infCanvas.height = Math.max(32, Math.round(workCanvas.height * infScale));
  const infCtx = infCanvas.getContext('2d');
  if (!infCtx) {
    releaseCanvasMemory(infCanvas);
    throw new Error('Inference canvas unavailable.');
  }
  infCtx.imageSmoothingEnabled = true;
  infCtx.imageSmoothingQuality = 'high';
  infCtx.drawImage(workCanvas, 0, 0, infCanvas.width, infCanvas.height);

  try {
    await yieldToUiThread();
    let applied = false;
    segmenter.segment(infCanvas, (result) => {
      try {
        if (aiTarget === 'portrait' && result.confidenceMasks && result.confidenceMasks.length > 0) {
          // Use foreground person mask (index 0 for selfie_segmenter float16)
          const maskIdx = result.confidenceMasks.length > 1 ? 1 : 0;
          const m = result.confidenceMasks[maskIdx];
          if (m?.getAsFloat32Array) {
            const arr = m.getAsFloat32Array();
            applyMediaPipeAlphaMaskToCanvas(
              workCanvas,
              arr,
              m.width,
              m.height,
              false,
              tolerance,
              aiTarget
            );
            applied = true;
          }
        } else {
          const m = result.categoryMask;
          if (m?.getAsUint8Array) {
            const arr = m.getAsUint8Array();
            applyMediaPipeAlphaMaskToCanvas(
              workCanvas,
              arr,
              m.width,
              m.height,
              true,
              tolerance,
              aiTarget
            );
            applied = true;
          }
        }
      } finally {
        result.confidenceMasks?.forEach((mask) => mask.close?.());
        result.categoryMask?.close?.();
        result.close?.();
      }
    });
    return applied;
  } finally {
    releaseCanvasMemory(infCanvas);
  }
}

async function encodeImageToTargetKb(
  fgCanvas: HTMLCanvasElement,
  bgColor: string | null,
  targetKb: number | null,
  preferFormat: 'auto' | 'png' | 'jpeg'
): Promise<{
  blob: Blob;
  mimeType: 'image/png' | 'image/jpeg';
  extension: 'png' | 'jpg';
  width: number;
  height: number;
}> {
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
      await yieldToUiThread();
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

  const scaleTiers = [1, 0.82, 0.65, 0.48, 0.34, 0.24];
  let smallest: { blob: Blob; width: number; height: number } | null = null;

  for (const scale of scaleTiers) {
    await yieldToUiThread();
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
 * 0.3s MediaPipe Vision ImageSegmenter (~250KB portrait / DeepLab v3 object)
 * paired with a zero-hang Web Worker for edge flood-fill fallback, Crisp Ink Signature extraction,
 * and HD Subject Clarity enhancement.
 */
export async function removePhotoBackgroundAndEnhance(
  options: PhotoBgRemoveOptions
): Promise<PhotoBgRemoveResult> {
  const mode: BgRemovalMode = options.mode || 'ai-photo';
  const aiTarget: AiSubjectTarget = options.aiTarget || 'portrait';
  const inkColor: SignatureInkColor = options.inkColor || 'original';
  const autoCropSignature = options.autoCropSignature !== false;

  options.onProgress?.('Preparing 1600px safe canvas...', 10);
  const { canvas: workCanvas, ctx: wCtx, width: procW, height: procH } =
    await loadBoundedCanvasFromSource(options.file, MAX_SAFE_IMAGE_DIM);

  const originalPreviewUrl = URL.createObjectURL(await canvasToBlob(workCanvas, 'image/jpeg', 0.88));
  let fgCanvas: HTMLCanvasElement = workCanvas;
  let usedAiModel = false;
  let usedFallbackSegmentation = false;
  let fallbackReason: string | undefined;

  try {
    if (mode === 'ink-signature') {
      options.onProgress?.('Extracting crisp ink in Web Worker...', 40);
      const rawImg = wCtx.getImageData(0, 0, procW, procH);
      const workerRes = await runPixelTaskInWorker({
        task: 'ink-signature',
        buffer: rawImg.data.buffer,
        width: procW,
        height: procH,
        tolerance: options.tolerance,
        inkColor,
      });
      const processedImg = new ImageData(new Uint8ClampedArray(workerRes.buffer), procW, procH);
      wCtx.putImageData(processedImg, 0, 0);

      const bounds = workerRes.bounds;
      if (autoCropSignature && bounds && bounds.maxX > bounds.minX && bounds.maxY > bounds.minY) {
        const padX = Math.max(18, Math.round((bounds.maxX - bounds.minX) * 0.08));
        const padY = Math.max(14, Math.round((bounds.maxY - bounds.minY) * 0.12));
        const sx = Math.max(0, bounds.minX - padX);
        const sy = Math.max(0, bounds.minY - padY);
        const sw = Math.min(procW - sx, bounds.maxX - bounds.minX + 1 + padX * 2);
        const sh = Math.min(procH - sy, bounds.maxY - bounds.minY + 1 + padY * 2);

        const cropped = document.createElement('canvas');
        cropped.width = sw;
        cropped.height = sh;
        cropped.getContext('2d')?.drawImage(workCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
        fgCanvas = cropped;
      }

      if (options.hdEnhance) {
        options.onProgress?.('Sharpening ink strokes in Web Worker...', 75);
        const fgCtx = fgCanvas.getContext('2d', { willReadFrequently: true });
        if (fgCtx) {
          const hdData = fgCtx.getImageData(0, 0, fgCanvas.width, fgCanvas.height);
          const hdRes = await runPixelTaskInWorker({
            task: 'hd-enhance',
            buffer: hdData.data.buffer,
            width: fgCanvas.width,
            height: fgCanvas.height,
            skipToneCurve: true,
          });
          fgCtx.putImageData(
            new ImageData(new Uint8ClampedArray(hdRes.buffer), fgCanvas.width, fgCanvas.height),
            0,
            0
          );
        }
      }
    } else {
      options.onProgress?.(
        aiTarget === 'object'
          ? 'Loading MediaPipe Object AI...'
          : 'Running 0.3s MediaPipe Portrait AI...',
        25
      );
      try {
        const ok = await segmentWithMediaPipe(workCanvas, aiTarget, options.tolerance);
        if (!ok) {
          throw new Error('MediaPipe did not return a foreground mask.');
        }
        usedAiModel = true;
        options.onProgress?.('AI cutout complete!', 70);
      } catch (aiErr) {
        usedFallbackSegmentation = true;
        fallbackReason =
          aiErr instanceof Error
            ? aiErr.message
            : 'MediaPipe unavailable offline; used Web Worker edge cutout.';
        options.onProgress?.('Running Web Worker edge fallback...', 60);
        const rawImg = wCtx.getImageData(0, 0, procW, procH);
        const workerRes = await runPixelTaskInWorker({
          task: 'flood-fill',
          buffer: rawImg.data.buffer,
          width: procW,
          height: procH,
          tolerance: options.tolerance,
        });
        wCtx.putImageData(
          new ImageData(new Uint8ClampedArray(workerRes.buffer), procW, procH),
          0,
          0
        );
      }

      if (options.hdEnhance) {
        options.onProgress?.('Enhancing HD photo clarity in Web Worker...', 82);
        const fgCtx = fgCanvas.getContext('2d', { willReadFrequently: true });
        if (fgCtx) {
          const hdData = fgCtx.getImageData(0, 0, fgCanvas.width, fgCanvas.height);
          const hdRes = await runPixelTaskInWorker({
            task: 'hd-enhance',
            buffer: hdData.data.buffer,
            width: fgCanvas.width,
            height: fgCanvas.height,
            skipToneCurve: false,
          });
          fgCtx.putImageData(
            new ImageData(new Uint8ClampedArray(hdRes.buffer), fgCanvas.width, fgCanvas.height),
            0,
            0
          );
        }
      }
    }

    options.onProgress?.('Finalizing output & target KB...', 92);
    await yieldToUiThread();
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
