import 'regenerator-runtime/runtime';
import fontkit from '@pdf-lib/fontkit';
import {
  TextRenderingMode,
  setCharacterSpacing,
  setLineWidth,
  setStrokingColor,
  setTextRenderingMode,
  type PDFDocument,
  type PDFFont,
  type PDFPage,
  type RGB,
  type Rotation,
} from 'pdf-lib';
import type { PdfFontWeight, PdfStandardFont } from '../types/pdf';
import { releaseCanvasMemory } from './pdfCanvasCore';

export type UnicodeFontKey =
  | 'devanagari-regular'
  | 'devanagari-bold'
  | 'sans-regular'
  | 'sans-medium'
  | 'sans-bold'
  | 'serif-regular'
  | 'serif-medium'
  | 'serif-bold'
  | 'mono-regular'
  | 'mono-bold';

interface FontSourceSpec {
  localPath: string;
  cdnFallback: string;
  fallbackKey?: UnicodeFontKey;
}

const FONT_SPECS: Record<UnicodeFontKey, FontSourceSpec> = {
  'devanagari-regular': {
    localPath: './fonts/NotoSansDevanagari-Regular.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSansDevanagari/googlefonts/ttf/NotoSansDevanagari-Regular.ttf',
  },
  'devanagari-bold': {
    localPath: './fonts/NotoSansDevanagari-Bold.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSansDevanagari/googlefonts/ttf/NotoSansDevanagari-Bold.ttf',
    fallbackKey: 'devanagari-regular',
  },
  'sans-regular': {
    localPath: './fonts/NotoSans-Regular.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSans/googlefonts/ttf/NotoSans-Regular.ttf',
  },
  'sans-medium': {
    localPath: './fonts/NotoSans-Medium.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSans/googlefonts/ttf/NotoSans-Medium.ttf',
    fallbackKey: 'sans-regular',
  },
  'sans-bold': {
    localPath: './fonts/NotoSans-Bold.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSans/googlefonts/ttf/NotoSans-Bold.ttf',
    fallbackKey: 'sans-regular',
  },
  'serif-regular': {
    localPath: './fonts/NotoSerif-Regular.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSerif/googlefonts/ttf/NotoSerif-Regular.ttf',
  },
  'serif-medium': {
    localPath: '',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSerif/googlefonts/ttf/NotoSerif-Medium.ttf',
    fallbackKey: 'serif-regular',
  },
  'serif-bold': {
    localPath: './fonts/NotoSerif-Bold.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSerif/googlefonts/ttf/NotoSerif-Bold.ttf',
    fallbackKey: 'serif-regular',
  },
  'mono-regular': {
    localPath: './fonts/NotoSansMono-Regular.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSansMono/googlefonts/ttf/NotoSansMono-Regular.ttf',
  },
  'mono-bold': {
    localPath: '',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSansMono/googlefonts/ttf/NotoSansMono-Bold.ttf',
    fallbackKey: 'mono-regular',
  },
};

const fontBytesCache = new Map<UnicodeFontKey, Uint8Array>();
const fontFallbackFlags = new Map<UnicodeFontKey, boolean>();
const fontFetchPromises = new Map<UnicodeFontKey, Promise<Uint8Array | null>>();
const registeredDocs = new WeakSet<PDFDocument>();

export interface EmbeddedUnicodeFont {
  key: UnicodeFontKey;
  font: PDFFont;
  charset: Set<number>;
  isFallbackWeight: boolean;
}

export type DocUnicodeFontSet = Partial<Record<UnicodeFontKey, EmbeddedUnicodeFont>>;

/**
 * Returns true if text contains any character outside Windows-1252 (e.g. Hindi Devanagari,
 * Indian Rupee symbol ₹, emojis, smart Unicode glyphs, etc.).
 */
export function containsNonWinAnsi(text: string): boolean {
  if (!text) return false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 10 || code === 13 || code === 9) continue;
    if (code < 0x20 || (code > 0x7e && code < 0xa0) || code > 0xff) {
      return true;
    }
  }
  return false;
}

export function isDevanagariCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0900 && cp <= 0x097f) ||
    (cp >= 0xa8e0 && cp <= 0xa8ff) ||
    (cp >= 0x1cd0 && cp <= 0x1cff) ||
    cp === 0x200c ||
    cp === 0x200d
  );
}

