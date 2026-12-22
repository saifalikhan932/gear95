import { PDFDocument, PageSizes } from 'pdf-lib';
import { loadPdfJsDocument, renderPdfPageToCanvas } from './pdfWorker';
import { releaseCanvasMemory } from './pdfCanvasCore';
import { MAX_SAFE_IMAGE_DIM, yieldToUiThread } from './safeImageRuntime';

export interface NormalizedCrop {
  left: number; // 0..0.45
  top: number; // 0..0.45
  right: number; // 0..0.45
  bottom: number; // 0..0.45
}

export interface IdCardSideInput {
  dataUrl: string;
  rotation: number; // 0, 90, 180, 270
  crop: NormalizedCrop;
}

export interface IdCardSheetOptions {
  front: IdCardSideInput;
  back: IdCardSideInput | null;
  copies: 1 | 2 | 3 | 4;
  showCutLines: boolean;
  cleanBackground: boolean;
}

export interface IdCardSheetResult {
  previewDataUrl: string;
  jpgBlob: Blob;
  pdfBytes: Uint8Array;
  copies: number;
}

export type ScanCleanMode = 'clean-color' | 'strong-whiten' | 'crisp-bw';

export interface CleanedPdfResult {
  pdfBytes: Uint8Array;
  pages: Array<{
    pageNumber: number;
    originalDataUrl: string;
    cleanedDataUrl: string;
  }>;
}

export interface ResizedPhotoResult {
  dataUrl: string;
  blob: Blob;
  byteSize: number;
  kb: number;
  width: number;
  height: number;
  inRange: boolean;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for processing.'));
    img.src = src;
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function uint8ArrayToJpegDataUrl(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

/**
 * Inserts valid JFIF COM (0xFF 0xFE) padding marker(s) immediately after SOI (0xFF 0xD8)
 * so portal uploads that reject tiny images below minKB still receive 100% valid JPEGs.
 */
function padJpegWithComSegment(jpegBytes: Uint8Array, targetBytes: number): Uint8Array {
  if (
    jpegBytes.length >= targetBytes ||
    jpegBytes.length < 4 ||
    jpegBytes[0] !== 0xff ||
    jpegBytes[1] !== 0xd8
  ) {
    return jpegBytes;
  }

  let needed = targetBytes - jpegBytes.length;
  const chunks: Uint8Array[] = [jpegBytes.subarray(0, 2)];

  while (needed > 4) {
    // COM marker: FF FE + 2-byte length (includes the 2 length bytes themselves, max 65535)
    const segPayloadLen = Math.min(needed - 4, 65000);
    const totalMarkerLen = segPayloadLen + 2;
    const marker = new Uint8Array(2 + totalMarkerLen);
    marker[0] = 0xff;
    marker[1] = 0xfe;
    marker[2] = (totalMarkerLen >> 8) & 0xff;
    marker[3] = totalMarkerLen & 0xff;
    // Fill with ASCII space (0x20)
    marker.fill(0x20, 4);
    chunks.push(marker);
    needed -= marker.length;
  }

  chunks.push(jpegBytes.subarray(2));

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const combined = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of chunks) {
    combined.set(part, offset);
    offset += part.length;
  }
  return combined;
}

/* -------------------------------------------------------------------------- */
/*  1. ADAPTIVE LOCAL SHADOW & BACKGROUND CLEANER (1-CLICK SCAN WHITENER)     */
/* -------------------------------------------------------------------------- */
export function cleanScanCanvas(canvas: HTMLCanvasElement, mode: ScanCleanMode = 'clean-color'): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  if (w < 4 || h < 4) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Compute illumination background envelope on a fast ~1/8th scale grid
  const dsMax = 240;
  const dsScale = Math.min(1, dsMax / Math.max(w, h));
  const gw = Math.max(16, Math.round(w * dsScale));
  const gh = Math.max(16, Math.round(h * dsScale));

