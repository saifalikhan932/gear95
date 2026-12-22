import * as pdfjsLib from 'pdfjs-dist';
import type { DetectedTextSpan, PdfStandardFont } from '../types/pdf';
import { yieldToUiThread } from './safeImageRuntime';

interface RawGlyphRun {
  str: string;
  x: number; // CSS px in viewport
  y: number; // Top CSS px in viewport
  width: number; // CSS px
  height: number; // CSS px
  baselineY: number; // CSS px
  fontSizePts: number;
  fontFamily: PdfStandardFont;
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

/**
 * Multi-point surrounding background color sampler:
 * Reads 4 exterior bands (top, bottom, left endcap, right endcap separated by 2px from ink)
 * so anti-aliased glyph halos and nearby table grid lines never contaminate paper/card tints,
 * then extracts dominant ink color from interior pixels.
 */
export function sampleColorsFromCanvas(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  cssX: number,
  cssY: number,
  cssW: number,
  cssH: number
): { bgColor: string; textColor: string; inkRatio: number } {
  const canvasW = ctx.canvas.width;
  const canvasH = ctx.canvas.height;

  const px = Math.max(0, Math.floor(cssX * dpr));
  const py = Math.max(0, Math.floor(cssY * dpr));
  const pw = Math.max(1, Math.floor(cssW * dpr));
  const ph = Math.max(1, Math.floor(cssH * dpr));

  const outerPad = Math.max(4, Math.round(5 * dpr));
  const haloGap = Math.max(1, Math.round(1.5 * dpr));
  const rx = Math.max(0, px - outerPad);
  const ry = Math.max(0, py - outerPad);
  const rw = Math.min(canvasW - rx, pw + outerPad * 2);
  const rh = Math.min(canvasH - ry, ph + outerPad * 2);

  if (rw <= 0 || rh <= 0) {
    return { bgColor: '#ffffff', textColor: '#0f172a', inkRatio: 0.2 };
  }

  const imgData = ctx.getImageData(rx, ry, rw, rh).data;

  // 4-band exterior sampling (skip haloGap adjacent to glyph edge to keep pure surface tint)
  const bgPixels: Array<[number, number, number]> = [];
  const innerLeft = px - rx;
  const innerTop = py - ry;
  const innerRight = innerLeft + pw;
  const innerBottom = innerTop + ph;

  for (let row = 0; row < rh; row++) {
    for (let col = 0; col < rw; col++) {
      const outsideHaloTop = row < innerTop - haloGap;
      const outsideHaloBottom = row >= innerBottom + haloGap;
      const outsideHaloLeft = col < innerLeft - haloGap;
      const outsideHaloRight = col >= innerRight + haloGap;
      const inOuterRing =
        outsideHaloTop || outsideHaloBottom || outsideHaloLeft || outsideHaloRight;
      if (inOuterRing) {
        const idx = (row * rw + col) * 4;
        bgPixels.push([imgData[idx], imgData[idx + 1], imgData[idx + 2]]);
      }
    }
  }

  const rawBg = dominantBackgroundRgb(
    bgPixels.length >= 6
      ? bgPixels
      : [[255, 255, 255]]
  );
  // Refine bgRgb using only exterior samples close to dominant cluster (eliminates nearby borders)
  const cleanBgCluster = bgPixels.filter((p) => colorDistSq(p, rawBg) < 900);
  const bgRgb: [number, number, number] =
    cleanBgCluster.length > 0
      ? [
          medianChannel(cleanBgCluster.map((p) => p[0])),
          medianChannel(cleanBgCluster.map((p) => p[1])),
          medianChannel(cleanBgCluster.map((p) => p[2])),
        ]
      : rawBg;

  // Sample interior pixels with highest contrast against bgRgb for crisp original ink matching
  const bestPixels: Array<{ dist: number; rgb: [number, number, number] }> = [];
  const step = Math.max(1, Math.floor((pw * ph) / 1400));
  let counter = 0;
  let totalSampled = 0;
  for (let row = Math.max(0, innerTop); row < Math.min(rh, innerBottom); row++) {
    for (let col = Math.max(0, innerLeft); col < Math.min(rw, innerRight); col++) {
      if (counter++ % step !== 0) continue;
      totalSampled++;
      const idx = (row * rw + col) * 4;
      const pxRgb: [number, number, number] = [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
      const dist = colorDistSq(pxRgb, bgRgb);
      if (dist > 600) {
        bestPixels.push({ dist, rgb: pxRgb });
      }
    }
  }

  let textRgb: [number, number, number] =
    bgRgb[0] + bgRgb[1] + bgRgb[2] < 380 ? [255, 255, 255] : [17, 24, 39];

  if (bestPixels.length > 0) {
    bestPixels.sort((a, b) => b.dist - a.dist);
    const strongPixels = bestPixels.filter((p) => p.dist > 1600);
    const pool = strongPixels.length >= 4 ? strongPixels : bestPixels;
    const topSlice = pool.slice(0, Math.max(1, Math.ceil(pool.length * 0.18)));
    textRgb = [
      medianChannel(topSlice.map((p) => p.rgb[0])),
      medianChannel(topSlice.map((p) => p.rgb[1])),
      medianChannel(topSlice.map((p) => p.rgb[2])),
    ];
  }

  return {
    bgColor: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
    textColor: rgbToHex(textRgb[0], textRgb[1], textRgb[2]),
    inkRatio: totalSampled > 0 ? bestPixels.length / totalSampled : 0.2,
  };
}

function classifyFont(
  fontName: string,
  styleFontFamily?: string,
  skewX = 0,
  commonFontName?: string
): { fontFamily: PdfStandardFont; isBold: boolean; isItalic: boolean } {
  const combined = `${fontName} ${commonFontName || ''} ${styleFontFamily || ''}`.toLowerCase();
  const isBold = /bold|black|heavy|semibold|demi|medi|\bw?600\b|\bw?700\b|\bw?800\b|\bw?900\b/.test(
    combined
  );
  const isItalic =
    /italic|oblique|slant/.test(combined) || Math.abs(skewX) > 0.1;

  let fontFamily: PdfStandardFont = 'helvetica';
  if (/courier|mono|consolas|menlo|code|fira|jetbrains|monospace/.test(combined)) {
    fontFamily = 'courier';
  } else if (
    /times|serif|georgia|garamond|cambria|palatino|baskerville|minion|charter|book|tinos/.test(
      combined
    )
  ) {
    fontFamily = 'times';
  }

  return { fontFamily, isBold, isItalic };
}

function containsIndicOrCombining(str: string): boolean {
  return /[\u0900-\u0D7F\u0300-\u036F\u200C\u200D]/.test(str);
}

function estimateLetterSpacingEm(
  str: string,
  cssWidth: number,
  cssFontHeight: number,
  fontFamily: PdfStandardFont,
  isBold = false
): number {
  if (containsIndicOrCombining(str)) return 0;
  const cleanLen = str.trim().length;
  if (cleanLen <= 1 || cssFontHeight <= 0) return 0;
  const baseAdvanceRatio = fontFamily === 'courier' ? 0.6 : fontFamily === 'times' ? 0.48 : 0.52;
  const avgAdvanceRatio = baseAdvanceRatio + (isBold ? 0.035 : 0);
  const expectedWidth = cleanLen * cssFontHeight * avgAdvanceRatio;
  const rawEm = (cssWidth - expectedWidth) / ((cleanLen - 1) * cssFontHeight);
  if (Math.abs(rawEm) < 0.015) return 0;
  return Number(Math.max(-0.03, Math.min(0.16, rawEm)).toFixed(3));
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

    // Multiply page viewport transform with item transform
    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    // Font height in CSS px from the vertical scale vector (tx[2], tx[3]) or (tx[0], tx[1])
    const cssFontHeight = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 12;
    const fontSizePts = cssFontHeight / Math.max(0.1, viewport.scale);

    const baselineX = tx[4];
    const baselineY = tx[5];
    const style = textContent.styles?.[item.fontName];
    let commonFontName = '';
    try {
      if (item.fontName && page.commonObjs.has(item.fontName)) {
        const obj = page.commonObjs.get(item.fontName) as { name?: string } | undefined;
        commonFontName = obj?.name || '';
      }
    } catch {
      // ignore unavailable font metadata
    }
    const styleAscent = (style as { ascent?: number } | undefined)?.ascent;
    const ascentRatio =
      typeof styleAscent === 'number' && styleAscent > 0.55 && styleAscent < 1.08
        ? styleAscent
        : 0.85;
    const rawCssW = (item.width || 0) * viewport.scale;
    const cssW = Math.max(4, rawCssW > 1 ? rawCssW : cssFontHeight * str.length * 0.52);
    // Tightly bound box to glyph metrics so nearby table grid lines remain untouched
    const cssH = Math.max(6, cssFontHeight * 1.08);
    const topY = baselineY - cssFontHeight * ascentRatio;

    const skewRatio = tx[2] / Math.max(1, cssFontHeight);
    const { fontFamily, isBold, isItalic } = classifyFont(
      item.fontName || '',
      style?.fontFamily,
      skewRatio,
      commonFontName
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
      isBold,
      isItalic,
    });
  }

