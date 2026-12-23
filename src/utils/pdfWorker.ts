import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { isNativeApp, saveFileNatively } from './nativeFile';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { pdfjsLib };

const activeCanvasRenderTasks = new WeakMap<HTMLCanvasElement, pdfjsLib.RenderTask>();
const canvasRenderSeqMap = new WeakMap<HTMLCanvasElement, number>();

export function isPdfPasswordError(err: unknown): 'need-password' | 'incorrect-password' | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as { name?: string; code?: number; message?: string };
  const msg = String(e.message || '');
  const isPwdName =
    e.name === 'PasswordException' ||
    /no password given|incorrect password|password/i.test(msg);
  if (!isPwdName && e.code !== 1 && e.code !== 2) {
    return null;
  }
  if (e.code === 2 || /incorrect password|wrong password|invalid password/i.test(msg)) {
    return 'incorrect-password';
  }
  if (e.code === 1 || e.name === 'PasswordException' || /no password given|password required|encrypted/i.test(msg)) {
    return 'need-password';
  }
  return null;
}

export async function loadPdfJsDocument(data: Uint8Array, password?: string) {
  const copy = data.slice();
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    password: password || undefined,
    useSystemFonts: true,
  });
  return await loadingTask.promise;
}

export async function renderPdfPageToCanvas(
  page: pdfjsLib.PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
  extraRotation = 0,
  renderDpr?: number,
  activeTaskRef?: { current: pdfjsLib.RenderTask | null },
  maxBitmapEdge = 3600
): Promise<pdfjsLib.PageViewport> {
  const mySeq = (canvasRenderSeqMap.get(canvas) || 0) + 1;
  canvasRenderSeqMap.set(canvas, mySeq);

  // Cancel any in-flight pdf.js RenderTask tracked on this ref or canvas
  if (activeTaskRef?.current) {
    try {
      activeTaskRef.current.cancel();
    } catch {
      // Expected RenderingCancelledException
    }
    activeTaskRef.current = null;
  }
  const priorTask = activeCanvasRenderTasks.get(canvas);
  if (priorTask) {
    try {
      priorTask.cancel();
    } catch {
      // Expected RenderingCancelledException
    }
    activeCanvasRenderTasks.delete(canvas);
  }

  const baseRotation = page.rotate || 0;
  const totalRotation = (baseRotation + extraRotation) % 360;
  const viewport = page.getViewport({ scale, rotation: totalRotation });
  const requestedDpr =
    typeof renderDpr === 'number' && renderDpr > 0
      ? renderDpr
      : Math.max(2.4, Math.min(window.devicePixelRatio || 1, 3.0));

  // Clamp backing bitmap dimensions safely to maxBitmapEdge (default 3600px enables full 4x / 300+ DPI)
  const maxDim = Math.max(1, viewport.width, viewport.height);
  const maxAllowedDpr = Math.max(1200, maxBitmapEdge) / maxDim;
  const effectiveDpr = Math.max(0.5, Math.min(requestedDpr, maxAllowedDpr));

  const targetW = Math.max(1, Math.floor(viewport.width * effectiveDpr));
  const targetH = Math.max(1, Math.floor(viewport.height * effectiveDpr));

  // Render onto a fresh dedicated offscreen canvas so pdf.js NEVER sees concurrent render() calls
  // sharing the same visible HTMLCanvasElement instance.
  const offscreen = document.createElement('canvas');
  offscreen.width = targetW;
  offscreen.height = targetH;

  const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!offCtx) {
    offscreen.width = 0;
    offscreen.height = 0;
    throw new Error('Failed to get 2D canvas context');
  }

  offCtx.setTransform(effectiveDpr, 0, 0, effectiveDpr, 0, 0);
  offCtx.fillStyle = '#FFFFFF';
  offCtx.fillRect(0, 0, viewport.width, viewport.height);

  const renderTask = page.render({
    canvasContext: offCtx,
    viewport,
    canvas: offscreen,
  });
  activeCanvasRenderTasks.set(canvas, renderTask);
  if (activeTaskRef) {
    activeTaskRef.current = renderTask;
  }

  try {
    await renderTask.promise;

    if (canvasRenderSeqMap.get(canvas) === mySeq) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      const visibleCtx = canvas.getContext('2d', { willReadFrequently: true });
      if (visibleCtx) {
        visibleCtx.setTransform(1, 0, 0, 1, 0, 0);
        visibleCtx.clearRect(0, 0, targetW, targetH);
        visibleCtx.drawImage(offscreen, 0, 0);
      }
    }
  } finally {
    if (activeCanvasRenderTasks.get(canvas) === renderTask) {
      activeCanvasRenderTasks.delete(canvas);
    }
    if (activeTaskRef?.current === renderTask) {
      activeTaskRef.current = null;
    }
    offscreen.width = 0;
    offscreen.height = 0;
  }

  return viewport;
}

