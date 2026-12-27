import { createWorker, type Worker } from 'tesseract.js';
import type * as pdfjsLibType from 'pdfjs-dist';
import type { DetectedTextSpan, PdfFontWeight, PdfStandardFont } from '../types/pdf';
import { releaseCanvasMemory } from './pdfCanvasCore';
import { yieldToUiThread } from './safeImageRuntime';
import { sampleColorsFromCanvas } from './textDetection';
import { groupAddressAndParagraphSpans } from './mupdfEngine';
import { getTargetFontCapHeightRatio } from './unicodePdfFonts';

export type AutoOcrLang = 'eng' | 'eng+hin';

let activeWorker: Worker | null = null;
let activeWorkerLang: AutoOcrLang | null = null;
let workerInitPromise: Promise<Worker> | null = null;

async function getOcrWorker(lang: AutoOcrLang): Promise<Worker> {
  if (activeWorker && activeWorkerLang === lang) {
    return activeWorker;
  }
  if (workerInitPromise) {
    const existing = await workerInitPromise;
    if (activeWorkerLang === lang) return existing;
  }
  if (activeWorker) {
    try {
      await activeWorker.terminate();
    } catch {
      // ignore termination failure
    }
    activeWorker = null;
    activeWorkerLang = null;
  }

  workerInitPromise = (async () => {
    const worker = await createWorker(lang, 1);
    activeWorker = worker;
    activeWorkerLang = lang;
    return worker;
  })();

  try {
    return await workerInitPromise;
  } finally {
    workerInitPromise = null;
  }
}

function classifyOcrFont(
  ocrFontName: string | undefined,
  avgInkDensity: number,
  strokeRatio = 0.09,
  strokeEmRatio = 0.11
): { fontFamily: PdfStandardFont; fontWeight: PdfFontWeight; isBold: boolean; isItalic: boolean } {
  const lower = (ocrFontName || '').toLowerCase();
  const isItalic = /italic|oblique/.test(lower);
  const isBold =
    /bold|black|heavy|-bd\b/.test(lower) ||
    avgInkDensity > 0.31 ||
    (strokeEmRatio >= 0.136 && avgInkDensity >= 0.14) ||
    (strokeRatio >= 0.115 && avgInkDensity >= 0.15) ||
    (strokeRatio >= 0.102 && avgInkDensity >= 0.22);
  const isMedium =
    !isBold &&
    (/medium|semibold|demi|med|500|600/.test(lower) ||
      (strokeEmRatio >= 0.112 && avgInkDensity >= 0.195) ||
      (strokeRatio >= 0.096 && avgInkDensity >= 0.205));
  const fontWeight: PdfFontWeight = isBold ? 700 : isMedium ? 500 : 400;
  let fontFamily: PdfStandardFont = 'helvetica';
  if (/times|serif|georgia|cambria|garamond/.test(lower)) fontFamily = 'times';
  else if (/courier|mono|consolas|typewriter/.test(lower)) fontFamily = 'courier';
  return { fontFamily, fontWeight, isBold, isItalic };
}

/**
 * Automatically extracts clickable & inline-editable word/line spans from image-only,
 * scanned, or flattened "Print to PDF" pages where pdfjs getTextContent() returns no items.
 */