  const envR = new Float32Array(gw * gh);
  const envG = new Float32Array(gw * gh);
  const envB = new Float32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    const sy0 = Math.floor((gy * h) / gh);
    const sy1 = Math.min(h, Math.max(sy0 + 1, Math.floor(((gy + 1) * h) / gh)));
    for (let gx = 0; gx < gw; gx++) {
      const sx0 = Math.floor((gx * w) / gw);
      const sx1 = Math.min(w, Math.max(sx0 + 1, Math.floor(((gx + 1) * w) / gw)));
      let maxLum = -1;
      let bestR = 255;
      let bestG = 255;
      let bestB = 255;
      const stepY = Math.max(1, Math.floor((sy1 - sy0) / 3));
      const stepX = Math.max(1, Math.floor((sx1 - sx0) / 3));

      for (let sy = sy0; sy < sy1; sy += stepY) {
        const rowOff = sy * w * 4;
        for (let sx = sx0; sx < sx1; sx += stepX) {
          const idx = rowOff + sx * 4;
          const lum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
          if (lum > maxLum) {
            maxLum = lum;
            bestR = d[idx];
            bestG = d[idx + 1];
            bestB = d[idx + 2];
          }
        }
      }
      const gIdx = gy * gw + gx;
      envR[gIdx] = bestR;
      envG[gIdx] = bestG;
      envB[gIdx] = bestB;
    }
  }

  // Morphological closing (dilation radius + smooth box blur) removes ink holes from paper envelope
  const radius = mode === 'strong-whiten' ? 6 : 4;
  const maxEnvR = new Float32Array(gw * gh);
  const maxEnvG = new Float32Array(gw * gh);
  const maxEnvB = new Float32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let mr = 0;
      let mg = 0;
      let mb = 0;
      const y0 = Math.max(0, gy - radius);
      const y1 = Math.min(gh - 1, gy + radius);
      const x0 = Math.max(0, gx - radius);
      const x1 = Math.min(gw - 1, gx + radius);
      for (let yy = y0; yy <= y1; yy++) {
        const row = yy * gw;
        for (let xx = x0; xx <= x1; xx++) {
          const idx = row + xx;
          if (envR[idx] > mr) mr = envR[idx];
          if (envG[idx] > mg) mg = envG[idx];
          if (envB[idx] > mb) mb = envB[idx];
        }
      }
      const outIdx = gy * gw + gx;
      maxEnvR[outIdx] = mr;
      maxEnvG[outIdx] = mg;
      maxEnvB[outIdx] = mb;
    }
  }

  // Smooth the envelope so uneven lighting gradients transition naturally without blocking
  const smoothR = new Float32Array(gw * gh);
  const smoothG = new Float32Array(gw * gh);
  const smoothB = new Float32Array(gw * gh);
  const blurR = 3;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      const y0 = Math.max(0, gy - blurR);
      const y1 = Math.min(gh - 1, gy + blurR);
      const x0 = Math.max(0, gx - blurR);
      const x1 = Math.min(gw - 1, gx + blurR);
      for (let yy = y0; yy <= y1; yy++) {
        const row = yy * gw;
        for (let xx = x0; xx <= x1; xx++) {
          const idx = row + xx;
          sr += maxEnvR[idx];
          sg += maxEnvG[idx];
          sb += maxEnvB[idx];
          count++;
        }
      }
      const outIdx = gy * gw + gx;
      smoothR[outIdx] = Math.max(48, sr / count);
      smoothG[outIdx] = Math.max(48, sg / count);
      smoothB[outIdx] = Math.max(48, sb / count);
    }
  }

  const whiteSnap = mode === 'strong-whiten' ? 212 : mode === 'crisp-bw' ? 202 : 224;

  for (let y = 0; y < h; y++) {
    const gyF = (y / h) * (gh - 1);
    const gy0 = Math.floor(gyF);
    const gy1 = Math.min(gh - 1, gy0 + 1);
    const fy = gyF - gy0;

    for (let x = 0; x < w; x++) {
      const gxF = (x / w) * (gw - 1);
      const gx0 = Math.floor(gxF);
      const gx1 = Math.min(gw - 1, gx0 + 1);
      const fx = gxF - gx0;

      const i00 = gy0 * gw + gx0;
      const i10 = gy0 * gw + gx1;
      const i01 = gy1 * gw + gx0;
      const i11 = gy1 * gw + gx1;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const bgR = smoothR[i00] * w00 + smoothR[i10] * w10 + smoothR[i01] * w01 + smoothR[i11] * w11;
      const bgG = smoothG[i00] * w00 + smoothG[i10] * w10 + smoothG[i01] * w01 + smoothG[i11] * w11;
      const bgB = smoothB[i00] * w00 + smoothB[i10] * w10 + smoothB[i01] * w01 + smoothB[i11] * w11;

      const pIdx = (y * w + x) * 4;
      let nr = Math.min(255, (d[pIdx] * 255) / bgR);
      let ng = Math.min(255, (d[pIdx + 1] * 255) / bgG);
      let nb = Math.min(255, (d[pIdx + 2] * 255) / bgB);

      if (mode === 'crisp-bw') {
        const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        let v: number;
        if (lum >= whiteSnap) v = 255;
        else if (lum <= 95) v = 14;
        else v = Math.min(255, Math.max(14, ((lum - 95) / (whiteSnap - 95)) * 241 + 14));
        d[pIdx] = v;
        d[pIdx + 1] = v;
        d[pIdx + 2] = v;
      } else {
        const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        if (lum >= whiteSnap) {
          d[pIdx] = 255;
          d[pIdx + 1] = 255;
          d[pIdx + 2] = 255;
        } else {
          // Gentle black-point contrast boost keeps dark text sharp while preserving colors
          const boost = mode === 'strong-whiten' ? 1.18 : 1.1;
          nr = Math.min(255, Math.max(0, boost * (nr - 128) + 128));
          ng = Math.min(255, Math.max(0, boost * (ng - 128) + 128));
          nb = Math.min(255, Math.max(0, boost * (nb - 128) + 128));
          d[pIdx] = nr;
          d[pIdx + 1] = ng;
          d[pIdx + 2] = nb;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export async function cleanImageDataUrl(
  dataUrl: string,
  mode: ScanCleanMode = 'clean-color'
): Promise<{ originalDataUrl: string; cleanedDataUrl: string; pdfBytes: Uint8Array; jpgBlob: Blob }> {
  const img = await loadHtmlImage(dataUrl);
  const maxDim = MAX_SAFE_IMAGE_DIM;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const cw = Math.max(1, Math.round(img.naturalWidth * scale));
  const ch = Math.max(1, Math.round(img.naturalHeight * scale));

  const origCanvas = document.createElement('canvas');
  origCanvas.width = cw;
  origCanvas.height = ch;
  origCanvas.getContext('2d')?.drawImage(img, 0, 0, cw, ch);
  const originalDataUrl = origCanvas.toDataURL('image/jpeg', 0.9);

  const cleanCanvas = document.createElement('canvas');
  cleanCanvas.width = cw;
  cleanCanvas.height = ch;
  cleanCanvas.getContext('2d', { willReadFrequently: true })?.drawImage(origCanvas, 0, 0);
  releaseCanvasMemory(origCanvas);
  await yieldToUiThread();
  cleanScanCanvas(cleanCanvas, mode);
  await yieldToUiThread();

  const cleanedDataUrl = cleanCanvas.toDataURL('image/jpeg', 0.92);
  const jpgBlob = await new Promise<Blob>((resolve, reject) => {
    cleanCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode cleaned scan image'))),
      'image/jpeg',
      0.92
    );
  });
  releaseCanvasMemory(cleanCanvas);

  const pdfDoc = await PDFDocument.create();
  const [pw, ph] = PageSizes.A4;
  const margin = 16;
  const page = pdfDoc.addPage([pw, ph]);
  const jpgBytes = await jpgBlob.arrayBuffer();
  const embedded = await pdfDoc.embedJpg(jpgBytes);
  const ratio = Math.min((pw - margin * 2) / embedded.width, (ph - margin * 2) / embedded.height);
  const drawW = embedded.width * ratio;
  const drawH = embedded.height * ratio;
  page.drawImage(embedded, {
    x: (pw - drawW) / 2,
    y: (ph - drawH) / 2,
    width: drawW,
    height: drawH,
  });

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  return { originalDataUrl, cleanedDataUrl, pdfBytes, jpgBlob };
}

export async function cleanPdfAllPages(
  bytes: Uint8Array,
  mode: ScanCleanMode = 'clean-color'
): Promise<CleanedPdfResult> {
  const pdf = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();
  const pages: CleanedPdfResult['pages'] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    await yieldToUiThread();
    const page = await pdf.getPage(p);
    const vp1 = page.getViewport({ scale: 1 });
    const canvas = document.createElement('canvas');
    await renderPdfPageToCanvas(page, canvas, 2);

    const originalDataUrl = canvas.toDataURL('image/jpeg', 0.85);
    cleanScanCanvas(canvas, mode);
    const cleanedDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    releaseCanvasMemory(canvas);
    const jpgBytes = dataUrlToUint8Array(cleanedDataUrl);
    const embedded = await outDoc.embedJpg(jpgBytes);

    const outPage = outDoc.addPage([vp1.width, vp1.height]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: vp1.width,
      height: vp1.height,
    });

    pages.push({ pageNumber: p, originalDataUrl, cleanedDataUrl });
  }

  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  return { pdfBytes, pages };
}

/* -------------------------------------------------------------------------- */
/*  2. SMART ID CARD A4 PRINT SHEET MAKER (85.6mm x 54mm @ 300 DPI)           */
/* -------------------------------------------------------------------------- */
async function renderCroppedCardCanvas(
  input: IdCardSideInput,
  cleanBg: boolean
): Promise<HTMLCanvasElement> {
  const img = await loadHtmlImage(input.dataUrl);
  const downScale = Math.min(1, MAX_SAFE_IMAGE_DIM / Math.max(1, img.naturalWidth, img.naturalHeight));
  const drawW = Math.max(1, Math.round(img.naturalWidth * downScale));
  const drawH = Math.max(1, Math.round(img.naturalHeight * downScale));
  const rotCanvas = document.createElement('canvas');
  const swapped = input.rotation % 180 !== 0;
  rotCanvas.width = swapped ? drawH : drawW;
  rotCanvas.height = swapped ? drawW : drawH;

  const rCtx = rotCanvas.getContext('2d');
  if (!rCtx) return rotCanvas;

  rCtx.save();
  rCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
  rCtx.rotate((input.rotation * Math.PI) / 180);
  rCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  rCtx.restore();

  const sx = Math.round(input.crop.left * rotCanvas.width);
  const sy = Math.round(input.crop.top * rotCanvas.height);
  const sw = Math.max(20, Math.round((1 - input.crop.left - input.crop.right) * rotCanvas.width));
  const sh = Math.max(20, Math.round((1 - input.crop.top - input.crop.bottom) * rotCanvas.height));

  // Standard ISO ID-1 PVC card size at 300 DPI: 85.6mm x 54mm = 1011px x 638px
  const outCanvas = document.createElement('canvas');
  outCanvas.width = 1011;
  outCanvas.height = 638;
  const oCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!oCtx) return outCanvas;

  oCtx.fillStyle = '#FFFFFF';
  oCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);
  releaseCanvasMemory(rotCanvas);

  if (cleanBg) {
    cleanScanCanvas(outCanvas, 'clean-color');
  }

  return outCanvas;
}