export async function downloadBytes(
  bytes: Uint8Array | Blob,
  filename: string,
  mimeType = 'application/pdf',
  source: 'edited' | 'scanned' | 'converted' = 'edited'
): Promise<boolean> {
  const blob =
    bytes instanceof Blob
      ? bytes
      : new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
          type: mimeType,
        });

  if (isNativeApp()) {
    const saved = await saveFileNatively(blob, filename, mimeType, source);
    return saved !== null;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function createSamplePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const times = await doc.embedFont(StandardFonts.TimesRoman);

  // Page 1: Business Proposal & Invoice Sample
  const p1 = doc.addPage([612, 792]);
  // Royal Blue header banner (great for testing background-matched inline text editing!)
  p1.drawRectangle({ x: 0, y: 690, width: 612, height: 102, color: rgb(0.145, 0.388, 0.922) });
  p1.drawText('GEAR95 PROJECT PROPOSAL', {
    x: 48,
    y: 745,
    size: 22,
    font: helveticaBold,
    color: rgb(1, 1, 1),
  });
  p1.drawText('Client-Side Document Workflow & Q4 Deliverables', {
    x: 48,
    y: 718,
    size: 12,
    font: helvetica,
    color: rgb(0.86, 0.92, 1),
  });

  // Soft tinted highlight box
  p1.drawRectangle({ x: 48, y: 585, width: 516, height: 80, color: rgb(0.94, 0.96, 1) });
  p1.drawText('Executive Summary (Click any line in Edit Text mode to modify)', {
    x: 64,
    y: 638,
    size: 13,
    font: helveticaBold,
    color: rgb(0.11, 0.25, 0.65),
  });
  p1.drawText(
    'Gear95 runs 100% inside your browser so sensitive files never leave your computer.',
    {
      x: 64,
      y: 614,
      size: 11,
      font: helvetica,
      color: rgb(0.15, 0.2, 0.3),
    }
  );
  p1.drawText(
    'Try clicking this text to edit words, change prices, or test background color matching.',
    {
      x: 64,
      y: 597,
      size: 11,
      font: helvetica,
      color: rgb(0.15, 0.2, 0.3),
    }
  );

  // Invoice Table
  p1.drawText('Quarterly Service Breakdown', {
    x: 48,
    y: 540,
    size: 15,
    font: helveticaBold,
    color: rgb(0.08, 0.12, 0.2),
  });

  const rows = [
    ['Item Description', 'Quantity', 'Unit Price', 'Total'],
    ['PDF Engine Integration', '1', '$1,250.00', '$1,250.00'],
    ['Custom Brand Design', '2', '$650.00', '$1,300.00'],
    ['Security Audit & QA', '1', '$950.00', '$950.00'],
    ['Total Due (USD)', '', '', '$3,500.00'],
  ];

  let tableY = 505;
  rows.forEach((row, idx) => {
    if (idx === 0) {
      p1.drawRectangle({ x: 48, y: tableY - 6, width: 516, height: 24, color: rgb(0.95, 0.96, 0.98) });
    } else if (idx === rows.length - 1) {
      p1.drawRectangle({ x: 48, y: tableY - 6, width: 516, height: 24, color: rgb(0.93, 0.96, 1) });
    }
    const font = idx === 0 || idx === rows.length - 1 ? helveticaBold : helvetica;
    const color = idx === rows.length - 1 ? rgb(0.11, 0.31, 0.85) : rgb(0.12, 0.16, 0.24);
    p1.drawText(row[0], { x: 58, y: tableY, size: 10.5, font, color });
    p1.drawText(row[1], { x: 280, y: tableY, size: 10.5, font, color });
    p1.drawText(row[2], { x: 375, y: tableY, size: 10.5, font, color });
    p1.drawText(row[3], { x: 485, y: tableY, size: 10.5, font, color });
    tableY -= 30;
  });

  // Serif sample block + signature area
  p1.drawText('Terms & Acceptance', {
    x: 48,
    y: 310,
    size: 14,
    font: times,
    color: rgb(0.1, 0.12, 0.18),
  });
  p1.drawText(
    'By signing below, both parties agree to the milestones outlined in this sample document.',
    {
      x: 48,
      y: 286,
      size: 11,
      font: times,
      color: rgb(0.25, 0.3, 0.38),
    }
  );
  p1.drawLine({
    start: { x: 48, y: 205 },
    end: { x: 240, y: 205 },
    thickness: 1,
    color: rgb(0.55, 0.6, 0.7),
  });
  p1.drawText('Authorized Signature', {
    x: 48,
    y: 188,
    size: 9.5,
    font: helvetica,
    color: rgb(0.4, 0.45, 0.55),
  });

  // Page 2
  const p2 = doc.addPage([612, 792]);
  p2.drawText('Page 2 — Technical Appendix', {
    x: 48,
    y: 730,
    size: 18,
    font: helveticaBold,
    color: rgb(0.145, 0.388, 0.922),
  });
  p2.drawText(
    'This second page lets you test multi-page operations: Split, Delete, Extract, Rotate, and Reorder.',
    {
      x: 48,
      y: 695,
      size: 11.5,
      font: helvetica,
      color: rgb(0.18, 0.22, 0.3),
    }
  );
  p2.drawRectangle({ x: 48, y: 580, width: 516, height: 84, color: rgb(0.996, 0.953, 0.78) });
  p2.drawText('Confidential Reference ID: G95-8842-PRIVATE', {
    x: 64,
    y: 628,
    size: 12,
    font: helveticaBold,
    color: rgb(0.57, 0.25, 0.05),
  });
  p2.drawText('Test the Redact tool or Whiteout tool directly on this amber callout box.', {
    x: 64,
    y: 604,
    size: 10.5,
    font: helvetica,
    color: rgb(0.45, 0.22, 0.06),
  });

  return await doc.save();
}
