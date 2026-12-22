import 'regenerator-runtime/runtime';
import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont, PDFPage, RGB } from 'pdf-lib';
import type { PdfStandardFont } from '../types/pdf';

export type UnicodeFontKey =
  | 'devanagari-regular'
  | 'devanagari-bold'
  | 'sans-regular'
  | 'sans-bold'
  | 'serif-regular'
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
  'sans-bold': {
    localPath: '',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSans/googlefonts/ttf/NotoSans-Bold.ttf',
    fallbackKey: 'sans-regular',
  },
  'serif-regular': {
    localPath: './fonts/NotoSerif-Regular.ttf',
    cdnFallback:
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io@main/fonts/NotoSerif/googlefonts/ttf/NotoSerif-Regular.ttf',
  },
  'serif-bold': {
    localPath: '',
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
const fontFetchPromises = new Map<UnicodeFontKey, Promise<Uint8Array | null>>();
const registeredDocs = new WeakSet<PDFDocument>();

export interface EmbeddedUnicodeFont {
  font: PDFFont;
  charset: Set<number>;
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

async function fetchFontBytes(url: string): Promise<Uint8Array | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return buf.byteLength > 1000 ? new Uint8Array(buf) : null;
  } catch {
    return null;
  }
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
    let bytes = await fetchFontBytes(spec.localPath);
    if (!bytes && spec.cdnFallback) {
      bytes = await fetchFontBytes(spec.cdnFallback);
    }
    if (!bytes && spec.fallbackKey) {
      bytes = await getCachedUnicodeFontBytes(spec.fallbackKey);
    }
    if (bytes) {
      fontBytesCache.set(key, bytes);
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
  isBold = false
): UnicodeFontKey {
  if (family === 'times') return isBold ? 'serif-bold' : 'serif-regular';
  if (family === 'courier') return isBold ? 'mono-bold' : 'mono-regular';
  return isBold ? 'sans-bold' : 'sans-regular';
}

export function resolveDevanagariFontKey(isBold = false): UnicodeFontKey {
  return isBold ? 'devanagari-bold' : 'devanagari-regular';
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

  for (const { key, bytes } of byteEntries) {
    if (!bytes) continue;
    try {
      const font = await doc.embedFont(bytes, { subset: true });
      const charset = new Set<number>(font.getCharacterSet());
      out[key] = { font, charset };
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
  unicodeFonts: DocUnicodeFontSet
): number {
  const latinKey = resolveLatinUnicodeFontKey(family, isBold);
  const devKey = resolveDevanagariFontKey(isBold);
  const lines = text.split(/\r?\n/);
  let maxW = 0;
  for (const line of lines) {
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
  color: RGB;
  opacity?: number;
  unicodeFonts: DocUnicodeFontSet;
}): number {
  const latinKey = resolveLatinUnicodeFontKey(opts.family, opts.isBold);
  const devKey = resolveDevanagariFontKey(opts.isBold);
  const segs = segmentTextByFont(opts.text, latinKey, devKey, opts.unicodeFonts);
  let curX = opts.x;

  for (const seg of segs) {
    if (!seg.text) continue;
    try {
      opts.page.drawText(seg.text, {
        x: curX,
        y: opts.y,
        size: opts.size,
        font: seg.entry.font,
        color: opts.color,
        ...(typeof opts.opacity === 'number' ? { opacity: opts.opacity } : {}),
      });
      curX += seg.entry.font.widthOfTextAtSize(seg.text, opts.size);
    } catch {
      curX += seg.text.length * opts.size * 0.52;
    }
  }
  return curX - opts.x;
}