export function containsDevanagari(text: string): boolean {
  if (!text) return false;
  for (let i = 0; i < text.length; i++) {
    const cp = text.codePointAt(i) ?? 0;
    if (isDevanagariCodePoint(cp)) return true;
    if (cp > 0xffff) i++;
  }
  return false;
}

let devanagariFontLoadPromise: Promise<void> | null = null;
let latinFontLoadPromise: Promise<void> | null = null;

/**
 * Registers bundled offline Noto Sans Devanagari fonts in document.fonts via FontFace API
 * so both inline browser text editing and 600-DPI HarfBuzz Canvas shaping render crisp Hindi glyphs.
 */
export async function ensureBrowserDevanagariFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined' || !document.fonts) {
    return;
  }
  if (devanagariFontLoadPromise) return devanagariFontLoadPromise;

  devanagariFontLoadPromise = (async () => {
    const variants: Array<{ key: UnicodeFontKey; family: string; weight: string }> = [
      { key: 'devanagari-regular', family: 'Noto Sans Devanagari', weight: '400' },
      { key: 'devanagari-bold', family: 'Noto Sans Devanagari', weight: '700' },
    ];
    await Promise.all(
      variants.map(async ({ key, family, weight }) => {
        try {
          const bytes = await getCachedUnicodeFontBytes(key);
          if (!bytes) return;
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const face = new FontFace(family, copy.buffer, {
            weight,
            style: 'normal',
          });
          const loaded = await face.load();
          document.fonts.add(loaded);
        } catch {
          // Graceful fallback to OS Indic fonts if unavailable
        }
      })
    );
  })();

  return devanagariFontLoadPromise;
}

/**
 * Also registers bundled NotoSans/NotoSerif/NotoSansMono (including Medium 500 when available)
 * so preview and high-DPI canvas shaping use genuine print-grade stroke weights offline & online.
 */
export async function ensureBrowserPdfFontsLoaded(): Promise<void> {
  await ensureBrowserDevanagariFontsLoaded();
  if (typeof document === 'undefined' || typeof FontFace === 'undefined' || !document.fonts) {
    return;
  }
  if (latinFontLoadPromise) return latinFontLoadPromise;

  latinFontLoadPromise = (async () => {
    const variants: Array<{ key: UnicodeFontKey; family: string; weight: string }> = [
      { key: 'sans-regular', family: 'Noto Sans', weight: '400' },
      { key: 'sans-medium', family: 'Noto Sans', weight: '500' },
      { key: 'sans-bold', family: 'Noto Sans', weight: '700' },
      { key: 'serif-regular', family: 'Noto Serif', weight: '400' },
      { key: 'serif-bold', family: 'Noto Serif', weight: '700' },
      { key: 'mono-regular', family: 'Noto Sans Mono', weight: '400' },
    ];
    await Promise.all(
      variants.map(async ({ key, family, weight }) => {
        try {
          const spec = FONT_SPECS[key];
          if (!spec) return;
          let bytes = await fetchFontBytes(spec.localPath);
          if (!bytes && spec.cdnFallback) {
            bytes = await fetchFontBytes(spec.cdnFallback);
          }
          if (!bytes) return;
          fontBytesCache.set(key, bytes);
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const face = new FontFace(family, copy.buffer, {
            weight,
            style: 'normal',
          });
          const loaded = await face.load();
          document.fonts.add(loaded);
        } catch {
          // graceful system fallback
        }
      })
    );
  })();

  return latinFontLoadPromise;
}

export function resolveFontWeight(isBold = false, fontWeight?: PdfFontWeight): PdfFontWeight {
  if (fontWeight === 400 || fontWeight === 500 || fontWeight === 700) {
    return fontWeight;
  }
  return isBold ? 700 : 400;
}

function buildCanvasFontSpec(
  fontPx: number,
  family: PdfStandardFont = 'helvetica',
  isBold = false,
  isItalic = false,
  fontWeight?: PdfFontWeight
): string {
  const w = resolveFontWeight(isBold, fontWeight);
  const familyList =
    family === 'times'
      ? 'Georgia, "Times New Roman", "Noto Serif", "Noto Sans Devanagari", "Nirmala UI", "Mangal", serif'
      : family === 'courier'
        ? '"Courier New", "Noto Sans Mono", "Noto Sans Devanagari", monospace'
        : '"Noto Sans", Inter, Helvetica, Arial, "Noto Sans Devanagari", "Nirmala UI", "Mangal", sans-serif';
  return `${isItalic ? 'italic ' : ''}${w} ${fontPx}px ${familyList}`;
}

