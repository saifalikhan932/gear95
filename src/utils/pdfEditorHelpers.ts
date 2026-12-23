import { PDFDocument } from 'pdf-lib';
import { PDFDocument as CantooPDFDocument } from '@cantoo/pdf-lib';
import { loadPdfJsDocument, renderPdfPageToCanvas } from './pdfWorker';
import { releaseCanvasMemory } from './pdfCanvasCore';
import { yieldToUiThread } from './safeImageRuntime';

export type ScanCleanMode = 'clean-color' | 'strong-whiten' | 'crisp-bw';

/**
 * Adaptive illumination envelope cleaner for scanned PDFs: removes gray shadows
 * and yellowed camera backgrounds while preserving text sharpness and signature colors.
 */
export function cleanScanCanvas(
  canvas: HTMLCanvasElement,
  mode: ScanCleanMode = 'clean-color'
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  if (w < 4 || h < 4) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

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

      const bgR =
        smoothR[i00] * w00 + smoothR[i10] * w10 + smoothR[i01] * w01 + smoothR[i11] * w11;
      const bgG =
        smoothG[i00] * w00 + smoothG[i10] * w10 + smoothG[i01] * w01 + smoothG[i11] * w11;
      const bgB =
        smoothB[i00] * w00 + smoothB[i10] * w10 + smoothB[i01] * w01 + smoothB[i11] * w11;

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

async function encodePdfFromRenderedPages(
  renderedPages: Array<{ canvas: HTMLCanvasElement; widthPts: number; heightPts: number }>,
  quality: number
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const item of renderedPages) {
    const jpgDataUrl = item.canvas.toDataURL('image/jpeg', quality);
    const bin = atob(jpgDataUrl.slice(jpgDataUrl.indexOf(',') + 1));
    const jpgBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      jpgBytes[i] = bin.charCodeAt(i);
    }
    const img = await out.embedJpg(jpgBytes);
    const outPage = out.addPage([item.widthPts, item.heightPts]);
    outPage.drawImage(img, {
      x: 0,
      y: 0,
      width: item.widthPts,
      height: item.heightPts,
    });
  }
  return await out.save({ useObjectStreams: true });
}

export async function applyTargetKbToPdf(
  pdfBytes: Uint8Array,
  targetKb: number | null
): Promise<Uint8Array> {
  if (!targetKb || !Number.isFinite(targetKb) || targetKb <= 0) {
    return pdfBytes;
  }
  const cleanTargetKb = Math.max(10, Math.round(targetKb));
  const targetBytes = Math.max(
    8 * 1024,
    Math.floor((cleanTargetKb - Math.min(3, cleanTargetKb * 0.02)) * 1024)
  );
  if (pdfBytes.length <= targetBytes) {
    return pdfBytes;
  }

  try {
    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const lossless = await doc.save({ useObjectStreams: true, addDefaultPage: false });
    if (lossless.length <= targetBytes) {
      return lossless;
    }
  } catch {
    // continue with adaptive raster compression
  }

  const pdf = await loadPdfJsDocument(pdfBytes);
  const scaleTiers =
    cleanTargetKb <= 65
      ? [0.85, 0.62, 0.44, 0.31, 0.22, 0.16]
      : cleanTargetKb <= 120
        ? [1.15, 0.82, 0.56, 0.38, 0.28]
        : cleanTargetKb <= 260
          ? [1.45, 1.05, 0.74, 0.5, 0.34]
          : [1.75, 1.25, 0.88, 0.58];

  let smallestOverall: Uint8Array | null = null;
  try {
    for (const scale of scaleTiers) {
      const rendered: Array<{ canvas: HTMLCanvasElement; widthPts: number; heightPts: number }> =
        [];
      for (let p = 1; p <= pdf.numPages; p++) {
        await yieldToUiThread();
        const page = await pdf.getPage(p);
        const vp = page.getViewport({ scale: 1 });
        const canvas = document.createElement('canvas');
        await renderPdfPageToCanvas(page, canvas, scale, 0, 1);
        rendered.push({ canvas, widthPts: vp.width, heightPts: vp.height });
      }

      let low = 0.08;
      let high = 0.9;
      let bestFittingAtScale: Uint8Array | null = null;

      try {
        for (let iter = 0; iter < 6; iter++) {
          const mid = (low + high) / 2;
          const candidate = await encodePdfFromRenderedPages(rendered, mid);
          if (!smallestOverall || candidate.length < smallestOverall.length) {
            smallestOverall = candidate;
          }
          if (candidate.length <= targetBytes) {
            bestFittingAtScale = candidate;
            low = mid;
          } else {
            high = mid;
          }
        }

        if (bestFittingAtScale) {
          return bestFittingAtScale;
        }
      } finally {
        rendered.forEach((item) => releaseCanvasMemory(item.canvas));
      }
    }
  } finally {
    await pdf.cleanup?.();
    await pdf.destroy?.();
  }

  return smallestOverall ?? pdfBytes;
}

export async function unlockPdfWithPassword(
  bytes: Uint8Array,
  password: string
): Promise<Uint8Array> {
  try {
    const doc = await CantooPDFDocument.load(bytes, { password });
    const clean = await CantooPDFDocument.create();
    const copied = await clean.copyPages(doc, doc.getPageIndices());
    copied.forEach((p) => clean.addPage(p));
    return await clean.save();
  } catch {
    const pdf = await loadPdfJsDocument(bytes, password);
    const out = await PDFDocument.create();
    try {
      for (let p = 1; p <= pdf.numPages; p++) {
        await yieldToUiThread();
        const page = await pdf.getPage(p);
        const vp1 = page.getViewport({ scale: 1 });
        const dpiScale = Math.max(
          2,
          Math.min(300 / 72, 3400 / Math.max(1, vp1.width, vp1.height))
        );
        const canvas = document.createElement('canvas');
        try {
          await renderPdfPageToCanvas(page, canvas, dpiScale, 0, 1);
          const pngBlob = await new Promise<Blob>((res, rej) =>
            canvas.toBlob(
              (b) => (b ? res(b) : rej(new Error('PNG encode failed'))),
              'image/png',
              1
            )
          );
          const img = await out.embedPng(await pngBlob.arrayBuffer());
          const outPage = out.addPage([vp1.width, vp1.height]);
          outPage.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
        } finally {
          releaseCanvasMemory(canvas);
        }
      }
    } finally {
      await pdf.cleanup?.();
      await pdf.destroy?.();
    }
    return await out.save();
  }
}