  // Sort top-to-bottom, left-to-right, and merge adjacent glyph runs/words on the same line
  runs.sort((a, b) => {
    if (Math.abs(a.baselineY - b.baselineY) <= Math.max(a.height, b.height) * 0.35) {
      return a.x - b.x;
    }
    return a.baselineY - b.baselineY;
  });

  const merged: RawGlyphRun[] = [];
  for (const run of runs) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const sameLine = Math.abs(prev.baselineY - run.baselineY) <= Math.max(prev.height, run.height) * 0.35;
      const similarSize = Math.abs(prev.fontSizePts - run.fontSizePts) <= 1.6;
      const sameStyle =
        prev.fontFamily === run.fontFamily &&
        prev.isBold === run.isBold &&
        prev.isItalic === run.isItalic;
      const gap = run.x - (prev.x + prev.width);
      // Merge intra-word kerning splits (even slightly negative kerning or fallback glyph font switches)
      // plus same-line words within normal space width without bridging across table columns
      const maxWordGap = prev.height * 1.2;
      const minNegKerning = -Math.max(4, prev.height * 0.45);
      const isTightContinuation = gap >= minNegKerning && gap <= prev.height * 0.14;

      if (sameLine && similarSize && gap >= minNegKerning && (sameStyle ? gap <= maxWordGap : isTightContinuation)) {
        const indicRun = containsIndicOrCombining(prev.str) || containsIndicOrCombining(run.str);
        const spaceGapThresh = indicRun ? prev.height * 0.3 : prev.height * 0.16;
        const needsSpace =
          gap > spaceGapThresh && !prev.str.endsWith(' ') && !run.str.startsWith(' ');
        prev.str = prev.str + (needsSpace ? ' ' : '') + run.str;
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

  const output: DetectedTextSpan[] = [];
  for (let idx = 0; idx < merged.length; idx++) {
    if (idx > 0 && idx % 50 === 0) {
      await yieldToUiThread();
    }
    const run = merged[idx];
    const colors = ctx
      ? sampleColorsFromCanvas(ctx, dpr, run.x, run.y, run.width, run.height)
      : { bgColor: '#ffffff', textColor: '#0f172a' };

    const cssFontHeight = run.fontSizePts * Math.max(0.1, viewport.scale);
    const letterSpacingEm = estimateLetterSpacingEm(
      run.str,
      run.width,
      cssFontHeight,
      run.fontFamily,
      run.isBold
    );
    const lineHeightRatio = Number(
      Math.max(1, Math.min(1.45, run.height / Math.max(1, cssFontHeight))).toFixed(2)
    );

    output.push({
      id: `p${pageIndex}-span-${idx}`,
      pageIndex,
      str: run.str,
      nx: Math.max(0, run.x / vw),
      ny: Math.max(0, run.y / vh),
      nw: Math.min(1, run.width / vw),
      nh: Math.min(1, run.height / vh),
      fontSizePts: Number(run.fontSizePts.toFixed(1)),
      fontFamily: run.fontFamily,
      isBold: run.isBold,
      isItalic: run.isItalic,
      textColor: colors.textColor,
      bgColor: colors.bgColor,
      baselineOffsetRatio: (run.baselineY - run.y) / Math.max(1, run.height),
      letterSpacingEm,
      lineHeightRatio,
    });
  }
  return output;
}