export async function generateIdCardA4Sheet(
  options: IdCardSheetOptions
): Promise<IdCardSheetResult> {
  // 300 DPI A4 sheet: 210mm x 297mm = 2480px x 3508px
  const a4W = 2480;
  const a4H = 3508;
  const cardW = 1011; // 85.6mm at 300 DPI
  const cardH = 638; // 54.0mm at 300 DPI

  const sheet = document.createElement('canvas');
  sheet.width = a4W;
  sheet.height = a4H;
  const ctx = sheet.getContext('2d');
  if (!ctx) throw new Error('Unable to create A4 print canvas.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, a4W, a4H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const frontCanvas = await renderCroppedCardCanvas(options.front, options.cleanBackground);
  const backCanvas = options.back
    ? await renderCroppedCardCanvas(options.back, options.cleanBackground)
    : null;

  const colGap = 142; // 12mm center gap
  const singleColX = Math.round((a4W - cardW) / 2);
  const leftX = Math.round((a4W - (cardW * 2 + colGap)) / 2);
  const rightX = leftX + cardW + colGap;

  const startY = 185; // ~15.6mm top margin
  const rowStep = cardH + 145; // 54mm card + ~12.3mm cut gap

  for (let row = 0; row < options.copies; row++) {
    const y = startY + row * rowStep;
    const fx = backCanvas ? leftX : singleColX;

    ctx.drawImage(frontCanvas, fx, y, cardW, cardH);
    if (options.showCutLines) {
      ctx.save();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(fx, y, cardW, cardH);
      ctx.restore();
    }

    if (backCanvas) {
      ctx.drawImage(backCanvas, rightX, y, cardW, cardH);
      if (options.showCutLines) {
        ctx.save();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(rightX, y, cardW, cardH);
        ctx.restore();
      }
    }
  }

  const previewDataUrl = sheet.toDataURL('image/jpeg', 0.94);
  const jpgBlob = await new Promise<Blob>((resolve, reject) => {
    sheet.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode A4 sheet JPG'))),
      'image/jpeg',
      0.94
    );
  });
  releaseCanvasMemory(frontCanvas);
  releaseCanvasMemory(backCanvas);
  releaseCanvasMemory(sheet);

  const pdfDoc = await PDFDocument.create();
  const a4Page = pdfDoc.addPage(PageSizes.A4);
  const jpgBuffer = await jpgBlob.arrayBuffer();
  const embedded = await pdfDoc.embedJpg(jpgBuffer);
  a4Page.drawImage(embedded, {
    x: 0,
    y: 0,
    width: PageSizes.A4[0],
    height: PageSizes.A4[1],
  });

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  return {
    previewDataUrl,
    jpgBlob,
    pdfBytes,
    copies: options.copies,
  };
}