const capRatioCache = new Map<string, number>();

/**
 * Returns empirical CapHeight / Em ratio of our target rendering font so detected PDF spans
 * can be size-calibrated to exact physical cap-height on custom Aadhaar / Voter ID fonts.
 */
export function getTargetFontCapHeightRatio(
  family: PdfStandardFont = 'helvetica',
  isBold = false,
  fontWeight?: PdfFontWeight
): number {
  const w = resolveFontWeight(isBold, fontWeight);
  const key = `${family}|${w}`;
  const cached = capRatioCache.get(key);
  if (cached !== undefined) return cached;

  const defaultRatio = family === 'times' ? 0.662 : family === 'courier' ? 0.58 : 0.714;
  if (typeof document === 'undefined') return defaultRatio;

  const c = document.createElement('canvas');
  try {
    const ctx = c.getContext('2d');
    if (!ctx) return defaultRatio;
    ctx.font = buildCanvasFontSpec(100, family, isBold, false, w);
    const m = ctx.measureText('H5E2Z');
    const ratio =
      typeof m.actualBoundingBoxAscent === 'number' && m.actualBoundingBoxAscent > 45
        ? Math.max(0.52, Math.min(0.84, m.actualBoundingBoxAscent / 100))
        : defaultRatio;
    capRatioCache.set(key, ratio);
    return ratio;
  } finally {
    releaseCanvasMemory(c);
  }
}

