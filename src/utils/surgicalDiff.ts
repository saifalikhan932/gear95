import type { PdfStandardFont } from '../types/pdf';
import { containsDevanagari, measureShapedTextWidthPts } from './unicodePdfFonts';

export interface SurgicalDiffPlan {
  prefixLen: number;
  untouchedPrefix: string;
  oldTailText: string;
  newTailText: string;
  splitRatio: number;
}

function measureSimpleLatinPts(
  text: string,
  fontSizePts: number,
  family: PdfStandardFont,
  isBold: boolean,
  isItalic: boolean
): number {
  if (!text) return 0;
  if (typeof document === 'undefined') return text.length * fontSizePts * 0.52;
  const c = document.createElement('canvas');
  try {
    const ctx = c.getContext('2d');
    if (!ctx) return text.length * fontSizePts * 0.52;
    const scale = 4;
    const fam =
      family === 'times'
        ? 'Georgia, "Times New Roman", serif'
        : family === 'courier'
          ? '"Courier New", monospace'
          : 'Inter, Helvetica, Arial, sans-serif';
    ctx.font = `${isItalic ? 'italic ' : ''}${isBold ? '700' : '400'} ${Math.max(
      8,
      fontSizePts * scale
    )}px ${fam}`;
    return ctx.measureText(text).width / scale;
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

/**
 * Computes a word/separator-aligned sub-string surgical diff so untouched leading Hindi or English
 * text (e.g., "जन्म तिथि: " or "Name: ") remains 100% pixel-identical on the original PDF,
 * while ONLY the changed substring gets texture-erased and redrawn.
 */
export function computeSurgicalTextDiff(opts: {
  originalText: string;
  newText: string;
  fontSizePts: number;
  fontFamily: PdfStandardFont;
  isBold: boolean;
  isItalic: boolean;
  srcCanvas?: HTMLCanvasElement | null;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}): SurgicalDiffPlan {
  const {
    originalText,
    newText,
    fontSizePts,
    fontFamily,
    isBold,
    isItalic,
    srcCanvas,
    nx,
    ny,
    nw,
    nh,
  } = opts;

  if (!originalText || !newText || originalText === newText) {
    return {
      prefixLen: 0,
      untouchedPrefix: '',
      oldTailText: originalText,
      newTailText: newText,
      splitRatio: 0,
    };
  }

  // Find longest matching prefix without splitting surrogate pairs
  let rawPrefix = 0;
  const maxCheck = Math.min(originalText.length, newText.length);
  while (rawPrefix < maxCheck && originalText[rawPrefix] === newText[rawPrefix]) {
    rawPrefix++;
  }

  if (rawPrefix === 0) {
    return {
      prefixLen: 0,
      untouchedPrefix: '',
      oldTailText: originalText,
      newTailText: newText,
      splitRatio: 0,
    };
  }

  // Snap cleanly to whitespace or punctuation delimiter boundary so Devanagari ligatures
  // and adjacent kerning glyphs never get sliced mid-syllable.
  let safePrefix = 0;
  const matchedSlice = originalText.slice(0, rawPrefix);
  const sepMatches = matchedSlice.match(/^(.*[\s:/|,\-—–])/);
  if (sepMatches && sepMatches[1].length >= 2) {
    safePrefix = sepMatches[1].length;
  } else if (rawPrefix === originalText.length && newText.length > originalText.length) {
    // Pure suffix append cleanly preserves the entire untouched original prefix
    safePrefix = rawPrefix;
  }

  if (safePrefix === 0 || safePrefix > originalText.length) {
    return {
      prefixLen: 0,
      untouchedPrefix: '',
      oldTailText: originalText,
      newTailText: newText,
      splitRatio: 0,
    };
  }

  // Measure proportional X advance of untouchedPrefix vs originalText
  const untouchedPrefix = originalText.slice(0, safePrefix);
  const oldTailText = originalText.slice(safePrefix);
  const newTailText = newText.slice(safePrefix);

  const measureFn = containsDevanagari(originalText)
    ? (s: string) => measureShapedTextWidthPts(s, fontSizePts, fontFamily, isBold, isItalic)
    : (s: string) => measureSimpleLatinPts(s, fontSizePts, fontFamily, isBold, isItalic);

  const totalW = Math.max(1, measureFn(originalText));
  const prefW = measureFn(untouchedPrefix);
  let splitRatio = Math.max(0.02, Math.min(0.95, prefW / totalW));

  // Refine splitRatio cleanly to the nearest zero-ink pixel gutter column inside srcCanvas
  if (srcCanvas && srcCanvas.width > 16 && srcCanvas.height > 16 && safePrefix < originalText.length) {
    const cw = srcCanvas.width;
    const ch = srcCanvas.height;
    const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      const px = Math.max(0, Math.min(cw - 1, Math.floor(nx * cw)));
      const py = Math.max(0, Math.min(ch - 1, Math.floor(ny * ch)));
      const pw = Math.max(4, Math.min(cw - px, Math.ceil(nw * cw)));
      const ph = Math.max(4, Math.min(ch - py, Math.ceil(nh * ch)));

      try {
        const data = ctx.getImageData(px, py, pw, ph).data;
        // Sample exterior top corners of patch as background surface reference
        const refSamples = [
          0,
          (pw - 1) * 4,
          ((ph - 1) * pw) * 4,
          ((ph - 1) * pw + (pw - 1)) * 4,
        ];
        let rRef = 0;
        let gRef = 0;
        let bRef = 0;
        for (const off of refSamples) {
          rRef += data[off];
          gRef += data[off + 1];
          bRef += data[off + 2];
        }
        rRef /= 4;
        gRef /= 4;
        bRef /= 4;

        const targetCol = Math.round(splitRatio * pw);
        const searchRad = Math.max(6, Math.round(ph * 0.75));
        const cStart = Math.max(2, targetCol - searchRad);
        const cEnd = Math.min(pw - 2, targetCol + searchRad);
        const yStart = Math.max(1, Math.floor(ph * 0.16));
        const yEnd = Math.min(ph - 1, Math.ceil(ph * 0.84));

        let bestCol = targetCol;
        let bestInkScore = Infinity;
        let bestDist = Infinity;

        for (let col = cStart; col <= cEnd; col++) {
          let colInk = 0;
          for (let row = yStart; row < yEnd; row++) {
            const idx = (row * pw + col) * 4;
            const dr = data[idx] - rRef;
            const dg = data[idx + 1] - gRef;
            const db = data[idx + 2] - bRef;
            const dSq = dr * dr + dg * dg + db * db;
            if (dSq > 34 * 34) {
              colInk++;
            }
          }
          const distFromTarget = Math.abs(col - targetCol);
          if (colInk < bestInkScore || (colInk === bestInkScore && distFromTarget < bestDist)) {
            bestInkScore = colInk;
            bestCol = col;
            bestDist = distFromTarget;
          }
        }

        if (bestInkScore <= 1) {
          splitRatio = Math.max(0.02, Math.min(0.95, bestCol / pw));
        }
      } catch {
        // fallback cleanly to proportional width ratio
      }
    }
  }

  return {
    prefixLen: safePrefix,
    untouchedPrefix,
    oldTailText,
    newTailText,
    splitRatio,
  };
}