/* -------------------------------------------------------------------------- */
/*  3. SARKARI FORM PHOTO & SIGNATURE KB RESIZER (EXACT KB BINARY SEARCH)     */
/* -------------------------------------------------------------------------- */
export async function resizeImageToExactKb(
  dataUrl: string,
  widthPx: number,
  heightPx: number,
  minKb: number,
  maxKb: number,
  options?: {
    rotation?: number;
    fitMode?: 'cover' | 'contain';
    cleanSignature?: boolean;
    sharpen?: boolean;
  }
): Promise<ResizedPhotoResult> {
  const img = await loadHtmlImage(dataUrl);
  const rot = options?.rotation || 0;
  const fitMode = options?.fitMode || 'cover';

  // Step 1: Rotate source cleanly on <= 1600px bounded canvas
  const downScale = Math.min(1, MAX_SAFE_IMAGE_DIM / Math.max(1, img.naturalWidth, img.naturalHeight));
  const boundW = Math.max(1, Math.round(img.naturalWidth * downScale));
  const boundH = Math.max(1, Math.round(img.naturalHeight * downScale));
  const rotCanvas = document.createElement('canvas');
  const swapped = rot % 180 !== 0;
  rotCanvas.width = swapped ? boundH : boundW;
  rotCanvas.height = swapped ? boundW : boundH;
  const rCtx = rotCanvas.getContext('2d');
  if (!rCtx) throw new Error('Unable to create image canvas.');
  rCtx.save();
  rCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
  rCtx.rotate((rot * Math.PI) / 180);
  rCtx.drawImage(img, -boundW / 2, -boundH / 2, boundW, boundH);
  rCtx.restore();
  await yieldToUiThread();

  // Step 2: Fit into exact target dimensions on crisp white canvas
  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.max(16, Math.round(widthPx));
  outCanvas.height = Math.max(16, Math.round(heightPx));
  const oCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!oCtx) throw new Error('Unable to initialize output canvas.');

  oCtx.fillStyle = '#FFFFFF';
  oCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);

  // Progressive 0.5x downsampling prevents pixelation & keeps faces/signatures sharp
  let working: HTMLCanvasElement = rotCanvas;
  while (working.width > outCanvas.width * 2.2 && working.height > outCanvas.height * 2.2) {
    const half = document.createElement('canvas');
    half.width = Math.max(outCanvas.width, Math.round(working.width / 2));
    half.height = Math.max(outCanvas.height, Math.round(working.height / 2));
    const hCtx = half.getContext('2d');
    if (!hCtx) break;
    hCtx.imageSmoothingEnabled = true;
    hCtx.imageSmoothingQuality = 'high';
    hCtx.drawImage(working, 0, 0, half.width, half.height);
    working = half;
  }

  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';

  const scale =
    fitMode === 'cover'
      ? Math.max(outCanvas.width / working.width, outCanvas.height / working.height)
      : Math.min(outCanvas.width / working.width, outCanvas.height / working.height);

  const drawW = working.width * scale;
  const drawH = working.height * scale;
  const dx = (outCanvas.width - drawW) / 2;
  const dy = (outCanvas.height - drawH) / 2;
  oCtx.drawImage(working, dx, dy, drawW, drawH);

  if (options?.cleanSignature) {
    const imgData = oCtx.getImageData(0, 0, outCanvas.width, outCanvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum > 182) {
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
      } else {
        d[i] = Math.max(0, Math.round(d[i] * 0.72));
        d[i + 1] = Math.max(0, Math.round(d[i + 1] * 0.72));
        d[i + 2] = Math.max(0, Math.round(d[i + 2] * 0.72));
      }
    }
    oCtx.putImageData(imgData, 0, 0);
  }

  if (options?.sharpen !== false && outCanvas.width <= 800 && outCanvas.height <= 800) {
    // Subtle unsharp clarity pass
    const srcData = oCtx.getImageData(0, 0, outCanvas.width, outCanvas.height);
    const s = srcData.data;
    const copy = new Uint8ClampedArray(s);
    const w = outCanvas.width;
    const h = outCanvas.height;
    const amt = 0.22;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const center = copy[idx + c];
          const avg =
            (copy[idx - 4 + c] +
              copy[idx + 4 + c] +
              copy[idx - w * 4 + c] +
              copy[idx + w * 4 + c]) *
            0.25;
          s[idx + c] = Math.min(255, Math.max(0, Math.round(center + (center - avg) * amt)));
        }
      }
    }
    oCtx.putImageData(srcData, 0, 0);
  }

  const minBytes = Math.max(1024, Math.round(Math.min(minKb, maxKb) * 1024));
  const maxBytes = Math.max(minBytes + 512, Math.round(Math.max(minKb, maxKb) * 1024));

  // Binary search JPEG quality for highest sharpness within <= maxBytes
  let low = 0.05;
  let high = 0.99;
  let bestUnderBytes: Uint8Array | null = null;
  let smallestBytes: Uint8Array | null = null;

  for (let iter = 0; iter < 14; iter++) {
    const mid = (low + high) / 2;
    const encodedUrl = outCanvas.toDataURL('image/jpeg', mid);
    const candidate = dataUrlToUint8Array(encodedUrl);

    if (!smallestBytes || candidate.length < smallestBytes.length) {
      smallestBytes = candidate;
    }

    if (candidate.length <= maxBytes) {
      bestUnderBytes = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }

  let finalBytes = bestUnderBytes || smallestBytes || dataUrlToUint8Array(outCanvas.toDataURL('image/jpeg', 0.92));

  // If image is super clean/small (e.g. 140x60 signature) and max-quality is still under minBytes,
  // try max quality=1.0 then pad spec-compliant JFIF COM marker into [minBytes, maxBytes]
  if (finalBytes.length < minBytes) {
    const maxQualBytes = dataUrlToUint8Array(outCanvas.toDataURL('image/jpeg', 1.0));
    if (maxQualBytes.length <= maxBytes) {
      finalBytes = maxQualBytes;
    }
    if (finalBytes.length < minBytes) {
      const targetMid = Math.round((minBytes + Math.min(maxBytes, minBytes + 3072)) / 2);
      finalBytes = padJpegWithComSegment(finalBytes, targetMid);
    }
  }

  const finalDataUrl = uint8ArrayToJpegDataUrl(finalBytes);
  const copyBuffer = new Uint8Array(finalBytes.length);
  copyBuffer.set(finalBytes);
  const blob = new Blob([copyBuffer.buffer], { type: 'image/jpeg' });
  const byteSize = blob.size;

  const outW = outCanvas.width;
  const outH = outCanvas.height;
  releaseCanvasMemory(working !== rotCanvas ? working : null);
  releaseCanvasMemory(rotCanvas);
  releaseCanvasMemory(outCanvas);

  return {
    dataUrl: finalDataUrl,
    blob,
    byteSize,
    kb: Number((byteSize / 1024).toFixed(1)),
    width: outW,
    height: outH,
    inRange: byteSize >= minBytes && byteSize <= maxBytes,
  };
}
