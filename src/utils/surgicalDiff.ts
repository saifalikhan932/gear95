import type { PdfFontWeight, PdfStandardFont } from '../types/pdf';
import {
  containsDevanagari,
  measureShapedTextWidthPts,
  resolveFontWeight,
} from './unicodePdfFonts';

export interface SurgicalDiffPlan {
  prefixLen: number;
  untouchedPrefix: string;
  oldTailText: string;
  newTailText: string;
  splitRatio: number;
}

/**
 * Shared text advance width helper in PDF points supporting Hindi/Devanagari and Latin
 * Regular (400), Medium (500), and Bold (700) weights consistently across preview & export.
 */
export function measureTextWidthPts(
  text: string,
  fontSizePts: number,
  family: PdfStandardFont,
  isBold: boolean,
  isItalic: boolean,
  fontWeight?: PdfFontWeight,
  letterSpacingEm = 0
): number {
  if (!text) return 0;
  if (containsDevanagari(text)) {
    return measureShapedTextWidthPts(
      text,
      fontSizePts,
      family,
      isBold,
      isItalic,
      letterSpacingEm,
      fontWeight
    );
  }
  if (typeof document === 'undefined') return text.length * fontSizePts * 0.52;
  const c = document.createElement('canvas');
  try {
    const ctx = c.getContext('2d');
    if (!ctx) return text.length * fontSizePts * 0.52;
    const scale = 4;
    const w = resolveFontWeight(isBold, fontWeight);
    const fam =
      family === 'times'
        ? 'Georgia, "Times New Roman", "Noto Serif", serif'
        : family === 'courier'
          ? '"Courier New", "Noto Sans Mono", monospace'
          : '"Noto Sans", Inter, Helvetica, Arial, sans-serif';
    ctx.font = `${isItalic ? 'italic ' : ''}${w} ${Math.max(8, fontSizePts * scale)}px ${fam}`;
    if ('letterSpacing' in ctx && letterSpacingEm) {
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
        `${letterSpacingEm}em`;
    }
    return ctx.measureText(text).width / scale;
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

export function computeSurgicalTextDiff(opts: {
  originalText: string;
  newText: string;
  fontSizePts: number;
  fontFamily: PdfStandardFont;
  fontWeight?: PdfFontWeight;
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
    fontWeight,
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

  const measureFn = (s: string) =>
    measureTextWidthPts(s, fontSizePts, fontFamily, isBold, isItalic, fontWeight);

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
        const refRowTop = Math.max(0, py - 3);
        const refRowBot = Math.min(ch - 1, py + ph + 2);
        const topBuf = ctx.getImageData(px, refRowTop, pw, 1).data;
        const botBuf = ctx.getImageData(px, refRowBot, pw, 1).data;
        const data = ctx.getImageData(px, py, pw, ph).data;

        const targetCol = Math.round(splitRatio * pw);
        const searchRad = Math.max(6, Math.round(ph * 0.75));
        const cStart = Math.max(2, targetCol - searchRad);
        const cEnd = Math.min(pw - 2, targetCol + searchRad);
        const yStart = Math.max(1, Math.floor(ph * 0.08));
        const yEnd = Math.min(ph - 1, Math.ceil(ph * 0.92));

        // Build clean local background reference strictly from vertical bands above/below gutter
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let rCnt = 0;
        for (let col = cStart; col <= cEnd; col++) {
          const i4 = col * 4;
          rSum += topBuf[i4] + botBuf[i4];
          gSum += topBuf[i4 + 1] + botBuf[i4 + 1];
          bSum += topBuf[i4 + 2] + botBuf[i4 + 2];
          rCnt += 2;
        }
        const rRef = rCnt > 0 ? rSum / rCnt : 255;
        const gRef = rCnt > 0 ? gSum / rCnt : 255;
        const bRef = rCnt > 0 ? bSum / rCnt : 255;

        const colInkScores: Array<{ col: number; ink: number }> = [];
        for (let col = cStart; col <= cEnd; col++) {
          let colInk = 0;
          for (let row = yStart; row < yEnd; row++) {
            const idx = (row * pw + col) * 4;
            const dr = data[idx] - rRef;
            const dg = data[idx + 1] - gRef;
            const db = data[idx + 2] - bRef;
            const dSq = dr * dr + dg * dg + db * db;
            if (dSq > 30 * 30) {
              colInk++;
            }
          }
          colInkScores.push({ col, ink: colInk });
        }

        // Find contiguous zero-ink whitespace gutter run closest to targetCol and bias right half
        // so preceding punctuation (e.g. ":") is 100% protected when padLeft = 0px
        let bestZeroCenter = -1;
        let bestZeroDist = Infinity;
        let idx = 0;
        while (idx < colInkScores.length) {
          if (colInkScores[idx].ink === 0) {
            let end = idx;
            while (end + 1 < colInkScores.length && colInkScores[end + 1].ink === 0) {
              end++;
            }
            const chosenCol = Math.min(
              colInkScores[end].col,
              Math.max(colInkScores[idx].col, Math.round(colInkScores[idx].col + (colInkScores[end].col - colInkScores[idx].col) * 0.6))
            );
            const dist = Math.abs(chosenCol - targetCol);
            if (dist < bestZeroDist) {
              bestZeroDist = dist;
              bestZeroCenter = chosenCol;
            }
            idx = end + 1;
          } else {
            idx++;
          }
        }

        if (bestZeroCenter >= 0) {
          splitRatio = Math.max(0.02, Math.min(0.95, bestZeroCenter / pw));
        } else {
          let bestCol = targetCol;
          let bestInkScore = Infinity;
          let bestDist = Infinity;
          for (const entry of colInkScores) {
            const distFromTarget = Math.abs(entry.col - targetCol);
            if (
              entry.ink < bestInkScore ||
              (entry.ink === bestInkScore && distFromTarget < bestDist)
            ) {
              bestInkScore = entry.ink;
              bestCol = entry.col;
              bestDist = distFromTarget;
            }
          }
          if (bestInkScore <= 2) {
            splitRatio = Math.max(0.02, Math.min(0.95, bestCol / pw));
          }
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