export async function extractOcrEditableTextSpans(opts: {
  page?: pdfjsLibType.PDFPageProxy;
  pageIndex: number;
  rotationDelta: number;
  displayCanvas: HTMLCanvasElement;
  displayViewport?: pdfjsLibType.PageViewport;
  displayWidthCss?: number;
  displayHeightCss?: number;
  pageHeightPts?: number;
  renderToOcrCanvas?: (targetCanvas: HTMLCanvasElement, maxEdge: number) => Promise<{ widthPts: number; heightPts: number }>;
  lang?: AutoOcrLang;
}): Promise<DetectedTextSpan[]> {
  const {
    page,
    pageIndex,
    rotationDelta,
    displayCanvas,
    displayViewport,
    displayWidthCss,
    displayHeightCss,
    pageHeightPts,
    renderToOcrCanvas,
    lang = 'eng',
  } = opts;

  const ocrCanvas = document.createElement('canvas');
  let vp1Height = pageHeightPts || displayViewport?.height || displayHeightCss || displayCanvas.height;
  const dispW = displayViewport?.width || displayWidthCss || Math.max(1, displayCanvas.clientWidth || displayCanvas.width);
  const dispH = displayViewport?.height || displayHeightCss || Math.max(1, displayCanvas.clientHeight || displayCanvas.height);
  const dispScale = displayViewport?.scale || Math.max(0.1, dispH / Math.max(1, vp1Height));

  if (renderToOcrCanvas) {
    const dims = await renderToOcrCanvas(ocrCanvas, 2100);
    vp1Height = dims.heightPts || vp1Height;
  } else if (page) {
    const baseRotation = ((page.rotate || 0) + rotationDelta) % 360;
    const vp1 = page.getViewport({ scale: 1, rotation: baseRotation });
    vp1Height = vp1.height;
    const ocrScale = Math.max(1.2, Math.min(2.6, 2100 / Math.max(1, vp1.width, vp1.height)));
    const ocrVp = page.getViewport({ scale: ocrScale, rotation: baseRotation });

    ocrCanvas.width = Math.max(16, Math.floor(ocrVp.width));
    ocrCanvas.height = Math.max(16, Math.floor(ocrVp.height));
    const ocrCtx = ocrCanvas.getContext('2d', { willReadFrequently: true });
    if (!ocrCtx) {
      releaseCanvasMemory(ocrCanvas);
      return [];
    }
    ocrCtx.fillStyle = '#FFFFFF';
    ocrCtx.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
    await page.render({ canvasContext: ocrCtx, viewport: ocrVp, canvas: ocrCanvas }).promise;
  } else {
    releaseCanvasMemory(ocrCanvas);
    return [];
  }

  try {
    await yieldToUiThread();

    const worker = await getOcrWorker(lang);
    const result = await worker.recognize(ocrCanvas, undefined, { blocks: true });
    const blocks = result.data.blocks || [];

    const displayCtx = displayCanvas.getContext('2d', { willReadFrequently: true });
    const dpr = displayCanvas.width / Math.max(1, dispW);
    const ow = Math.max(1, ocrCanvas.width);
    const oh = Math.max(1, ocrCanvas.height);

    interface RawOcrSegment {
      str: string;
      nx0: number;
      ny0: number;
      nx1: number;
      ny1: number;
      fontName: string;
      baselineRatio: number;
    }

    const segments: RawOcrSegment[] = [];

    for (const block of blocks) {
      for (const para of block.paragraphs || []) {
        for (const line of para.lines || []) {
          const validWords = (line.words || []).filter((w) => {
            const clean = w.text.trim();
            if (!clean || w.confidence < 22) return false;
            const bw = (w.bbox.x1 - w.bbox.x0) / ow;
            const bh = (w.bbox.y1 - w.bbox.y0) / oh;
            return bw > 0.002 && bh > 0.003 && !(bw > 0.9 && bh > 0.3);
          });
          if (validWords.length === 0) continue;

          // Group adjacent words within normal spacing into single inline-editable phrases
          // while splitting across wide tabular / ID column gaps so each field stays distinct.
          let cur: RawOcrSegment | null = null;
          for (const w of validWords) {
            const x0 = Math.max(0, w.bbox.x0 / ow);
            const y0 = Math.max(0, w.bbox.y0 / oh);
            const x1 = Math.min(1, w.bbox.x1 / ow);
            const y1 = Math.min(1, w.bbox.y1 / oh);
            const wText = w.text.trim();

            if (cur) {
              const curH = Math.max(0.004, cur.ny1 - cur.ny0);
              const gap = x0 - cur.nx1;
              if (gap >= -curH * 0.25 && gap <= curH * 1.45) {
                cur.str = `${cur.str} ${wText}`;
                cur.nx1 = Math.max(cur.nx1, x1);
                cur.ny0 = Math.min(cur.ny0, y0);
                cur.ny1 = Math.max(cur.ny1, y1);
                continue;
              }
              segments.push(cur);
            }

            const hPx = Math.max(6, w.bbox.y1 - w.bbox.y0);
            const baseY = line.baseline?.y0 ?? w.bbox.y1 - hPx * 0.14;
            const rawRatio = (baseY - w.bbox.y0) / hPx;
            cur = {
              str: wText,
              nx0: x0,
              ny0: y0,
              nx1: x1,
              ny1: y1,
              fontName: w.font_name || '',
              baselineRatio: Math.max(0.72, Math.min(0.95, rawRatio)),
            };
          }
          if (cur) segments.push(cur);
        }
      }
    }

    const spans: DetectedTextSpan[] = [];
    for (let idx = 0; idx < segments.length; idx++) {
      if (idx > 0 && idx % 40 === 0) {
        await yieldToUiThread();
      }
      const seg = segments[idx];
      const nw = Math.max(0.006, seg.nx1 - seg.nx0);
      const nh = Math.max(0.006, seg.ny1 - seg.ny0);
      const cssX = seg.nx0 * dispW;
      const cssY = seg.ny0 * dispH;
      const cssW = nw * dispW;
      const cssH = nh * dispH;

      const baselineCssY = cssY + cssH * seg.baselineRatio;
      const sampled = displayCtx
        ? sampleColorsFromCanvas(displayCtx, dpr, cssX, cssY, cssW, cssH, baselineCssY, cssH * 0.86)
        : {
            bgColor: '#ffffff',
            textColor: '#231f20',
            textRgb: [35, 31, 32] as [number, number, number],
            inkRatio: 0.25,
            strokeRatio: 0.09,
            strokeEmRatio: 0.11,
            capHeightCss: null,
          };

      const { fontFamily, fontWeight, isBold, isItalic } = classifyOcrFont(
        seg.fontName,
        sampled.inkRatio,
        sampled.strokeRatio,
        sampled.strokeEmRatio
      );
      const boxHeightPts = nh * vp1Height;
      let fontSizePts = Number(Math.max(5.5, Math.min(72, boxHeightPts * 0.86)).toFixed(1));
      const capMatches = (seg.str.match(/[A-Z0-9]/g) || []).length;
      if (capMatches >= 2 && sampled.capHeightCss && dispScale > 0) {
        const capPts = sampled.capHeightCss / dispScale;
        const targetCapRatio = getTargetFontCapHeightRatio(fontFamily, isBold, fontWeight);
        const calibrated = capPts / Math.max(0.45, targetCapRatio);
        if (calibrated >= fontSizePts * 0.82 && calibrated <= fontSizePts * 1.18) {
          fontSizePts = Number(calibrated.toFixed(1));
        }
      }

      spans.push({
        id: `p${pageIndex}-ocr-${idx}`,
        pageIndex,
        str: seg.str,
        nx: seg.nx0,
        ny: seg.ny0,
        nw,
        nh,
        fontSizePts,
        fontFamily,
        fontWeight,
        isBold,
        isItalic,
        textColor: sampled.textColor,
        bgColor: sampled.bgColor,
        baselineOffsetRatio: seg.baselineRatio,
        letterSpacingEm: 0,
        lineHeightRatio: 1.08,
        isOcrSpan: true,
      });
    }

    return groupAddressAndParagraphSpans(spans, [], dispW / Math.max(0.1, dispScale), vp1Height);
  } finally {
    releaseCanvasMemory(ocrCanvas);
  }
}