export function measureShapedTextWidthPts(
  text: string,
  fontSizePts: number,
  family: PdfStandardFont = 'helvetica',
  isBold = false,
  isItalic = false,
  letterSpacingEm = 0,
  fontWeight?: PdfFontWeight
): number {
  if (typeof document === 'undefined') {
    return text.length * fontSizePts * 0.54;
  }
  const canvas = document.createElement('canvas');
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return text.length * fontSizePts * 0.54;
    const scale = 4;
    const pxSize = Math.max(8, fontSizePts * scale);
    ctx.font = buildCanvasFontSpec(pxSize, family, isBold, isItalic, fontWeight);
    if ('letterSpacing' in ctx && letterSpacingEm) {
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${letterSpacingEm}em`;
    }
    const m = ctx.measureText(text);
    const widthPx = Math.max(
      m.width,
      (m.actualBoundingBoxRight ?? 0) + (m.actualBoundingBoxLeft ?? 0)
    );
    return widthPx / scale;
  } finally {
    releaseCanvasMemory(canvas);
  }
}

async function fetchFontBytes(url: string): Promise<Uint8Array | null> {
  if (!url) return null;
  const candidates = [url];
  if (url.startsWith('./')) {
    candidates.push('/' + url.slice(2));
  }
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, { cache: 'force-cache' });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 1000) {
        return new Uint8Array(buf);
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function getCachedUnicodeFontBytes(
  key: UnicodeFontKey
): Promise<Uint8Array | null> {
  const existing = fontBytesCache.get(key);
  if (existing) return existing;

  const inflight = fontFetchPromises.get(key);
  if (inflight) return inflight;

  const loader = (async (): Promise<Uint8Array | null> => {
    const spec = FONT_SPECS[key];
    let isFallback = false;
    let bytes = await fetchFontBytes(spec.localPath);
    if (!bytes && spec.cdnFallback) {
      bytes = await fetchFontBytes(spec.cdnFallback);
    }
    if (!bytes && spec.fallbackKey) {
      isFallback = true;
      bytes = await getCachedUnicodeFontBytes(spec.fallbackKey);
    }
    if (bytes) {
      fontBytesCache.set(key, bytes);
      fontFallbackFlags.set(key, isFallback);
    }
    return bytes;
  })();

  fontFetchPromises.set(key, loader);
  try {
    return await loader;
  } finally {
    fontFetchPromises.delete(key);
  }
}

export function resolveLatinUnicodeFontKey(
  family: PdfStandardFont = 'helvetica',
  isBold = false,
  fontWeight?: PdfFontWeight
): UnicodeFontKey {
  const w = resolveFontWeight(isBold, fontWeight);
  if (family === 'times') {
    if (w === 700) return 'serif-bold';
    if (w === 500) return 'serif-medium';
    return 'serif-regular';
  }
  if (family === 'courier') return w === 700 ? 'mono-bold' : 'mono-regular';
  if (w === 700) return 'sans-bold';
  if (w === 500) return 'sans-medium';
  return 'sans-regular';
}

export function resolveDevanagariFontKey(
  isBold = false,
  fontWeight?: PdfFontWeight
): UnicodeFontKey {
  return resolveFontWeight(isBold, fontWeight) === 700
    ? 'devanagari-bold'
    : 'devanagari-regular';
}

export async function loadUnicodeFontsForDoc(
  doc: PDFDocument,
  keys: UnicodeFontKey[]
): Promise<DocUnicodeFontSet> {
  const unique = Array.from(new Set(keys));
  const out: DocUnicodeFontSet = {};
  if (unique.length === 0) return out;

  if (!registeredDocs.has(doc)) {
    doc.registerFontkit(fontkit);
    registeredDocs.add(doc);
  }

  const byteEntries = await Promise.all(
    unique.map(async (k) => ({ key: k, bytes: await getCachedUnicodeFontBytes(k) }))
  );

  // Deduplicate identical cached font byte buffers (e.g. offline fallback from bold -> regular)
  const embeddedByBytesRef = new Map<Uint8Array, { font: PDFFont; charset: Set<number> }>();

  for (const { key, bytes } of byteEntries) {
    if (!bytes) continue;
    try {
      let cachedEmbed = embeddedByBytesRef.get(bytes);
      if (!cachedEmbed) {
        const font = await doc.embedFont(bytes, { subset: true });
        const charset = new Set<number>(font.getCharacterSet());
        cachedEmbed = { font, charset };
        embeddedByBytesRef.set(bytes, cachedEmbed);
      }
      out[key] = {
        key,
        font: cachedEmbed.font,
        charset: cachedEmbed.charset,
        isFallbackWeight: Boolean(fontFallbackFlags.get(key)),
      };
    } catch {
      // ignore failed optional variant and rely on base fallback
    }
  }
  return out;
}

interface TextSegment {
  text: string;
  entry: EmbeddedUnicodeFont;
}

function segmentTextByFont(
  line: string,
  primaryLatinKey: UnicodeFontKey,
  devanagariKey: UnicodeFontKey,
  unicodeFonts: DocUnicodeFontSet
): TextSegment[] {
  const latinPrimary =
    unicodeFonts[primaryLatinKey] ||
    unicodeFonts['sans-regular'] ||
    unicodeFonts['serif-regular'] ||
    unicodeFonts['mono-regular'] ||
    unicodeFonts['devanagari-regular'];

  const devFont =
    unicodeFonts[devanagariKey] ||
    unicodeFonts['devanagari-regular'] ||
    latinPrimary;

  if (!latinPrimary && !devFont) return [];

  const fallbacks: EmbeddedUnicodeFont[] = [
    unicodeFonts['sans-regular'],
    unicodeFonts['devanagari-regular'],
    unicodeFonts['serif-regular'],
    unicodeFonts['mono-regular'],
  ].filter((x): x is EmbeddedUnicodeFont => Boolean(x));

  const segments: TextSegment[] = [];
  let curEntry: EmbeddedUnicodeFont | null = null;
  let curText = '';

  const chars = Array.from(line);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cp = ch.codePointAt(0) ?? 32;

    let chosen: EmbeddedUnicodeFont | undefined;
    if (isDevanagariCodePoint(cp)) {
      chosen = devFont?.charset.has(cp) ? devFont : undefined;
    } else if (cp === 0x20 || cp === 0xa0) {
      // Keep spaces with current run so word shaping / kerning stays continuous
      chosen = curEntry ?? latinPrimary ?? devFont;
    } else {
      if (latinPrimary?.charset.has(cp)) {
        chosen = latinPrimary;
      } else if (devFont?.charset.has(cp)) {
        chosen = devFont;
      }
    }

    if (!chosen) {
      chosen = fallbacks.find((f) => f.charset.has(cp));
    }

    // Skip unsupported control/emoji codepoints gracefully instead of emitting '?'
    if (!chosen) continue;

    if (curEntry === chosen) {
      curText += ch;
    } else {
      if (curEntry && curText) {
        segments.push({ text: curText, entry: curEntry });
      }
      curEntry = chosen;
      curText = ch;
    }
  }

  if (curEntry && curText) {
    segments.push({ text: curText, entry: curEntry });
  }
  return segments;
}

export function measureMixedScriptTextWidth(
  text: string,
  fontSize: number,
  family: PdfStandardFont,
  isBold: boolean,
  unicodeFonts: DocUnicodeFontSet,
  fontWeight?: PdfFontWeight
): number {
  const latinKey = resolveLatinUnicodeFontKey(family, isBold, fontWeight);
  const devKey = resolveDevanagariFontKey(isBold, fontWeight);
  const lines = text.split(/\r?\n/);
  let maxW = 0;
  for (const line of lines) {
    if (containsDevanagari(line)) {
      const shapedW = measureShapedTextWidthPts(line, fontSize, family, isBold, false, 0, fontWeight);
      if (shapedW > maxW) maxW = shapedW;
      continue;
    }
    const segs = segmentTextByFont(line, latinKey, devKey, unicodeFonts);
    let lineW = 0;
    for (const seg of segs) {
      try {
        lineW += seg.entry.font.widthOfTextAtSize(seg.text, fontSize);
      } catch {
        lineW += seg.text.length * fontSize * 0.52;
      }
    }
    if (lineW > maxW) maxW = lineW;
  }
  return maxW;
}

export function drawMixedScriptTextLine(opts: {
  page: PDFPage;
  text: string;
  x: number;
  y: number;
  size: number;
  family: PdfStandardFont;
  isBold: boolean;
  fontWeight?: PdfFontWeight;
  color: RGB;
  opacity?: number;
  charSpacingPts?: number;
  rotate?: Rotation;
  unicodeFonts: DocUnicodeFontSet;
}): number {
  const latinKey = resolveLatinUnicodeFontKey(opts.family, opts.isBold, opts.fontWeight);
  const devKey = resolveDevanagariFontKey(opts.isBold, opts.fontWeight);
  const segs = segmentTextByFont(opts.text, latinKey, devKey, opts.unicodeFonts);
  const resolvedW = resolveFontWeight(opts.isBold, opts.fontWeight);
  const baseSpacingPts =
    typeof opts.charSpacingPts === 'number' && Math.abs(opts.charSpacingPts) >= 0.01
      ? Number(opts.charSpacingPts.toFixed(3))
      : 0;
  const angleRad =
    opts.rotate && typeof opts.rotate.angle === 'number'
      ? (opts.rotate.angle * Math.PI) / 180
      : 0;
  let curX = opts.x;
  let curY = opts.y;

  for (const seg of segs) {
    if (!seg.text) continue;
    const isIndicSeg = containsDevanagari(seg.text);
    const segSpacing = isIndicSeg ? 0 : baseSpacingPts;
    const useVectorStrokeWeight =
      seg.entry.isFallbackWeight && (resolvedW === 500 || resolvedW === 700 || opts.isBold);

    try {
      if (segSpacing !== 0) {
        opts.page.pushOperators(setCharacterSpacing(segSpacing));
      }
      if (useVectorStrokeWeight) {
        const strokeMult = resolvedW === 700 || opts.isBold ? 0.032 : 0.016;
        opts.page.pushOperators(
          setTextRenderingMode(TextRenderingMode.FillAndOutline),
          setLineWidth(Number((opts.size * strokeMult).toFixed(3))),
          setStrokingColor(opts.color)
        );
      }

      opts.page.drawText(seg.text, {
        x: curX,
        y: curY,
        size: opts.size,
        font: seg.entry.font,
        color: opts.color,
        ...(typeof opts.opacity === 'number' ? { opacity: opts.opacity } : {}),
        ...(opts.rotate ? { rotate: opts.rotate } : {}),
      });

      if (useVectorStrokeWeight) {
        opts.page.pushOperators(setTextRenderingMode(TextRenderingMode.Fill));
      }
      if (segSpacing !== 0) {
        opts.page.pushOperators(setCharacterSpacing(0));
      }

      const glyWidth = seg.entry.font.widthOfTextAtSize(seg.text, opts.size);
      const glyphCount = Array.from(seg.text).length;
      const adv = glyWidth + segSpacing * glyphCount;
      curX += adv * Math.cos(angleRad);
      curY += adv * Math.sin(angleRad);
    } catch {
      if (useVectorStrokeWeight) {
        try {
          opts.page.pushOperators(setTextRenderingMode(TextRenderingMode.Fill));
        } catch {
          // ignore operator cleanup error
        }
      }
      if (segSpacing !== 0) {
        try {
          opts.page.pushOperators(setCharacterSpacing(0));
        } catch {
          // ignore operator cleanup error
        }
      }
      const adv = seg.text.length * opts.size * 0.52;
      curX += adv * Math.cos(angleRad);
      curY += adv * Math.sin(angleRad);
    }
  }
  return Math.hypot(curX - opts.x, curY - opts.y);
}
