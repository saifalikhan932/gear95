import * as pdfjsLib from 'pdfjs-dist';
import type { DetectedTextSpan, PdfFontWeight, PdfStandardFont } from '../types/pdf';
import { yieldToUiThread } from './safeImageRuntime';
import { measureTextWidthPts } from './surgicalDiff';

interface RawGlyphRun {
  str: string;
  x: number; // CSS px in viewport
  y: number; // Top CSS px in viewport
  width: number; // CSS px
  height: number; // CSS px
  baselineY: number; // CSS px
  fontSizePts: number;
  fontFamily: PdfStandardFont;
  fontWeight: PdfFontWeight;
  isBold: boolean;
  isItalic: boolean;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [17, 24, 39];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function colorDistSq(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function medianChannel(values: number[]): number {
  if (values.length === 0) return 255;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Finds the dominant background color using quantized RGB bucket mode so thin
 * nearby table grid lines never skew the sampled cell background color.
 */
function dominantBackgroundRgb(pixels: Array<[number, number, number]>): [number, number, number] {
  if (pixels.length === 0) return [255, 255, 255];

  const buckets = new Map<
    string,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();

  for (const [r, g, b] of pixels) {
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
    if (entry.count > best.count) {
      best = entry;
    }
  }

  return [
    Math.round(best.sumR / Math.max(1, best.count)),
    Math.round(best.sumG / Math.max(1, best.count)),
    Math.round(best.sumB / Math.max(1, best.count)),
  ];
}

export interface CanvasSampleStats {
  bgColor: string;
  textColor: string;
  textRgb: [number, number, number];
  inkRatio: number;
  strokeRatio: number;
  strokeEmRatio: number;
  capHeightCss: number | null;
}

/**
 * Strict vertical-column background sampler & core-ink color extractor:
 * - Samples surface tint strictly from vertical columns ABOVE/BELOW (5px-12px outside halo).
 * - Computes TRUE MEDIAN dark ink RGB from solid core glyph pixels (avoiding harsh #000000
 *   artifacts on soft charcoal print inks such as #231F20).
 * - Estimates empirical stroke thickness ratio (400 / 500 / 700) & cap-height in CSS px.
 */
export function sampleColorsFromCanvas(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  cssX: number,
  cssY: number,
  cssW: number,
  cssH: number,
  baselineCssY?: number,
  fontSizeCss?: number
): CanvasSampleStats {
  const canvasW = ctx.canvas.width;
  const canvasH = ctx.canvas.height;

  const px = Math.max(0, Math.floor(cssX * dpr));
  const py = Math.max(0, Math.floor(cssY * dpr));
  const pw = Math.max(1, Math.floor(cssW * dpr));
  const ph = Math.max(1, Math.floor(cssH * dpr));

  const outerPad = Math.max(8, Math.round(10 * dpr));
  const haloGap = Math.max(3, Math.round(3 * dpr));
  const rx = Math.max(0, px - outerPad);
  const ry = Math.max(0, py - outerPad);
  const rw = Math.min(canvasW - rx, pw + outerPad * 2);
  const rh = Math.min(canvasH - ry, ph + outerPad * 2);

  if (rw <= 0 || rh <= 0) {
    return {
      bgColor: '#ffffff',
      textColor: '#231f20',
      textRgb: [35, 31, 32],
      inkRatio: 0.2,
      strokeRatio: 0.09,
      strokeEmRatio: 0.11,
      capHeightCss: null,
    };
  }

  const imgData = ctx.getImageData(rx, ry, rw, rh).data;

  const innerLeft = px - rx;
  const innerTop = py - ry;
  const innerRight = innerLeft + pw;
  const innerBottom = innerTop + ph;

  // Sample strictly vertical columns ABOVE and BELOW (>= 3px outside text box)
  const vertBgPixels: Array<[number, number, number]> = [];
  const outerBgPixels: Array<[number, number, number]> = [];

  for (let row = 0; row < rh; row++) {
    for (let col = 0; col < rw; col++) {
      const outsideHaloTop = row < innerTop - haloGap;
      const outsideHaloBottom = row >= innerBottom + haloGap;
      const outsideHaloLeft = col < innerLeft - haloGap;
      const outsideHaloRight = col >= innerRight + haloGap;
      const inVertCol = col >= innerLeft && col < innerRight && (outsideHaloTop || outsideHaloBottom);

      if (inVertCol) {
        const idx = (row * rw + col) * 4;
        vertBgPixels.push([imgData[idx], imgData[idx + 1], imgData[idx + 2]]);
      } else if (outsideHaloTop || outsideHaloBottom || outsideHaloLeft || outsideHaloRight) {
        const idx = (row * rw + col) * 4;
        outerBgPixels.push([imgData[idx], imgData[idx + 1], imgData[idx + 2]]);
      }
    }
  }

  const bgPool = vertBgPixels.length >= 8 ? vertBgPixels : outerBgPixels;
  const rawBg = dominantBackgroundRgb(bgPool.length >= 4 ? bgPool : [[255, 255, 255]]);
  const cleanBgCluster = bgPool.filter((p) => colorDistSq(p, rawBg) < 900);
  const bgRgb: [number, number, number] =
    cleanBgCluster.length > 0
      ? [
          medianChannel(cleanBgCluster.map((p) => p[0])),
          medianChannel(cleanBgCluster.map((p) => p[1])),
          medianChannel(cleanBgCluster.map((p) => p[2])),
        ]
      : rawBg;

  const bestPixels: Array<{ dist: number; rgb: [number, number, number] }> = [];
  const area = pw * ph;
  const step = area <= 16000 ? 1 : Math.max(1, Math.floor(area / 4000));
  let counter = 0;
  let totalSampled = 0;
  let maxDist = 0;

  for (let row = Math.max(0, innerTop); row < Math.min(rh, innerBottom); row++) {
    for (let col = Math.max(0, innerLeft); col < Math.min(rw, innerRight); col++) {
      if (counter++ % step !== 0) continue;
      totalSampled++;
      const idx = (row * rw + col) * 4;
      const pxRgb: [number, number, number] = [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
      const dist = colorDistSq(pxRgb, bgRgb);
      if (dist > 550) {
        bestPixels.push({ dist, rgb: pxRgb });
        if (dist > maxDist) maxDist = dist;
      }
    }
  }

  const bgLum = bgRgb[0] * 0.299 + bgRgb[1] * 0.587 + bgRgb[2] * 0.114;
  let textRgb: [number, number, number] = bgLum < 128 ? [255, 255, 255] : [35, 31, 32];

  if (bestPixels.length > 0) {
    bestPixels.sort((a, b) => b.dist - a.dist);
    // Select genuine solid glyph center core pixels (median preserves exact print charcoal RGB
    // like #231F20 without over-darkening to artificial #000000 or diluting with AA fringe)
    const coreThresh = Math.max(1400, maxDist * 0.66);
    const strongPixels = bestPixels.filter((p) => p.dist >= coreThresh);
    const pool = strongPixels.length >= 4 ? strongPixels : bestPixels;
    const coreSliceLen = Math.max(3, Math.min(pool.length, Math.ceil(pool.length * 0.22)));
    const coreSlice = pool.slice(0, coreSliceLen);

    textRgb = [
      medianChannel(coreSlice.map((p) => p.rgb[0])),
      medianChannel(coreSlice.map((p) => p.rgb[1])),
      medianChannel(coreSlice.map((p) => p.rgb[2])),
    ];
  }

  // Estimate empirical stem width relative to font height -> classifies Regular 400 / Medium 500 / Bold 700
  let strokeRatio = 0.09;
  let strokeEmRatio = 0.11;
  const stemThreshSq = Math.max(900, maxDist * 0.42);
  if (pw >= 8 && ph >= 8 && maxDist > 900) {
    const runWidths: number[] = [];
    const r0 = Math.max(innerTop, Math.floor(innerTop + ph * 0.3));
    const r1 = Math.min(innerBottom, Math.ceil(innerTop + ph * 0.72));
    for (let row = r0; row < r1; row += Math.max(1, Math.floor((r1 - r0) / 6))) {
      let curRun = 0;
      for (let col = Math.max(0, innerLeft); col < Math.min(rw, innerRight); col++) {
        const idx = (row * rw + col) * 4;
        const p: [number, number, number] = [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
        if (colorDistSq(p, bgRgb) >= stemThreshSq) {
          curRun++;
        } else if (curRun > 0) {
          if (curRun <= ph * 0.45) runWidths.push(curRun);
          curRun = 0;
        }
      }
      if (curRun > 0 && curRun <= ph * 0.45) runWidths.push(curRun);
    }
    if (runWidths.length >= 3) {
      runWidths.sort((a, b) => a - b);
      const medianRunBitmap = runWidths[Math.floor(runWidths.length * 0.5)];
      strokeRatio = medianRunBitmap / Math.max(4, ph);
      const emBitmap =
        typeof fontSizeCss === 'number' && fontSizeCss > 2
          ? fontSizeCss * dpr
          : Math.max(4, ph * 0.74);
      strokeEmRatio = medianRunBitmap / Math.max(4, emBitmap);
    }
  }

  // Measure actual cap-height row from bitmap pixels when baselineCssY is available
  let capHeightCss: number | null = null;
  if (typeof baselineCssY === 'number' && ph >= 12 && pw >= 12 && maxDist > 1200) {
    const baseLocalRow = Math.round(baselineCssY * dpr - ry);
    const capThreshSq = Math.max(1100, maxDist * 0.5);
    const rowDarkCounts: Array<{ row: number; count: number }> = [];
    const rStart = Math.max(0, innerTop - 2);
    const rEnd = Math.min(rh, Math.max(innerTop + 2, baseLocalRow - Math.floor(ph * 0.35)));
    for (let row = rStart; row < rEnd; row++) {
      let cnt = 0;
      for (let col = Math.max(0, innerLeft); col < Math.min(rw, innerRight); col++) {
        const idx = (row * rw + col) * 4;
        const p: [number, number, number] = [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
        if (colorDistSq(p, bgRgb) >= capThreshSq) cnt++;
      }
      rowDarkCounts.push({ row, count: cnt });
    }
    const maxRowInk = rowDarkCounts.reduce((m, r) => Math.max(m, r.count), 0);
    if (maxRowInk >= 4) {
      const capEdgeThresh = Math.max(2, Math.floor(maxRowInk * 0.25));
      const firstCapRow = rowDarkCounts.find((r) => r.count >= capEdgeThresh);
      if (firstCapRow) {
        const capCss = (baseLocalRow - firstCapRow.row) / Math.max(0.5, dpr);
        if (capCss >= 3 && capCss <= cssH * 1.15) {
          capHeightCss = capCss;
        }
      }
    }
  }

  return {
    bgColor: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
    textColor: rgbToHex(textRgb[0], textRgb[1], textRgb[2]),
    textRgb,
    inkRatio: totalSampled > 0 ? bestPixels.length / totalSampled : 0.2,
    strokeRatio,
    strokeEmRatio,
    capHeightCss,
  };
}

function classifyFont(
  fontName: string,
  styleFontFamily?: string,
  skewX = 0,
  commonFontName?: string,
  metaBold = false,
  metaWeight?: number
): { fontFamily: PdfStandardFont; fontWeight: PdfFontWeight; isBold: boolean; isItalic: boolean } {
  const rawCombined = `${fontName} ${commonFontName || ''} ${styleFontFamily || ''}`;
  const combined = rawCombined.toLowerCase();
  const combinedNoSansLabel = combined.replace(/\bsans[-_\s]*serif\b/g, ' ');

  const isHeavyBold =
    metaBold ||
    (typeof metaWeight === 'number' && metaWeight >= 600) ||
    /bold|heavy|black|extrab|ultrab|strong|semibold|demibold|demi|700|800|900/i.test(rawCombined) ||
    /(?:^|[-_,. +]|[a-z0-9])Bd(?=$|[-_,. +0-9A-Z])/.test(rawCombined) ||
    /(?:^|[-_,. +])bd(?=$|[-_,. +0-9])/i.test(rawCombined);
  const isMedium =
    !isHeavyBold &&
    ((typeof metaWeight === 'number' && metaWeight >= 480) ||
      /medium|\bmed\b|\bw?500\b/i.test(rawCombined));
  const fontWeight: PdfFontWeight = isHeavyBold ? 700 : isMedium ? 500 : 400;
  const isBold = fontWeight === 700;
  const isItalic =
    /italic|oblique|slant/.test(combined) || Math.abs(skewX) > 0.1;

  let fontFamily: PdfStandardFont = 'helvetica';
  const isExplicitSans =
    /sans|helvetica|arial|calibri|roboto|inter|verdana|tahoma|segoe|trebuchet|dejavu|nimbus|frutiger|myriad|futura|gothic|swiss|arimo|carlito|lato|poppins|montserrat|ubuntu|nirmala|mangal/i.test(
      combinedNoSansLabel
    );

  if (/courier|mono|consolas|menlo|code|fira|jetbrains|\bmonospace\b/.test(combined)) {
    fontFamily = 'courier';
  } else if (
    !isExplicitSans &&
    /times|serif|georgia|garamond|cambria|palatino|baskerville|minion|charter|tinos|bookman|century/.test(
      combinedNoSansLabel
    )
  ) {
    fontFamily = 'times';
  }

  return { fontFamily, fontWeight, isBold, isItalic };
}

function containsIndicOrCombining(str: string): boolean {
  return /[\u0900-\u0D7F\u0300-\u036F\u200C\u200D]/.test(str);
}

function estimateLetterSpacingEm(
  str: string,
  cssWidth: number,
  cssFontHeight: number,
  fontFamily: PdfStandardFont,
  isBold = false,
  fontWeight: PdfFontWeight = 400,
  viewportScale = 1,
  calibratedPts?: number
): number {
  if (containsIndicOrCombining(str)) return 0;
  const cleanStr = str.trim();
  const cleanLen = cleanStr.length;
  if (cleanLen <= 1 || cssFontHeight <= 0) return 0;
  const pts = calibratedPts ?? cssFontHeight / Math.max(0.1, viewportScale);
  const actualWidthPts = cssWidth / Math.max(0.1, viewportScale);
  const expectedWidthPts = measureTextWidthPts(
    str,
    pts,
    fontFamily,
    isBold,
    false,
    fontWeight
  );
  const rawEm = (actualWidthPts - expectedWidthPts) / ((cleanLen - 1) * pts);
  if (Math.abs(rawEm) < 0.012) return 0;
  return Number(Math.max(-0.03, Math.min(0.14, rawEm)).toFixed(3));
}

export async function extractEditableTextSpans(
  page: pdfjsLib.PDFPageProxy,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  viewport: pdfjsLib.PageViewport
): Promise<DetectedTextSpan[]> {
  const textContent = await page.getTextContent();
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const dpr = canvas.width / Math.max(1, viewport.width);

  const runs: RawGlyphRun[] = [];

  for (const item of textContent.items) {
    if (!('str' in item)) continue;
    const str = item.str;
    if (!str || !str.trim()) continue;

    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const cssFontHeight = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 12;
    const rawTransformSizePts =
      Array.isArray(item.transform) &&
      Math.abs(item.transform[2]) < 0.05 &&
      Math.abs(item.transform[3]) > 0.5
        ? Math.abs(item.transform[3])
        : Array.isArray(item.transform)
          ? Math.hypot(item.transform[2] || 0, item.transform[3] || 0)
          : 0;
    const fontSizePts =
      rawTransformSizePts > 0.5
        ? rawTransformSizePts
        : cssFontHeight / Math.max(0.1, viewport.scale);

    const baselineX = tx[4];
    const baselineY = tx[5];
    const style = textContent.styles?.[item.fontName];
    let commonFontName = '';
    let metaBold = false;
    let metaWeight: number | undefined;
    try {
      if (item.fontName && page.commonObjs.has(item.fontName)) {
        const obj = page.commonObjs.get(item.fontName) as
          | { name?: string; bold?: boolean; black?: boolean; weight?: number }
          | undefined;
        commonFontName = obj?.name || '';
        metaBold = Boolean(obj?.bold || obj?.black);
        metaWeight = typeof obj?.weight === 'number' ? obj.weight : undefined;
      }
    } catch {
      // ignore unavailable font metadata
    }
    const styleAscent = (style as { ascent?: number } | undefined)?.ascent;
    const ascentRatio =
      typeof styleAscent === 'number' && styleAscent >= 0.85 && styleAscent < 1.15
        ? styleAscent
        : 0.92;
    const rawCssW = (item.width || 0) * viewport.scale;
    const cssW = Math.max(4, rawCssW > 1 ? rawCssW : cssFontHeight * str.length * 0.54);
    const cssH = Math.max(6, cssFontHeight * Math.max(1.2, ascentRatio + 0.28));
    const topY = baselineY - cssFontHeight * ascentRatio;

    const skewRatio = tx[2] / Math.max(1, cssFontHeight);
    const { fontFamily, fontWeight, isBold, isItalic } = classifyFont(
      item.fontName || '',
      style?.fontFamily,
      skewRatio,
      commonFontName,
      metaBold,
      metaWeight
    );

    runs.push({
      str,
      x: baselineX,
      y: topY,
      width: cssW,
      height: cssH,
      baselineY,
      fontSizePts,
      fontFamily,
      fontWeight,
      isBold,
      isItalic,
    });
  }

  const baselineMergeTolPx = 3.0 * Math.max(0.1, viewport.scale);

  runs.sort((a, b) => {
    const tol = Math.max(baselineMergeTolPx, Math.min(a.height, b.height) * 0.28);
    if (Math.abs(a.baselineY - b.baselineY) <= tol) {
      return a.x - b.x;
    }
    return a.baselineY - b.baselineY;
  });

  const merged: RawGlyphRun[] = [];
  for (const run of runs) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const isFauxBoldDup =
        Math.abs(run.x - prev.x) <= 2.5 * Math.max(0.1, viewport.scale) &&
        Math.abs(run.baselineY - prev.baselineY) <= baselineMergeTolPx &&
        run.str.trim() === prev.str.trim();
      if (isFauxBoldDup) {
        prev.isBold = true;
        prev.fontWeight = 700;
        const rightEdge = Math.max(prev.x + prev.width, run.x + run.width);
        prev.width = rightEdge - prev.x;
        continue;
      }

      const lineTol = Math.max(baselineMergeTolPx, Math.min(prev.height, run.height) * 0.28);
      const sameLine = Math.abs(prev.baselineY - run.baselineY) <= lineTol;
      const similarSize = Math.abs(prev.fontSizePts - run.fontSizePts) <= 1.8;
      const prevFontCss = prev.fontSizePts * Math.max(0.1, viewport.scale);
      const sameStyle =
        prev.fontFamily === run.fontFamily &&
        prev.isBold === run.isBold &&
        prev.isItalic === run.isItalic;
      const mixedIndicSameWeight =
        (containsIndicOrCombining(prev.str) || containsIndicOrCombining(run.str)) &&
        prev.isBold === run.isBold &&
        prev.isItalic === run.isItalic;
      const gap = run.x - (prev.x + prev.width);
      const maxWordGap = Math.max(prev.height * 1.45, prevFontCss * 1.65);
      const minNegKerning = -Math.max(4, prevFontCss * 0.55);
      const isTightContinuation = gap >= minNegKerning && gap <= prevFontCss * 0.28;
      const looksLikeNewField =
        /^(?:address|addr|permanent\s*address|DOB|YOB|VID|पता)\s*[:：]/i.test(run.str.trim()) &&
        gap > prevFontCss * 0.9;

      if (
        sameLine &&
        similarSize &&
        !looksLikeNewField &&
        gap >= minNegKerning &&
        (sameStyle || mixedIndicSameWeight ? gap <= maxWordGap : isTightContinuation)
      ) {
        const indicRun = containsIndicOrCombining(prev.str) || containsIndicOrCombining(run.str);
        const spaceGapThresh = indicRun
          ? Math.max(0.9 * viewport.scale, prevFontCss * 0.16)
          : Math.max(0.75 * viewport.scale, prevFontCss * 0.11);
        const hasBoundarySpace = prev.str.endsWith(' ') || run.str.startsWith(' ');
        const needsSpace =
          gap > spaceGapThresh ||
          (hasBoundarySpace && prev.str.trim().length > 0 && run.str.trim().length > 0);
        const leftText = prev.str.replace(/\s+$/, '');
        const rightText = run.str.replace(/^\s+/, '');
        prev.str = leftText + (needsSpace ? ' ' : '') + rightText;
        const rightEdge = Math.max(prev.x + prev.width, run.x + run.width);
        prev.width = rightEdge - prev.x;
        prev.y = Math.min(prev.y, run.y);
        prev.height = Math.max(prev.height, run.height);
        continue;
      }
    }
    merged.push({ ...run });
  }

  const vw = Math.max(1, viewport.width);
  const vh = Math.max(1, viewport.height);

  interface EnrichedSpan {
    span: DetectedTextSpan;
    run: RawGlyphRun;
    textRgb: [number, number, number];
  }
  const enriched: EnrichedSpan[] = [];

  for (let idx = 0; idx < merged.length; idx++) {
    if (idx > 0 && idx % 50 === 0) {
      await yieldToUiThread();
    }
    const run = merged[idx];
    const cssFontHeightRaw = run.fontSizePts * Math.max(0.1, viewport.scale);
    const sampled: CanvasSampleStats = ctx
      ? sampleColorsFromCanvas(
          ctx,
          dpr,
          run.x,
          run.y,
          run.width,
          run.height,
          run.baselineY,
          cssFontHeightRaw
        )
      : {
          bgColor: '#ffffff',
          textColor: '#231f20',
          textRgb: [35, 31, 32],
          inkRatio: 0.2,
          strokeRatio: 0.09,
          strokeEmRatio: 0.11,
          capHeightCss: null,
        };

    // Match Regular (400), Medium (500), or Bold (700) stroke weight faithfully via pixel stroke density
    let finalWeight: PdfFontWeight = run.fontWeight;
    let finalBold = run.isBold;
    if (
      !finalBold &&
      run.str.trim().length >= 2 &&
      run.width > run.height * 0.85
    ) {
      if (
        (sampled.strokeEmRatio >= 0.136 && sampled.inkRatio >= 0.14) ||
        (sampled.strokeRatio >= 0.115 && sampled.inkRatio >= 0.15) ||
        (sampled.strokeRatio >= 0.102 && sampled.inkRatio >= 0.22)
      ) {
        finalWeight = 700;
        finalBold = true;
      } else if (
        finalWeight === 400 &&
        ((sampled.strokeEmRatio >= 0.112 && sampled.inkRatio >= 0.195) ||
          (sampled.strokeRatio >= 0.096 && sampled.inkRatio >= 0.205))
      ) {
        finalWeight = 500;
      }
    }

    // Preserve the exact original PDF point size derived from transform[3]
    const calibratedPts = run.fontSizePts;

    const cssFontHeight = calibratedPts * Math.max(0.1, viewport.scale);
    const letterSpacingEm = estimateLetterSpacingEm(
      run.str,
      run.width,
      cssFontHeight,
      run.fontFamily,
      finalBold,
      finalWeight,
      viewport.scale,
      calibratedPts
    );
    const lineHeightRatio = Number(
      Math.max(1, Math.min(1.45, run.height / Math.max(1, cssFontHeight))).toFixed(2)
    );

    enriched.push({
      run,
      textRgb: sampled.textRgb,
      span: {
        id: `p${pageIndex}-span-${idx}`,
        pageIndex,
        str: run.str,
        nx: Math.max(0, run.x / vw),
        ny: Math.max(0, run.y / vh),
        nw: Math.min(1, run.width / vw),
        nh: Math.min(1, run.height / vh),
        fontSizePts: Number(calibratedPts.toFixed(2)),
        fontFamily: run.fontFamily,
        fontWeight: finalWeight,
        isBold: finalBold,
        isItalic: run.isItalic,
        textColor: sampled.textColor,
        bgColor: sampled.bgColor,
        baselineOffsetRatio: (run.baselineY - run.y) / Math.max(1, run.height),
        letterSpacingEm,
        lineHeightRatio,
      },
    });
  }

  // Same-line adjacent dark ink median refinement (eliminates harsh #000000 vs surrounding print ink)
  const output: DetectedTextSpan[] = [];
  for (let i = 0; i < enriched.length; i++) {
    const cur = enriched[i];
    const sameLineSamples: Array<[number, number, number]> = [];
    const curLen = Math.min(12, Math.max(1, cur.run.str.trim().length));
    for (let w = 0; w < Math.ceil(curLen * 0.5); w++) {
      sameLineSamples.push(cur.textRgb);
    }

    for (let j = 0; j < enriched.length; j++) {
      if (i === j) continue;
      const other = enriched[j];
      const sameBaseline =
        Math.abs(other.run.baselineY - cur.run.baselineY) <=
        Math.max(cur.run.height, other.run.height) * 0.35;
      const sameSize = Math.abs(other.run.fontSizePts - cur.run.fontSizePts) <= 2.0;
      const horizDist = Math.max(
        0,
        Math.max(
          other.run.x - (cur.run.x + cur.run.width),
          cur.run.x - (other.run.x + other.run.width)
        )
      );
      if (
        sameBaseline &&
        sameSize &&
        horizDist <= cur.run.height * 14 &&
        colorDistSq(cur.textRgb, other.textRgb) <= 46 * 46
      ) {
        const weight = Math.min(8, Math.max(1, Math.floor(other.run.str.trim().length / 2)));
        for (let k = 0; k < weight; k++) {
          sameLineSamples.push(other.textRgb);
        }
      }
    }

    const refinedRgb: [number, number, number] =
      sameLineSamples.length > 0
        ? [
            medianChannel(sameLineSamples.map((p) => p[0])),
            medianChannel(sameLineSamples.map((p) => p[1])),
            medianChannel(sameLineSamples.map((p) => p[2])),
          ]
        : hexToTuple(cur.span.textColor);

    output.push({
      ...cur.span,
      textColor: rgbToHex(refinedRgb[0], refinedRgb[1], refinedRgb[2]),
    });
  }

  return output;
}
