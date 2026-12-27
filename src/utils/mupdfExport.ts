import type * as MupdfType from 'mupdf';
import type {
  DetectedCharBox,
  DetectedParagraphLine,
  DetectedTextSpan,
  EditorObject,
  EditorSnapshot,
  PdfFontWeight,
  PdfStandardFont,
  TextEditPatch,
} from '../types/pdf';
import type { MupdfModule } from './mupdfLoader';
import {
  openMupdfPdf,
  renderMupdfPageInstanceToCanvas,
  withPageRotationDeltaAsync,
} from './mupdfEngine';
import { shapeTextWithHarfBuzz, toPdfUtf16BeHex } from './harfbuzzShaper';
import { yieldToUiThread } from './safeImageRuntime';
import {
  containsDevanagari,
  getCachedUnicodeFontBytes,
  isDevanagariCodePoint,
  resolveDevanagariFontKey,
  resolveFontWeight,
  resolveLatinUnicodeFontKey,
  type UnicodeFontKey,
} from './unicodePdfFonts';

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [
    Number((((num >> 16) & 255) / 255).toFixed(4)),
    Number((((num >> 8) & 255) / 255).toFixed(4)),
    Number(((num & 255) / 255).toFixed(4)),
  ];
}

function escapePdfLiteralString(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function isWinAnsiPrintable(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || (code > 0x7e && code < 0xa0) || code > 0xff) {
      return false;
    }
  }
  return true;
}

function safeResolvePdfObj(
  obj: MupdfType.PDFObject | null | undefined
): MupdfType.PDFObject | null {
  if (!obj || obj.isNull()) return null;
  try {
    const r = obj.resolve();
    return r && !r.isNull() ? r : null;
  } catch {
    return null;
  }
}

function normalizeFontName(name: string): string {
  return name.replace(/^[A-Z]{6}\+/, '').replace(/[-_,\s]+/g, '').toLowerCase();
}

function isStandardBase14Name(name: string): boolean {
  const n = normalizeFontName(name);
  return (
    n === 'helvetica' ||
    n === 'helveticabold' ||
    n === 'helveticaoblique' ||
    n === 'helveticaboldoblique' ||
    n === 'timesroman' ||
    n === 'timesbold' ||
    n === 'timesitalic' ||
    n === 'timesbolditalic' ||
    n === 'courier' ||
    n === 'courierbold' ||
    n === 'courieroblique' ||
    n === 'courierboldoblique' ||
    n === 'arial' ||
    n === 'arialmt'
  );
}

interface PageFontResourceEntry {
  resKey: string;
  fontRef: MupdfType.PDFObject;
  baseFont: string;
  normName: string;
  subtype: string;
  encodingName: string;
  hasCustomDifferences: boolean;
  isBoldDescriptor: boolean;
  toUnicodeReverse: Map<number, string>;
  cidWidths: Map<number, number>;
}

/**
 * Parses a Type0 font's /ToUnicode CMap stream into Unicode CodePoint -> uppercase hex CID.
 */
function parseToUnicodeCMapReverse(cmapText: string): Map<number, string> {
  const rev = new Map<number, string>();
  if (!cmapText) return rev;

  const bfCharRe = /beginbfchar\s*([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null;
  while ((m = bfCharRe.exec(cmapText)) !== null) {
    const pairRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let pm: RegExpExecArray | null;
    while ((pm = pairRe.exec(m[1])) !== null) {
      const srcHex = pm[1].toUpperCase();
      const dstHex = pm[2].toUpperCase();
      if (dstHex.length === 4) {
        const uni = parseInt(dstHex, 16);
        if (uni > 0 && !rev.has(uni)) rev.set(uni, srcHex);
      } else if (dstHex.length === 8) {
        const cp = parseInt(dstHex, 16);
        if (cp > 0 && !rev.has(cp)) rev.set(cp, srcHex);
      }
    }
  }

  const bfRangeRe = /beginbfrange\s*([\s\S]*?)endbfrange/g;
  while ((m = bfRangeRe.exec(cmapText)) !== null) {
    const lineRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]+)\])/g;
    let rm: RegExpExecArray | null;
    while ((rm = lineRe.exec(m[1])) !== null) {
      const startCid = parseInt(rm[1], 16);
      const endCid = parseInt(rm[2], 16);
      const hexLen = rm[1].length;
      if (rm[3]) {
        const startUni = parseInt(rm[3], 16);
        const span = Math.min(2048, endCid - startCid);
        for (let off = 0; off <= span; off++) {
          const uni = startUni + off;
          if (!rev.has(uni)) {
            rev.set(uni, (startCid + off).toString(16).toUpperCase().padStart(hexLen, '0'));
          }
        }
      } else if (rm[4]) {
        const arrHex = Array.from(rm[4].matchAll(/<([0-9a-fA-F]+)>/g)).map((x) => x[1]);
        for (let off = 0; off < arrHex.length && startCid + off <= endCid; off++) {
          if (arrHex[off].length <= 8) {
            const uni = parseInt(arrHex[off], 16);
            if (uni > 0 && !rev.has(uni)) {
              rev.set(uni, (startCid + off).toString(16).padStart(hexLen, '0').toUpperCase());
            }
          }
        }
      }
    }
  }

  return rev;
}

/**
 * Reads a Type0 CIDFont /W array into a Map<cid, width> so we never emit CIDs stripped during font subsetting.
 */
function parseCidWidthsArray(wObj: MupdfType.PDFObject): Map<number, number> {
  const map = new Map<number, number>();
  const resolved = wObj.resolve();
  if (!resolved.isArray()) return map;

  const len = resolved.length;
  let i = 0;
  while (i < len) {
    const first = resolved.get(i).resolve();
    if (!first.isNumber()) {
      i++;
      continue;
    }
    const c1 = Math.round(first.asNumber());
    const second = i + 1 < len ? resolved.get(i + 1).resolve() : null;
    if (!second) break;

    if (second.isArray()) {
      const arrLen = second.length;
      for (let j = 0; j < arrLen; j++) {
        const wItem = second.get(j).resolve();
        if (wItem.isNumber()) {
          map.set(c1 + j, wItem.asNumber());
        }
      }
      i += 2;
    } else if (second.isNumber() && i + 2 < len) {
      const c2 = Math.round(second.asNumber());
      const wVal = resolved.get(i + 2).resolve();
      if (wVal.isNumber()) {
        const wNum = wVal.asNumber();
        const span = Math.min(2048, c2 - c1);
        for (let c = c1; c <= c1 + span; c++) {
          map.set(c, wNum);
        }
      }
      i += 3;
    } else {
      i++;
    }
  }
  return map;
}

/**
 * Captures the page's original /Font resources, /ToUnicode tables, and observed glyph codepoints
 * BEFORE applyRedactions() can prune unreferenced font entries.
 */
function inspectPageFontsBeforeRedact(page: MupdfType.PDFPage): {
  entries: Map<string, PageFontResourceEntry>;
  observedByFont: Map<string, Set<number>>;
  stextFontByName: Map<string, MupdfType.Font>;
} {
  const entries = new Map<string, PageFontResourceEntry>();
  const observedByFont = new Map<string, Set<number>>();
  const stextFontByName = new Map<string, MupdfType.Font>();

  const stext = page.toStructuredText('preserve-whitespace');
  try {
    stext.walk({
      onChar(c, _origin, font) {
        if (!c) return;
        const norm = normalizeFontName(font.getName() || '');
        if (!norm) return;
        if (!stextFontByName.has(norm)) stextFontByName.set(norm, font);
        let set = observedByFont.get(norm);
        if (!set) {
          set = new Set<number>();
          observedByFont.set(norm, set);
        }
        const cp = c.codePointAt(0);
        if (cp !== undefined) set.add(cp);
      },
    });
  } finally {
    stext.destroy();
  }

  try {
    const pDict = safeResolvePdfObj(page.getObject());
    const res = pDict ? safeResolvePdfObj(pDict.get('Resources')) : null;
    const fonts = res && res.isDictionary() ? safeResolvePdfObj(res.get('Font')) : null;
    if (fonts && fonts.isDictionary()) {
      fonts.forEach((val, key) => {
        const resKey = String(key);
        const fObj = safeResolvePdfObj(val);
        if (!fObj || !fObj.isDictionary()) return;
        const baseFont = fObj.get('BaseFont').isName() ? fObj.get('BaseFont').asName() : '';
        const subtype = fObj.get('Subtype').isName() ? fObj.get('Subtype').asName() : '';
        const encObj = fObj.get('Encoding');
        let encodingName = '';
        let hasCustomDifferences = false;
        if (encObj && !encObj.isNull()) {
          if (encObj.isName()) {
            encodingName = encObj.asName();
          } else {
            const encDict = safeResolvePdfObj(encObj);
            if (encDict && encDict.isDictionary()) {
              if (encDict.get('BaseEncoding').isName()) {
                encodingName = encDict.get('BaseEncoding').asName();
              }
              hasCustomDifferences = !encDict.get('Differences').isNull();
            }
          }
        }

        let toUnicodeReverse = new Map<number, string>();
        const tuRef = safeResolvePdfObj(fObj.get('ToUnicode'));
        if (tuRef && tuRef.isStream()) {
          try {
            const cmapBuf = tuRef.readStream();
            try {
              toUnicodeReverse = parseToUnicodeCMapReverse(cmapBuf.asString());
            } finally {
              cmapBuf.destroy();
            }
          } catch {
            // ignore unreadable ToUnicode stream
          }
        }

        let cidWidths = new Map<number, number>();
        let fd = safeResolvePdfObj(fObj.get('FontDescriptor'));
        if (subtype === 'Type0') {
          const desc = safeResolvePdfObj(fObj.get('DescendantFonts'));
          if (desc && desc.isArray() && desc.length > 0) {
            const cidFont = safeResolvePdfObj(desc.get(0));
            if (cidFont && cidFont.isDictionary()) {
              const wObj = cidFont.get('W');
              if (wObj && !wObj.isNull()) {
                cidWidths = parseCidWidthsArray(wObj);
              }
              if (!fd) {
                fd = safeResolvePdfObj(cidFont.get('FontDescriptor'));
              }
            }
          }
        }

        let isBoldDescriptor = /semibold|demibold|demi|bold|heavy|black|extrab|ultrab|strong|blk|-bd\b/i.test(baseFont);
        if (!isBoldDescriptor && fd && fd.isDictionary()) {
          const fdName = fd.get('FontName').isName() ? fd.get('FontName').asName() : '';
          const weightObj = fd.get('FontWeight');
          const stemVObj = fd.get('StemV');
          const flagsObj = fd.get('Flags');
          const fw = weightObj.isNumber() ? weightObj.asNumber() : 0;
          const sv = stemVObj.isNumber() ? stemVObj.asNumber() : 0;
          const fl = flagsObj.isNumber() ? flagsObj.asNumber() : 0;
          isBoldDescriptor =
            (fl & (1 << 18)) !== 0 ||
            fw >= 600 ||
            sv >= 104 ||
            /semibold|demibold|demi|bold|heavy|black|extrab|ultrab|-bd\b/i.test(fdName);
        }

        entries.set(resKey, {
          resKey,
          fontRef: val,
          baseFont,
          normName: normalizeFontName(baseFont),
          subtype,
          encodingName,
          hasCustomDifferences,
          isBoldDescriptor,
          toUnicodeReverse,
          cidWidths,
        });
      });
    }
  } catch {
    // ignore malformed font resource dictionary
  }

  return { entries, observedByFont, stextFontByName };
}

function tryBuildOriginalFontOp(
  text: string,
  mupdfFontName: string | undefined,
  isBoldWanted: boolean,
  fontSnapshot: ReturnType<typeof inspectPageFontsBeforeRedact>
): { resKey: string; fontRef: MupdfType.PDFObject; tjOperand: string } | null {
  if (!mupdfFontName || containsDevanagari(text)) return null;
  const targetNorm = normalizeFontName(mupdfFontName);
  if (!targetNorm) return null;

  let matched: PageFontResourceEntry | undefined;
  for (const entry of fontSnapshot.entries.values()) {
    if (entry.normName === targetNorm) {
      if (!matched || entry.isBoldDescriptor === isBoldWanted) {
        matched = entry;
        if (entry.isBoldDescriptor === isBoldWanted) break;
      }
    }
  }
  if (!matched) return null;

  // Never reuse a faux-bold/regular PDF resource without stroke when the source run is genuinely Bold
  if (isBoldWanted && !matched.isBoldDescriptor) {
    return null;
  }

  let observed = fontSnapshot.observedByFont.get(targetNorm);
  if (!observed) {
    for (const [k, v] of fontSnapshot.observedByFont.entries()) {
      if (k.replace(/[-_,\s]+/g, '') === targetNorm) {
        observed = v;
        break;
      }
    }
  }
  let stextFont = fontSnapshot.stextFontByName.get(targetNorm);
  if (!stextFont) {
    for (const [k, v] of fontSnapshot.stextFontByName.entries()) {
      if (k.replace(/[-_,\s]+/g, '') === targetNorm) {
        stextFont = v;
        break;
      }
    }
  }
  const cps = Array.from(text);

  // Simple WinAnsi / Base14 PDF font reuse
  if (
    (matched.subtype === 'Type1' || matched.subtype === 'TrueType') &&
    !matched.hasCustomDifferences &&
    (matched.encodingName === 'WinAnsiEncoding' ||
      matched.encodingName === '' ||
      isStandardBase14Name(matched.baseFont)) &&
    isWinAnsiPrintable(text)
  ) {
    const canEncode = cps.every((ch) => {
      const cp = ch.codePointAt(0) ?? 32;
      if (cp === 0x20) return true;
      if (observed?.has(cp)) return true;
      if (isStandardBase14Name(matched!.baseFont)) return true;
      return Boolean(stextFont && stextFont.encodeCharacter(cp) > 0);
    });
    if (canEncode) {
      return {
        resKey: matched.resKey,
        fontRef: matched.fontRef,
        tjOperand: `(${escapePdfLiteralString(text)})`,
      };
    }
  }

  // Subsetted Type0 / Identity-H reuse when EVERY typed char already exists in the PDF font's subset
  if (matched.subtype === 'Type0' && matched.encodingName === 'Identity-H' && matched.toUnicodeReverse.size > 0) {
    const hexParts: string[] = [];
    for (const ch of cps) {
      const cp = ch.codePointAt(0) ?? 32;
      const cidHex = matched.toUnicodeReverse.get(cp);
      if (!cidHex) return null;
      const cidNum = parseInt(cidHex, 16);
      const isObservedOrHasWidth =
        (observed && observed.has(cp)) ||
        (matched.cidWidths.size > 0 && (matched.cidWidths.get(cidNum) ?? 0) > 0);
      if (!isObservedOrHasWidth) {
        return null;
      }
      hexParts.push(cidHex);
    }
    if (hexParts.length > 0) {
      return {
        resKey: matched.resKey,
        fontRef: matched.fontRef,
        tjOperand: `<${hexParts.join('')}>`,
      };
    }
  }

  return null;
}

interface DocFontCacheItem {
  resKey: string;
  fontRef: MupdfType.PDFObject;
  mupdfFont: MupdfType.Font;
  ttfBytes: Uint8Array;
}

async function ensureFallbackMupdfFont(
  mupdf: MupdfModule,
  doc: MupdfType.PDFDocument,
  key: UnicodeFontKey,
  cache: Map<UnicodeFontKey, DocFontCacheItem>
): Promise<DocFontCacheItem | null> {
  const existing = cache.get(key);
  if (existing) return existing;

  const bytes = await getCachedUnicodeFontBytes(key);
  if (!bytes) return null;

  const mupdfFont = new mupdf.Font(key, bytes);
  const fontRef = doc.addFont(mupdfFont);
  const resKey = `G95_${key.replace(/-/g, '_')}`;
  const item: DocFontCacheItem = { resKey, fontRef, mupdfFont, ttfBytes: bytes };
  cache.set(key, item);
  return item;
}

function getPageDictResourceSubdict(
  doc: MupdfType.PDFDocument,
  pageDict: MupdfType.PDFObject,
  subKey: 'Font' | 'XObject' | 'ExtGState'
): MupdfType.PDFObject {
  let res = pageDict.get('Resources');
  if (!res || res.isNull()) {
    res = doc.newDictionary();
    pageDict.put('Resources', res);
  }
  const resolvedRes = safeResolvePdfObj(res) || doc.newDictionary();
  let sub = resolvedRes.get(subKey);
  if (!sub || sub.isNull()) {
    sub = doc.newDictionary();
    resolvedRes.put(subKey, sub);
  }
  return safeResolvePdfObj(sub) || sub;
}

function appendStreamToPageContents(
  doc: MupdfType.PDFDocument,
  pageDict: MupdfType.PDFObject,
  streamStr: string,
  prepend = false
) {
  if (!streamStr.trim()) return;
  const newStream = doc.addStream(streamStr, {});
  const contents = pageDict.get('Contents');
  const resolvedContents = safeResolvePdfObj(contents);
  if (!contents || contents.isNull() || !resolvedContents) {
    pageDict.put('Contents', newStream);
  } else if (contents.isArray() || resolvedContents.isArray()) {
    const arr = resolvedContents;
    if (prepend) {
      const rebuilt = doc.newArray();
      rebuilt.push(newStream);
      for (let i = 0; i < arr.length; i++) {
        rebuilt.push(arr.get(i));
      }
      pageDict.put('Contents', rebuilt);
    } else {
      arr.push(newStream);
    }
  } else {
    const arr = doc.newArray();
    if (prepend) {
      arr.push(newStream);
      arr.push(contents);
    } else {
      arr.push(contents);
      arr.push(newStream);
    }
    pageDict.put('Contents', arr);
  }
}

/**
 * Finds safe word/delimiter-aligned untouched prefix inside MuPDF character boxes so only changed
 * words/numbers get excised in C++, leaving prefix labels (e.g. "Name: ", "DOB: ") untouched.
 */
function computeMuPdfCharDiff(
  originalText: string,
  newText: string,
  charBoxes?: DetectedCharBox[],
  majorDelimiterOnly = false
): { prefixLen: number; newTailText: string; charsToRemove: DetectedCharBox[]; originChar: DetectedCharBox | null } {
  const origChars = Array.from(originalText);
  const newChars = Array.from(newText);

  if (!charBoxes || charBoxes.length !== origChars.length || origChars.length === 0) {
    return {
      prefixLen: 0,
      newTailText: newText,
      charsToRemove: charBoxes || [],
      originChar: charBoxes?.[0] || null,
    };
  }

  let rawPrefix = 0;
  const minLen = Math.min(origChars.length, newChars.length);
  while (rawPrefix < minLen && origChars[rawPrefix] === newChars[rawPrefix]) {
    rawPrefix++;
  }

  if (rawPrefix === 0) {
    return {
      prefixLen: 0,
      newTailText: newText,
      charsToRemove: charBoxes,
      originChar: charBoxes[0],
    };
  }

  const matchedSlice = origChars.slice(0, rawPrefix).join('');
  let safePrefix = 0;
  const sepRe = majorDelimiterOnly ? /^(.*[\s:：])/ : /^(.*[\s:/|,\-—–])/;
  const sepMatch = matchedSlice.match(sepRe);
  if (sepMatch && sepMatch[1].length >= 2) {
    safePrefix = Array.from(sepMatch[1]).length;
  } else if (rawPrefix === origChars.length && newChars.length > origChars.length) {
    safePrefix = rawPrefix;
  }

  if (safePrefix <= 0 || safePrefix > charBoxes.length) {
    return {
      prefixLen: 0,
      newTailText: newText,
      charsToRemove: charBoxes,
      originChar: charBoxes[0],
    };
  }

  // If pure suffix append (charsToRemove empty), origin comes right after last existing char
  const lastKept = charBoxes[safePrefix - 1];
  const originChar: DetectedCharBox =
    safePrefix < charBoxes.length
      ? charBoxes[safePrefix]
      : {
          c: ' ',
          ox: lastKept.x1 + 0.5,
          oy: lastKept.oy,
          x0: lastKept.x1,
          y0: lastKept.y0,
          x1: lastKept.x1 + 1,
          y1: lastKept.y1,
        };

  return {
    prefixLen: safePrefix,
    newTailText: newChars.slice(safePrefix).join(''),
    charsToRemove: charBoxes.slice(safePrefix),
    originChar,
  };
}

function buildDisplayToPdfMatrix(
  invPageTransform: MupdfType.Matrix,
  displayOriginX: number,
  displayOriginY: number,
  dirX = 1,
  dirY = 0
): [number, number, number, number, number, number] {
  const dLen = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / dLen;
  const uy = dirY / dLen;
  // Display up vector (perpendicular CCW from screen right): (uy, -ux)
  const vx = uy;
  const vy = -ux;

  const pdfX =
    displayOriginX * invPageTransform[0] +
    displayOriginY * invPageTransform[2] +
    invPageTransform[4];
  const pdfY =
    displayOriginX * invPageTransform[1] +
    displayOriginY * invPageTransform[3] +
    invPageTransform[5];

  const tmA = ux * invPageTransform[0] + uy * invPageTransform[2];
  const tmB = ux * invPageTransform[1] + uy * invPageTransform[3];
  const tmC = vx * invPageTransform[0] + vy * invPageTransform[2];
  const tmD = vx * invPageTransform[1] + vy * invPageTransform[3];

  return [tmA, tmB, tmC, tmD, pdfX, pdfY];
}

function mapDisplayRectToPdfBox(
  invPageTransform: MupdfType.Matrix,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { x: number; y: number; w: number; h: number } {
  const pts: Array<[number, number]> = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ];
  const xs = pts.map(([x, y]) => x * invPageTransform[0] + y * invPageTransform[2] + invPageTransform[4]);
  const ys = pts.map(([x, y]) => x * invPageTransform[1] + y * invPageTransform[3] + invPageTransform[5]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * Generates PDF content-stream drawing instructions for mixed Latin/Unicode/Devanagari vector text,
 * reusing the original PDF font when glyphs are present or substituting cached TrueType fonts cleanly.
 */
async function emitVectorTextLineOps(opts: {
  mupdf: MupdfModule;
  doc: MupdfType.PDFDocument;
  pageFontDict: MupdfType.PDFObject;
  fontCache: Map<UnicodeFontKey, DocFontCacheItem>;
  pageFontsBeforeRedact?: ReturnType<typeof inspectPageFontsBeforeRedact>;
  text: string;
  mupdfFontName?: string;
  styleChanged?: boolean;
  fontSizePts: number;
  family: PdfStandardFont;
  isBold: boolean;
  fontWeight?: PdfFontWeight;
  colorHex: string;
  invTransform: MupdfType.Matrix;
  originDisplayX: number;
  originDisplayY: number;
  dirX?: number;
  dirY?: number;
  letterSpacingEm?: number;
  centerAtOrigin?: boolean;
  opacity?: number;
  pageExtGStateDict?: MupdfType.PDFObject;
}): Promise<{ ops: string; usedFallbackFont: boolean }> {
  const {
    mupdf,
    doc,
    pageFontDict,
    fontCache,
    pageFontsBeforeRedact,
    text,
    mupdfFontName,
    styleChanged,
    fontSizePts,
    family,
    isBold,
    fontWeight,
    colorHex,
    invTransform,
    originDisplayX,
    originDisplayY,
    dirX = 1,
    dirY = 0,
    letterSpacingEm = 0,
  } = opts;

  const cleanText = text.replace(/\r?\n/g, ' ');
  if (!cleanText.trim()) return { ops: '', usedFallbackFont: false };

  const [r, g, b] = hexToRgbTuple(colorHex);
  const dirLen = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / dirLen;
  const uy = dirY / dirLen;
  const resolvedW = resolveFontWeight(isBold, fontWeight);

  // 1. Try reusing the original PDF font descriptor & resource cleanly
  if (pageFontsBeforeRedact && !styleChanged && !opts.centerAtOrigin) {
    const reused = tryBuildOriginalFontOp(cleanText, mupdfFontName, isBold, pageFontsBeforeRedact);
    if (reused) {
      pageFontDict.put(reused.resKey, reused.fontRef);
      const [tmA, tmB, tmC, tmD, pdfX, pdfY] = buildDisplayToPdfMatrix(
        invTransform,
        originDisplayX,
        originDisplayY,
        ux,
        uy
      );
      return {
        ops:
          `q\nBT\n/${reused.resKey} ${fontSizePts.toFixed(2)} Tf\n` +
          `${r} ${g} ${b} rg\n` +
          `${tmA.toFixed(4)} ${tmB.toFixed(4)} ${tmC.toFixed(4)} ${tmD.toFixed(4)} ${pdfX.toFixed(3)} ${pdfY.toFixed(3)} Tm\n` +
          `${reused.tjOperand} Tj\nET\nQ\n`,
        usedFallbackFont: false,
      };
    }
  }

  // 2. Clean TrueType Unicode substitution (Noto Sans / Noto Sans Bold / Noto Sans Devanagari + HarfBuzz)
  const latinKey = resolveLatinUnicodeFontKey(family, isBold, resolvedW);
  const devKey = resolveDevanagariFontKey(isBold, resolvedW);
  const primaryLatin =
    (await ensureFallbackMupdfFont(mupdf, doc, latinKey, fontCache)) ||
    (await ensureFallbackMupdfFont(mupdf, doc, 'sans-regular', fontCache));
  const sansFallback = await ensureFallbackMupdfFont(mupdf, doc, 'sans-regular', fontCache);
  const devaFont = await ensureFallbackMupdfFont(mupdf, doc, devKey, fontCache);

  if (!primaryLatin) return { ops: '', usedFallbackFont: false };
  const extraHeavyStroke =
    !styleChanged &&
    Boolean(isBold && mupdfFontName && /black|heavy|extrab|ultrab|900|800/i.test(mupdfFontName));
  const needBoldStroke =
    (isBold && primaryLatin.resKey === 'G95_mono_regular') || extraHeavyStroke;

  // Segment text by script (Devanagari vs Latin/Symbols) so OpenType shaping + glyph fallback stays exact
  interface PreparedSegment {
    isDeva: boolean;
    text: string;
    fontItem: DocFontCacheItem;
    shapedGlyphs?: Array<{
      gid: number;
      xOffsetPts: number;
      yOffsetPts: number;
      xAdvancePts: number;
    }>;
    latinGids?: Array<{ gid: number; advPts: number }>;
    totalWidthPts: number;
  }

  const segments: PreparedSegment[] = [];
  const chars = Array.from(cleanText);
  let i = 0;

  while (i < chars.length) {
    const cp0 = chars[i].codePointAt(0) ?? 32;
    const isDevRun = isDevanagariCodePoint(cp0);
    let runText = chars[i];
    i++;

    while (i < chars.length) {
      const cp = chars[i].codePointAt(0) ?? 32;
      const charDev = isDevanagariCodePoint(cp);
      if (isDevRun && charDev) {
        // Keep each Devanagari word atomic so /ActualText BDC bounds align per word cleanly
        runText += chars[i];
        i++;
      } else if (!isDevRun && !charDev) {
        runText += chars[i];
        i++;
      } else {
        break;
      }
    }

    if (isDevRun && devaFont) {
      const shaped = await shapeTextWithHarfBuzz(
        runText,
        devaFont.ttfBytes,
        devaFont.resKey,
        fontSizePts
      );
      pageFontDict.put(devaFont.resKey, devaFont.fontRef);
      segments.push({
        isDeva: true,
        text: runText,
        fontItem: devaFont,
        shapedGlyphs: shaped.glyphs.map((g) => ({
          gid: g.gid,
          xOffsetPts: g.xOffsetPts,
          yOffsetPts: g.yOffsetPts,
          xAdvancePts: g.xAdvancePts,
        })),
        totalWidthPts: shaped.totalAdvancePts,
      });
    } else {
      // Split across primaryLatin vs sansFallback if needed for symbols like ₹
      const subChars = Array.from(runText);
      let subFont = primaryLatin;
      let subGids: Array<{ gid: number; advPts: number }> = [];
      let subWidth = 0;
      let subText = '';

      const flushSub = () => {
        if (subGids.length === 0) return;
        pageFontDict.put(subFont.resKey, subFont.fontRef);
        segments.push({
          isDeva: false,
          text: subText,
          fontItem: subFont,
          latinGids: subGids,
          totalWidthPts: subWidth,
        });
        subGids = [];
        subWidth = 0;
        subText = '';
      };

      for (const sch of subChars) {
        const scp = sch.codePointAt(0) ?? 32;
        let targetItem = primaryLatin;
        let gid = targetItem.mupdfFont.encodeCharacter(scp);
        if (gid === 0 && sansFallback) {
          const fbGid = sansFallback.mupdfFont.encodeCharacter(scp);
          if (fbGid > 0) {
            targetItem = sansFallback;
            gid = fbGid;
          }
        }
        if (gid === 0 && devaFont) {
          const dvGid = devaFont.mupdfFont.encodeCharacter(scp);
          if (dvGid > 0) {
            targetItem = devaFont;
            gid = dvGid;
          }
        }
        if (gid === 0) continue;

        if (targetItem !== subFont) {
          flushSub();
          subFont = targetItem;
        }
        const spacingExtra =
          letterSpacingEm && letterSpacingEm >= 0.025
            ? letterSpacingEm * fontSizePts
            : 0;
        const advPts = Math.max(0, subFont.mupdfFont.advanceGlyph(gid) * fontSizePts) + spacingExtra;
        subGids.push({ gid, advPts });
        subWidth += advPts;
        subText += sch;
      }
      flushSub();
    }
  }

  if (segments.length === 0) return { ops: '', usedFallbackFont: false };

  const totalRunWidthPts = segments.reduce((sum, s) => sum + s.totalWidthPts, 0);
  let startDispX = originDisplayX;
  let startDispY = originDisplayY;
  if (opts.centerAtOrigin) {
    startDispX -= ux * (totalRunWidthPts * 0.5);
    startDispY -= uy * (totalRunWidthPts * 0.5);
  }

  let gsPrefix = '';
  if (typeof opts.opacity === 'number' && opts.opacity < 0.99 && opts.pageExtGStateDict) {
    const gsKey = `G95_GS_${Math.round(opts.opacity * 100)}`;
    const gs = doc.newDictionary();
    gs.put('Type', doc.newName('ExtGState'));
    gs.put('ca', opts.opacity);
    gs.put('CA', opts.opacity);
    opts.pageExtGStateDict.put(gsKey, doc.addObject(gs));
    gsPrefix = `/${gsKey} gs\n`;
  }

  let curDispX = startDispX;
  let curDispY = startDispY;
  const strokeOp = needBoldStroke
    ? `${(fontSizePts * (extraHeavyStroke ? 0.022 : 0.03)).toFixed(3)} w ${r} ${g} ${b} RG 2 Tr `
    : '';
  let ops = `q\n${gsPrefix}${r} ${g} ${b} rg\n${strokeOp ? strokeOp + '\n' : ''}`;

  for (const seg of segments) {
    if (seg.isDeva && seg.shapedGlyphs) {
      ops += `/Span <</ActualText <${toPdfUtf16BeHex(seg.text)}>>> BDC\n`;
      ops += `BT\n/${seg.fontItem.resKey} ${fontSizePts.toFixed(2)} Tf\n`;
      let glyphDispX = curDispX;
      let glyphDispY = curDispY;
      for (const g of seg.shapedGlyphs) {
        const gDispX = glyphDispX + ux * g.xOffsetPts + uy * g.yOffsetPts;
        const gDispY = glyphDispY + uy * g.xOffsetPts - ux * g.yOffsetPts;
        const [tmA, tmB, tmC, tmD, pdfX, pdfY] = buildDisplayToPdfMatrix(
          invTransform,
          gDispX,
          gDispY,
          ux,
          uy
        );
        const hex = g.gid.toString(16).padStart(4, '0');
        ops += `${tmA.toFixed(4)} ${tmB.toFixed(4)} ${tmC.toFixed(4)} ${tmD.toFixed(4)} ${pdfX.toFixed(3)} ${pdfY.toFixed(3)} Tm <${hex}> Tj\n`;
        glyphDispX += ux * g.xAdvancePts;
        glyphDispY += uy * g.xAdvancePts;
      }
      ops += 'ET\nEMC\n';
      curDispX += ux * seg.totalWidthPts;
      curDispY += uy * seg.totalWidthPts;
    } else if (seg.latinGids && seg.latinGids.length > 0) {
      const [tmA, tmB, tmC, tmD, pdfX, pdfY] = buildDisplayToPdfMatrix(
        invTransform,
        curDispX,
        curDispY,
        ux,
        uy
      );
      const spacingPts =
        letterSpacingEm && letterSpacingEm >= 0.025
          ? Number((letterSpacingEm * fontSizePts).toFixed(3))
          : 0;
      const hexStr = seg.latinGids
        .map((g) => g.gid.toString(16).padStart(4, '0'))
        .join('');
      const tcLine = spacingPts !== 0 ? `${spacingPts} Tc\n` : '';
      ops += `BT\n/${seg.fontItem.resKey} ${fontSizePts.toFixed(2)} Tf\n${tcLine}`;
      ops += `${tmA.toFixed(4)} ${tmB.toFixed(4)} ${tmC.toFixed(4)} ${tmD.toFixed(4)} ${pdfX.toFixed(3)} ${pdfY.toFixed(3)} Tm <${hexStr}> Tj\nET\n`;
      curDispX += ux * seg.totalWidthPts;
      curDispY += uy * seg.totalWidthPts;
    }
  }

  ops += 'Q\n';
  return { ops, usedFallbackFont: true };
}

function decodeDataUrlBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Measures exact visual width in PDF points using HarfBuzz for Devanagari and
 * page/Noto glyph advances for Latin scripts so word-wrapping matches final vector output.
 */
async function measureMuPdfLineWidthPts(opts: {
  mupdf: MupdfModule;
  doc: MupdfType.PDFDocument;
  fontCache: Map<UnicodeFontKey, DocFontCacheItem>;
  pageFontsBeforeRedact?: ReturnType<typeof inspectPageFontsBeforeRedact>;
  text: string;
  mupdfFontName?: string;
  fontSizePts: number;
  family: PdfStandardFont;
  isBold: boolean;
  fontWeight?: PdfFontWeight;
  letterSpacingEm?: number;
}): Promise<number> {
  const { text, fontSizePts, family, isBold, fontWeight, mupdfFontName, letterSpacingEm = 0 } = opts;
  if (!text) return 0;

  const resolvedW = resolveFontWeight(isBold, fontWeight);
  const latinKey = resolveLatinUnicodeFontKey(family, isBold, resolvedW);
  const devKey = resolveDevanagariFontKey(isBold, resolvedW);
  const latinFont =
    (await ensureFallbackMupdfFont(opts.mupdf, opts.doc, latinKey, opts.fontCache)) ||
    (await ensureFallbackMupdfFont(opts.mupdf, opts.doc, 'sans-regular', opts.fontCache));
  const devaFont = await ensureFallbackMupdfFont(opts.mupdf, opts.doc, devKey, opts.fontCache);

  // Check if page stext font applies directly cleanly
  let stextFont: MupdfType.Font | undefined;
  if (mupdfFontName && opts.pageFontsBeforeRedact) {
    const targetNorm = normalizeFontName(mupdfFontName);
    for (const [k, v] of opts.pageFontsBeforeRedact.stextFontByName.entries()) {
      if (k.replace(/[-_,\s]+/g, '') === targetNorm) {
        stextFont = v;
        break;
      }
    }
  }

  let totalW = 0;
  const chars = Array.from(text);
  let i = 0;
  while (i < chars.length) {
    const cp0 = chars[i].codePointAt(0) ?? 32;
    const isDev = isDevanagariCodePoint(cp0);
    let run = chars[i];
    i++;
    while (i < chars.length) {
      const cp = chars[i].codePointAt(0) ?? 32;
      const d = isDevanagariCodePoint(cp);
      if (isDev && (d || cp === 0x20 || cp === 0xa0)) {
        const nextCp = i + 1 < chars.length ? chars[i + 1].codePointAt(0) ?? 32 : 0;
        if (cp === 0x20 && !isDevanagariCodePoint(nextCp)) break;
        run += chars[i];
        i++;
      } else if (!isDev && !d) {
        run += chars[i];
        i++;
      } else {
        break;
      }
    }

    if (isDev && devaFont) {
      const shaped = await shapeTextWithHarfBuzz(run, devaFont.ttfBytes, devaFont.resKey, fontSizePts);
      totalW += shaped.totalAdvancePts;
    } else {
      const spacingExtra = letterSpacingEm >= 0.025 ? letterSpacingEm * fontSizePts : 0;
      for (const ch of Array.from(run)) {
        const cp = ch.codePointAt(0) ?? 32;
        if (stextFont && (!isBold || latinFont?.resKey.includes('bold'))) {
          const gid = stextFont.encodeCharacter(cp);
          if (gid > 0) {
            totalW += Math.max(0, stextFont.advanceGlyph(gid) * fontSizePts) + spacingExtra;
            continue;
          }
        }
        if (latinFont) {
          const gid = latinFont.mupdfFont.encodeCharacter(cp);
          if (gid > 0) {
            totalW += Math.max(0, latinFont.mupdfFont.advanceGlyph(gid) * fontSizePts) + spacingExtra;
            continue;
          }
        }
        totalW += fontSizePts * 0.52;
      }
    }
  }
  return totalW;
}

/**
 * Word-wraps multi-line address/paragraph text strictly within maxWidthPts (preventing overflow into QR codes
 * or word truncation), breaking long unbroken tokens cleanly only at character boundaries.
 */
async function wrapParagraphLinesForPdf(opts: {
  mupdf: MupdfModule;
  doc: MupdfType.PDFDocument;
  fontCache: Map<UnicodeFontKey, DocFontCacheItem>;
  pageFontsBeforeRedact?: ReturnType<typeof inspectPageFontsBeforeRedact>;
  text: string;
  firstLineMaxWidthPts: number;
  maxWidthPts: number;
  mupdfFontName?: string;
  fontSizePts: number;
  family: PdfStandardFont;
  isBold: boolean;
  fontWeight?: PdfFontWeight;
  letterSpacingEm?: number;
}): Promise<string[]> {
  const { text, firstLineMaxWidthPts, maxWidthPts } = opts;
  const rawParagraphs = text.replace(/\r\n/g, '\n').split('\n');
  const wrapped: string[] = [];

  const measure = (s: string) =>
    measureMuPdfLineWidthPts({
      mupdf: opts.mupdf,
      doc: opts.doc,
      fontCache: opts.fontCache,
      pageFontsBeforeRedact: opts.pageFontsBeforeRedact,
      text: s,
      mupdfFontName: opts.mupdfFontName,
      fontSizePts: opts.fontSizePts,
      family: opts.family,
      isBold: opts.isBold,
      fontWeight: opts.fontWeight,
      letterSpacingEm: opts.letterSpacingEm,
    });

  for (const para of rawParagraphs) {
    const clean = para.trimEnd();
    if (!clean.trim()) {
      wrapped.push('');
      continue;
    }

    const words = clean.trimStart().split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const limit = wrapped.length === 0 ? firstLineMaxWidthPts : maxWidthPts;
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if ((await measure(candidate)) <= limit + 0.6) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        wrapped.push(currentLine);
        currentLine = '';
      }

      const newLimit = wrapped.length === 0 ? firstLineMaxWidthPts : maxWidthPts;
      if ((await measure(word)) <= newLimit + 0.6) {
        currentLine = word;
      } else {
        // Split extra-long single token cleanly on codepoint boundaries
        let chunk = '';
        for (const ch of Array.from(word)) {
          const testChunk = chunk + ch;
          const lim = wrapped.length === 0 ? firstLineMaxWidthPts : maxWidthPts;
          if (chunk && (await measure(testChunk)) > lim + 0.4) {
            wrapped.push(chunk);
            chunk = ch;
          } else {
            chunk = testChunk;
          }
        }
        currentLine = chunk;
      }
    }

    if (currentLine) {
      wrapped.push(currentLine);
    }
  }

  return wrapped;
}

function getLineRedactionRect(
  line: { nx: number; ny: number; nw: number; nh: number; charBoxes?: DetectedCharBox[] },
  bx0: number,
  by0: number,
  vw: number,
  vh: number
): [number, number, number, number] {
  const boxes = line.charBoxes || [];
  const nonSpace = boxes.filter((ch) => ch.c.trim().length > 0);
  const src = nonSpace.length > 0 ? nonSpace : boxes;
  let rx0: number;
  let ry0: number;
  let rx1: number;
  let ry1: number;
  if (src.length > 0) {
    rx0 = Math.min(...src.map((ch) => ch.x0)) + bx0 + 0.15;
    ry0 = Math.min(...src.map((ch) => ch.y0)) + by0 + 0.4;
    rx1 = Math.max(...src.map((ch) => ch.x1)) + bx0 + 0.3;
    ry1 = Math.max(...src.map((ch) => ch.y1)) + by0 - 0.4;
  } else {
    rx0 = line.nx * vw + bx0 + 0.15;
    ry0 = line.ny * vh + by0 + 0.4;
    rx1 = (line.nx + line.nw) * vw + bx0 + 0.3;
    ry1 = (line.ny + line.nh) * vh + by0 - 0.4;
  }
  if (ry1 <= ry0) {
    const midY = (ry0 + ry1) * 0.5;
    ry0 = midY - 0.5;
    ry1 = midY + 0.5;
  }
  return [rx0, ry0, Math.max(rx0 + 0.5, rx1), ry1];
}

function synthesizePatchFromSpan(span: DetectedTextSpan): TextEditPatch {
  return {
    id: span.id,
    spanId: span.id,
    pageIndex: span.pageIndex,
    nx: span.nx,
    ny: span.ny,
    nw: span.nw,
    nh: span.nh,
    originalText: span.str,
    newText: span.str,
    fontSizePts: span.fontSizePts,
    fontFamily: span.fontFamily,
    fontWeight: span.fontWeight,
    isBold: span.isBold,
    isItalic: span.isItalic,
    textColor: span.textColor,
    bgColor: span.bgColor,
    baselineOffsetRatio: span.baselineOffsetRatio,
    letterSpacingEm: span.letterSpacingEm,
    lineHeightRatio: span.lineHeightRatio,
    deleted: false,
    isOcrSpan: span.isOcrSpan,
    mupdfFontName: span.mupdfFontName,
    dirX: span.dirX,
    dirY: span.dirY,
    baselineOriginX: span.baselineOriginX,
    baselineOriginY: span.baselineOriginY,
    charBoxes: span.charBoxes,
    isParagraph: span.isParagraph,
    maxWidthPts: span.maxWidthPts,
    lineHeightPts: span.lineHeightPts,
    paragraphLines: span.paragraphLines,
  };
}

/**
 * Rewrites text runs, placed objects, backgrounds, and redactions directly onto one MuPDF PDFPage.
 */
async function rewritePageInMuPdf(opts: {
  mupdf: MupdfModule;
  doc: MupdfType.PDFDocument;
  page: MupdfType.PDFPage;
  patches: TextEditPatch[];
  activeHideSpanId?: string | null;
  activeHideSpan?: DetectedTextSpan | null;
  pageObjects: EditorObject[];
  fontCache: Map<UnicodeFontKey, DocFontCacheItem>;
  skipRedactionsOnPreview?: boolean;
}): Promise<{ usedFallbackFont: boolean }> {
  const { mupdf, doc, page, patches, activeHideSpanId, activeHideSpan, pageObjects, fontCache } = opts;
  const pageDict = page.getObject().resolve();
  const bounds = page.getBounds();
  const bx0 = bounds[0];
  const by0 = bounds[1];
  const vw = Math.max(1, bounds[2] - bx0);
  const vh = Math.max(1, bounds[3] - by0);
  const invTransform = mupdf.Matrix.invert(page.getTransform());

  // Capture page font table + observed glyph map BEFORE redactions mutate /Resources/Font
  const pageFontsBeforeRedact = inspectPageFontsBeforeRedact(page);
  let usedFallbackFont = false;

  // 0. Draw cleaned scan backgrounds underneath everything if present
  const cleanBgs = pageObjects.filter((o) => o.id.startsWith('clean-bg-') && o.imageDataUrl);
  if (cleanBgs.length > 0) {
    const xObjDict = getPageDictResourceSubdict(doc, pageDict, 'XObject');
    for (let i = 0; i < cleanBgs.length; i++) {
      const bg = cleanBgs[i];
      if (!bg.imageDataUrl) continue;
      try {
        const imgBytes = decodeDataUrlBytes(bg.imageDataUrl);
        const img = new mupdf.Image(imgBytes);
        const imgRef = doc.addImage(img);
        img.destroy();
        const key = `G95_BG_${i}`;
        xObjDict.put(key, imgRef);
        const pdfBotX = bg.nx * vw + bx0;
        const pdfBotY = (bg.ny + bg.nh) * vh + by0;
        const [a, b, c, d, tx, ty] = buildDisplayToPdfMatrix(invTransform, pdfBotX, pdfBotY, 1, 0);
        const sx = bg.nw * vw;
        const sy = bg.nh * vh;
        const cmStr = `${(a * sx).toFixed(3)} ${(b * sx).toFixed(3)} ${(c * sy).toFixed(3)} ${(d * sy).toFixed(3)} ${tx.toFixed(3)} ${ty.toFixed(3)} cm`;
        appendStreamToPageContents(doc, pageDict, `q\n${cmStr}\n/${key} Do\nQ\n`, true);
      } catch {
        // ignore invalid cleaned background image
      }
    }
  }

  // 1. Apply surgical C++ text redactions (REDACT_TEXT_REMOVE ONLY, zero whiteout boxes!)
  interface PreparedTextDraw {
    patch: TextEditPatch;
    textToRender: string;
    originX: number;
    originY: number;
    rectDisplay: [number, number, number, number];
  }

  const textDraws: PreparedTextDraw[] = [];
  let hasAnyRedaction = false;

  const effectivePatches: TextEditPatch[] = [...patches];
  if (
    activeHideSpanId &&
    activeHideSpan &&
    !effectivePatches.some((p) => p.spanId === activeHideSpanId)
  ) {
    effectivePatches.push(synthesizePatchFromSpan(activeHideSpan));
  }

  for (const patch of effectivePatches) {
    const isActivelyEditing = Boolean(activeHideSpanId && patch.spanId === activeHideSpanId);
    const isChanged =
      patch.deleted || patch.newText !== patch.originalText || Boolean(patch.styleChanged);
    if (!isChanged && !isActivelyEditing) continue;

    if (patch.isOcrSpan) {
      if (!isActivelyEditing) {
        const baselineRatio = patch.baselineOffsetRatio ?? 0.82;
        if (patch.isParagraph && patch.paragraphLines && patch.paragraphLines.length > 0) {
          const origLines = patch.paragraphLines;
          const lineStepPts = patch.lineHeightPts || patch.fontSizePts * 1.24;
          const colMaxW = patch.maxWidthPts || patch.nw * vw;
          const wrapped = patch.deleted
            ? []
            : await wrapParagraphLinesForPdf({
                mupdf,
                doc,
                fontCache,
                text: patch.newText,
                firstLineMaxWidthPts: colMaxW,
                maxWidthPts: colMaxW,
                mupdfFontName: patch.mupdfFontName,
                fontSizePts: Math.max(4.5, patch.fontSizePts),
                family: patch.fontFamily,
                isBold: patch.isBold,
                fontWeight: patch.fontWeight,
                letterSpacingEm: patch.letterSpacingEm,
              });
          const anchor0 = origLines[0];
          const baseOx = anchor0.baselineOriginX ?? anchor0.nx * vw;
          const baseOy =
            anchor0.baselineOriginY ?? (anchor0.ny + anchor0.nh * (anchor0.baselineOffsetRatio ?? 0.82)) * vh;
          const rX0 = patch.nx * vw + bx0;
          const rY0 = patch.ny * vh + by0;
          const rX1 = (patch.nx + patch.nw) * vw + bx0;
          const rY1 = Math.max(
            (patch.ny + patch.nh) * vh + by0,
            baseOy + by0 + Math.max(1, wrapped.length) * lineStepPts
          );
          if (wrapped.length === 0) {
            textDraws.push({
              patch,
              textToRender: '',
              originX: baseOx + bx0,
              originY: baseOy + by0,
              rectDisplay: [rX0, rY0, rX1, rY1],
            });
          } else {
            for (let li = 0; li < wrapped.length; li++) {
              textDraws.push({
                patch,
                textToRender: wrapped[li],
                originX: baseOx + bx0,
                originY: baseOy + li * lineStepPts + by0,
                rectDisplay: li === 0 ? [rX0, rY0, rX1, rY1] : [0, 0, 0, 0],
              });
            }
          }
        } else {
          const rX0 = patch.nx * vw + bx0;
          const rY0 = patch.ny * vh + by0;
          const rX1 = (patch.nx + patch.nw) * vw + bx0;
          const rY1 = (patch.ny + patch.nh) * vh + by0;
          textDraws.push({
            patch,
            textToRender: patch.deleted ? '' : patch.newText,
            originX: (patch.baselineOriginX ?? patch.nx * vw) + bx0,
            originY: (patch.baselineOriginY ?? (patch.ny + patch.nh * baselineRatio) * vh) + by0,
            rectDisplay: [rX0, rY0, rX1, rY1],
          });
        }
      }
      continue;
    }

    // Native vector PDF paragraph block: group-aware redaction & wrapped reflow inside column width
    if (patch.isParagraph && patch.paragraphLines && patch.paragraphLines.length > 0) {
      const origLines: DetectedParagraphLine[] = patch.paragraphLines;
      const rawNewLines = patch.deleted ? [] : patch.newText.replace(/\r\n/g, '\n').split('\n');
      let firstDiffLine = 0;

      if (!isActivelyEditing && !patch.deleted && !patch.styleChanged) {
        while (
          firstDiffLine < origLines.length &&
          firstDiffLine < rawNewLines.length &&
          rawNewLines[firstDiffLine] === origLines[firstDiffLine].str
        ) {
          firstDiffLine++;
        }
        // Only leave all lines intact if literally identical (should already be caught above)
        if (firstDiffLine >= origLines.length && rawNewLines.length === origLines.length) {
          continue;
        }
      }

      const startRedactIdx = isActivelyEditing ? 0 : Math.min(firstDiffLine, origLines.length - 1);
      for (let li = startRedactIdx; li < origLines.length; li++) {
        const rect = getLineRedactionRect(origLines[li], bx0, by0, vw, vh);
        const annot = page.createAnnotation('Redact');
        annot.setRect(rect);
        annot.update();
        hasAnyRedaction = true;
      }

      if (!isActivelyEditing && !patch.deleted) {
        const tailParagraphText = rawNewLines.slice(firstDiffLine).join('\n');
        if (tailParagraphText.trim().length > 0) {
          const anchorIdx = Math.min(firstDiffLine, origLines.length - 1);
          const anchorLine = origLines[anchorIdx];
          const baselineRatio = anchorLine.baselineOffsetRatio ?? patch.baselineOffsetRatio ?? 0.82;
          const anchorOx = anchorLine.baselineOriginX ?? anchorLine.nx * vw;
          const anchorOy =
            anchorLine.baselineOriginY ?? (anchorLine.ny + anchorLine.nh * baselineRatio) * vh;

          const dirX = patch.dirX ?? anchorLine.dirX ?? 1;
          const dirY = patch.dirY ?? anchorLine.dirY ?? 0;
          const dLen = Math.hypot(dirX, dirY) || 1;
          const ux = dirX / dLen;
          const uy = dirY / dLen;
          // Perpendicular downward line-step vector in display coords (for horizontal (1,0) -> (0,+1))
          const perpX = -uy;
          const perpY = ux;
          const lineStepPts = patch.lineHeightPts || patch.fontSizePts * 1.24;

          const startLineX =
            firstDiffLine > origLines.length - 1 && origLines.length > 0
              ? (origLines[origLines.length - 1].baselineOriginX ?? origLines[origLines.length - 1].nx * vw) +
                perpX * lineStepPts * (firstDiffLine - (origLines.length - 1))
              : anchorOx;
          const startLineY =
            firstDiffLine > origLines.length - 1 && origLines.length > 0
              ? (origLines[origLines.length - 1].baselineOriginY ??
                  (origLines[origLines.length - 1].ny +
                    origLines[origLines.length - 1].nh *
                      (origLines[origLines.length - 1].baselineOffsetRatio ?? 0.82)) *
                    vh) +
                perpY * lineStepPts * (firstDiffLine - (origLines.length - 1))
              : anchorOy;

          const colMaxW = patch.maxWidthPts || Math.max(40, patch.nw * vw);
          const wrappedLines = await wrapParagraphLinesForPdf({
            mupdf,
            doc,
            fontCache,
            pageFontsBeforeRedact,
            text: tailParagraphText,
            firstLineMaxWidthPts: colMaxW,
            maxWidthPts: colMaxW,
            mupdfFontName: patch.mupdfFontName,
            fontSizePts: Math.max(4.5, patch.fontSizePts),
            family: patch.fontFamily,
            isBold: patch.isBold,
            fontWeight: patch.fontWeight,
            letterSpacingEm: patch.letterSpacingEm,
          });

          for (let wi = 0; wi < wrappedLines.length; wi++) {
            const wText = wrappedLines[wi];
            if (!wText.trim()) continue;
            textDraws.push({
              patch,
              textToRender: wText,
              originX: startLineX + perpX * wi * lineStepPts + bx0,
              originY: startLineY + perpY * wi * lineStepPts + by0,
              rectDisplay: [0, 0, 0, 0],
            });
          }
        }
      }
      continue;
    }

    // Standard single-line vector PDF span (redacts full charBoxes while actively typing!)
    let diff =
      isActivelyEditing || patch.deleted || patch.styleChanged
        ? {
            prefixLen: 0,
            newTailText: patch.deleted ? '' : patch.newText,
            charsToRemove: patch.charBoxes || [],
            originChar: patch.charBoxes?.[0] || null,
          }
        : computeMuPdfCharDiff(patch.originalText, patch.newText, patch.charBoxes, false);

    // If the fine-split tail (e.g. "2007" after "DOB: 04/08/") lacks a glyph like '7' in the subset PDF font,
    // roll back to whitespace/colon ("DOB: ") so "04/08/2007" draws in one uniform matched font!
    if (
      !isActivelyEditing &&
      !patch.deleted &&
      !patch.styleChanged &&
      diff.prefixLen > 0 &&
      diff.newTailText.trim().length > 0 &&
      !tryBuildOriginalFontOp(
        diff.newTailText,
        patch.mupdfFontName,
        patch.isBold,
        pageFontsBeforeRedact
      )
    ) {
      diff = computeMuPdfCharDiff(patch.originalText, patch.newText, patch.charBoxes, true);
    }

    const nonSpaceRemove = diff.charsToRemove.filter((ch) => ch.c.trim().length > 0);
    const removeSource = nonSpaceRemove.length > 0 ? nonSpaceRemove : diff.charsToRemove;

    let rx0: number;
    let ry0: number;
    let rx1: number;
    let ry1: number;
    if (removeSource.length > 0) {
      rx0 = Math.min(...removeSource.map((ch) => ch.x0)) + bx0 + 0.15;
      ry0 = Math.min(...removeSource.map((ch) => ch.y0)) + by0 + 0.4;
      rx1 = Math.max(...removeSource.map((ch) => ch.x1)) + bx0 + 0.3;
      ry1 = Math.max(...removeSource.map((ch) => ch.y1)) + by0 - 0.4;
    } else {
      rx0 = patch.nx * vw + bx0 + 0.15;
      ry0 = patch.ny * vh + by0 + 0.4;
      rx1 = (patch.nx + patch.nw) * vw + bx0 + 0.3;
      ry1 = (patch.ny + patch.nh) * vh + by0 - 0.4;
    }
    if (ry1 <= ry0) {
      const midY = (ry0 + ry1) * 0.5;
      ry0 = midY - 0.5;
      ry1 = midY + 0.5;
    }

    if (removeSource.length > 0 || patch.charBoxes === undefined) {
      const annot = page.createAnnotation('Redact');
      annot.setRect([rx0, ry0, Math.max(rx0 + 0.5, rx1), ry1]);
      annot.update();
      hasAnyRedaction = true;
    }

    if (!isActivelyEditing && !patch.deleted && diff.newTailText.trim().length > 0) {
      const baselineRatio = patch.baselineOffsetRatio ?? 0.82;
      const ox = diff.originChar?.ox ?? patch.baselineOriginX ?? patch.nx * vw;
      const oy =
        diff.originChar?.oy ?? patch.baselineOriginY ?? (patch.ny + patch.nh * baselineRatio) * vh;

      if (patch.maxWidthPts && patch.maxWidthPts > 20) {
        const lineStartX = patch.baselineOriginX ?? patch.nx * vw;
        const prefixAdv = Math.max(0, ox - lineStartX);
        const firstLim = Math.max(24, patch.maxWidthPts - prefixAdv);
        const wrapped = await wrapParagraphLinesForPdf({
          mupdf,
          doc,
          fontCache,
          pageFontsBeforeRedact,
          text: diff.newTailText,
          firstLineMaxWidthPts: firstLim,
          maxWidthPts: patch.maxWidthPts,
          mupdfFontName: patch.mupdfFontName,
          fontSizePts: Math.max(4.5, patch.fontSizePts),
          family: patch.fontFamily,
          isBold: patch.isBold,
          fontWeight: patch.fontWeight,
          letterSpacingEm: patch.letterSpacingEm,
        });
        const dirX = patch.dirX ?? 1;
        const dirY = patch.dirY ?? 0;
        const dLen = Math.hypot(dirX, dirY) || 1;
        const perpX = -(dirY / dLen);
        const perpY = dirX / dLen;
        const lineStepPts = patch.lineHeightPts || patch.fontSizePts * 1.24;

        for (let wi = 0; wi < wrapped.length; wi++) {
          const wText = wrapped[wi];
          if (!wText.trim()) continue;
          const xDisp = wi === 0 ? ox : lineStartX + perpX * wi * lineStepPts;
          const yDisp = oy + perpY * wi * lineStepPts;
          textDraws.push({
            patch,
            textToRender: wText,
            originX: xDisp + bx0,
            originY: yDisp + by0,
            rectDisplay: [rx0, ry0, rx1, ry1],
          });
        }
      } else {
        textDraws.push({
          patch,
          textToRender: diff.newTailText,
          originX: ox + bx0,
          originY: oy + by0,
          rectDisplay: [rx0, ry0, rx1, ry1],
        });
      }
    }
  }

  // Also redact any "redact" tool rectangles directly in C++ if present!
  const redactObjects = pageObjects.filter((o) => o.type === 'redact');
  for (const rObj of redactObjects) {
    const annot = page.createAnnotation('Redact');
    annot.setRect([
      rObj.nx * vw + bx0,
      rObj.ny * vh + by0,
      (rObj.nx + rObj.nw) * vw + bx0,
      (rObj.ny + rObj.nh) * vh + by0,
    ]);
    annot.update();
    hasAnyRedaction = true;
  }

  if (hasAnyRedaction && !opts.skipRedactionsOnPreview) {
    page.applyRedactions(
      false,
      mupdf.PDFPage.REDACT_IMAGE_NONE,
      mupdf.PDFPage.REDACT_LINE_ART_NONE,
      mupdf.PDFPage.REDACT_TEXT_REMOVE
    );
  }

  const pageFontDict = getPageDictResourceSubdict(doc, pageDict, 'Font');
  const pageExtGStateDict = getPageDictResourceSubdict(doc, pageDict, 'ExtGState');
  const pageXObjectDict = getPageDictResourceSubdict(doc, pageDict, 'XObject');

  // Re-draw explicit black redaction boxes ONLY for explicit Redact tool areas
  if (redactObjects.length > 0) {
    let redBoxesOp = 'q\n0 0 0 rg\n';
    for (const rObj of redactObjects) {
      const box = mapDisplayRectToPdfBox(
        invTransform,
        rObj.nx * vw + bx0,
        rObj.ny * vh + by0,
        (rObj.nx + rObj.nw) * vw + bx0,
        (rObj.ny + rObj.nh) * vh + by0
      );
      redBoxesOp += `${box.x.toFixed(3)} ${box.y.toFixed(3)} ${box.w.toFixed(3)} ${box.h.toFixed(3)} re f\n`;
    }
    redBoxesOp += 'Q\n';
    appendStreamToPageContents(doc, pageDict, redBoxesOp);
  }

  // 2. Write replacement vector text runs directly into PDF content stream
  let combinedTextOps = '';
  for (const item of textDraws) {
    const { patch, textToRender, originX, originY, rectDisplay } = item;
    if (patch.isOcrSpan && rectDisplay[2] > rectDisplay[0]) {
      const [br, bg, bb] = hexToRgbTuple(patch.bgColor || '#ffffff');
      const box = mapDisplayRectToPdfBox(
        invTransform,
        rectDisplay[0],
        rectDisplay[1],
        rectDisplay[2],
        rectDisplay[3]
      );
      combinedTextOps += `q\n${br} ${bg} ${bb} rg\n${box.x.toFixed(3)} ${box.y.toFixed(3)} ${box.w.toFixed(3)} ${box.h.toFixed(3)} re f\nQ\n`;
    }
    if (!textToRender.trim()) continue;

    const emitted = await emitVectorTextLineOps({
      mupdf,
      doc,
      pageFontDict,
      fontCache,
      pageFontsBeforeRedact: patch.isOcrSpan ? undefined : pageFontsBeforeRedact,
      text: textToRender,
      mupdfFontName: patch.mupdfFontName,
      styleChanged: patch.styleChanged,
      fontSizePts: Math.max(4.5, patch.fontSizePts),
      family: patch.fontFamily,
      isBold: patch.isBold,
      fontWeight: patch.fontWeight,
      colorHex: patch.textColor || '#000000',
      invTransform,
      originDisplayX: originX,
      originDisplayY: originY,
      dirX: patch.dirX ?? 1,
      dirY: patch.dirY ?? 0,
      letterSpacingEm: patch.letterSpacingEm || 0,
    });
    if (emitted.ops) combinedTextOps += emitted.ops;
    if (emitted.usedFallbackFont) usedFallbackFont = true;
  }

  if (combinedTextOps) {
    appendStreamToPageContents(doc, pageDict, combinedTextOps);
  }

  // 3. Draw annotations, freehand paths, placed text, stamps, images, and signatures
  const regularObjects = pageObjects.filter(
    (o) => !o.id.startsWith('clean-bg-') && o.type !== 'redact'
  );
  let objectOps = '';

  for (let objIdx = 0; objIdx < regularObjects.length; objIdx++) {
    const obj = regularObjects[objIdx];
    const x0 = obj.nx * vw + bx0;
    const y0 = obj.ny * vh + by0;
    const x1 = (obj.nx + obj.nw) * vw + bx0;
    const y1 = (obj.ny + obj.nh) * vh + by0;

    if (obj.type === 'whiteout') {
      const [fr, fg, fb] = hexToRgbTuple(obj.fillColor || '#ffffff');
      const box = mapDisplayRectToPdfBox(invTransform, x0, y0, x1, y1);
      objectOps += `q\n${fr} ${fg} ${fb} rg\n${box.x.toFixed(3)} ${box.y.toFixed(3)} ${box.w.toFixed(3)} ${box.h.toFixed(3)} re f\nQ\n`;
    } else if (obj.type === 'highlight') {
      const [fr, fg, fb] = hexToRgbTuple(obj.fillColor || '#fde047');
      const op = Math.max(0.05, Math.min(1, obj.opacity ?? 0.38));
      const gsKey = `G95_HL_${Math.round(op * 100)}`;
      const gs = doc.newDictionary();
      gs.put('Type', doc.newName('ExtGState'));
      gs.put('ca', op);
      gs.put('CA', op);
      pageExtGStateDict.put(gsKey, doc.addObject(gs));
      const box = mapDisplayRectToPdfBox(invTransform, x0, y0, x1, y1);
      objectOps += `q\n/${gsKey} gs\n${fr} ${fg} ${fb} rg\n${box.x.toFixed(3)} ${box.y.toFixed(3)} ${box.w.toFixed(3)} ${box.h.toFixed(3)} re f\nQ\n`;
    } else if (obj.type === 'rect') {
      const [sr, sg, sb] = hexToRgbTuple(obj.color || '#2563eb');
      const sw = obj.strokeWidth ?? 2;
      const box = mapDisplayRectToPdfBox(invTransform, x0, y0, x1, y1);
      const hasFill = obj.fillColor && obj.fillColor !== 'transparent';
      if (hasFill) {
        const [fr, fg, fb] = hexToRgbTuple(obj.fillColor!);
        const op = Math.max(0.05, Math.min(1, obj.opacity ?? 0.2));
        const gsKey = `G95_RF_${Math.round(op * 100)}`;
        const gs = doc.newDictionary();
        gs.put('Type', doc.newName('ExtGState'));
        gs.put('ca', op);
        gs.put('CA', op);
        pageExtGStateDict.put(gsKey, doc.addObject(gs));
        objectOps += `q\n/${gsKey} gs\n${fr} ${fg} ${fb} rg\n${box.x.toFixed(3)} ${box.y.toFixed(3)} ${box.w.toFixed(3)} ${box.h.toFixed(3)} re f\nQ\n`;
      }
      objectOps += `q\n${sw} w\n${sr} ${sg} ${sb} RG\n${box.x.toFixed(3)} ${box.y.toFixed(3)} ${box.w.toFixed(3)} ${box.h.toFixed(3)} re S\nQ\n`;
    } else if (obj.type === 'circle') {
      const [sr, sg, sb] = hexToRgbTuple(obj.color || '#2563eb');
      const sw = obj.strokeWidth ?? 2;
      const box = mapDisplayRectToPdfBox(invTransform, x0, y0, x1, y1);
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const rx = Math.max(1, box.w / 2);
      const ry = Math.max(1, box.h / 2);
      const k = 0.5522847498;
      const ox = rx * k;
      const oy = ry * k;
      const pathCmd =
        `${(cx + rx).toFixed(3)} ${cy.toFixed(3)} m\n` +
        `${(cx + rx).toFixed(3)} ${(cy + oy).toFixed(3)} ${(cx + ox).toFixed(3)} ${(cy + ry).toFixed(3)} ${cx.toFixed(3)} ${(cy + ry).toFixed(3)} c\n` +
        `${(cx - ox).toFixed(3)} ${(cy + ry).toFixed(3)} ${(cx - rx).toFixed(3)} ${(cy + oy).toFixed(3)} ${(cx - rx).toFixed(3)} ${cy.toFixed(3)} c\n` +
        `${(cx - rx).toFixed(3)} ${(cy - oy).toFixed(3)} ${(cx - ox).toFixed(3)} ${(cy - ry).toFixed(3)} ${cx.toFixed(3)} ${(cy - ry).toFixed(3)} c\n` +
        `${(cx + ox).toFixed(3)} ${(cy - ry).toFixed(3)} ${(cx + rx).toFixed(3)} ${(cy - oy).toFixed(3)} ${(cx + rx).toFixed(3)} ${cy.toFixed(3)} c\nh\n`;
      if (obj.fillColor && obj.fillColor !== 'transparent') {
        const [fr, fg, fb] = hexToRgbTuple(obj.fillColor);
        objectOps += `q\n${fr} ${fg} ${fb} rg\n${pathCmd}f\nQ\n`;
      }
      objectOps += `q\n${sw} w\n${sr} ${sg} ${sb} RG\n${pathCmd}S\nQ\n`;
    } else if (
      obj.type === 'line' &&
      obj.x1 !== undefined &&
      obj.y1 !== undefined &&
      obj.x2 !== undefined &&
      obj.y2 !== undefined
    ) {
      const [sr, sg, sb] = hexToRgbTuple(obj.color || '#2563eb');
      const sw = obj.strokeWidth ?? 2.5;
      const p1x = (obj.x1 * vw + bx0) * invTransform[0] + (obj.y1 * vh + by0) * invTransform[2] + invTransform[4];
      const p1y = (obj.x1 * vw + bx0) * invTransform[1] + (obj.y1 * vh + by0) * invTransform[3] + invTransform[5];
      const p2x = (obj.x2 * vw + bx0) * invTransform[0] + (obj.y2 * vh + by0) * invTransform[2] + invTransform[4];
      const p2y = (obj.x2 * vw + bx0) * invTransform[1] + (obj.y2 * vh + by0) * invTransform[3] + invTransform[5];
      objectOps += `q\n1 J\n${sw} w\n${sr} ${sg} ${sb} RG\n${p1x.toFixed(3)} ${p1y.toFixed(3)} m ${p2x.toFixed(3)} ${p2y.toFixed(3)} l S\nQ\n`;
    } else if (obj.type === 'draw' && obj.points && obj.points.length > 1) {
      const [sr, sg, sb] = hexToRgbTuple(obj.color || '#2563eb');
      const sw = obj.strokeWidth ?? 2.5;
      objectOps += `q\n1 J\n1 j\n${sw} w\n${sr} ${sg} ${sb} RG\n`;
      for (let k = 0; k < obj.points.length; k++) {
        const px = obj.points[k].x * vw + bx0;
        const py = obj.points[k].y * vh + by0;
        const tx = px * invTransform[0] + py * invTransform[2] + invTransform[4];
        const ty = px * invTransform[1] + py * invTransform[3] + invTransform[5];
        objectOps += `${tx.toFixed(3)} ${ty.toFixed(3)} ${k === 0 ? 'm' : 'l'}\n`;
      }
      objectOps += 'S\nQ\n';
    } else if (obj.type === 'text' && obj.text) {
      const fontSize = obj.fontSizePts ?? 14;
      const textLines = obj.text.split('\n');
      const lineHeight = fontSize * 1.25;
      for (let li = 0; li < textLines.length; li++) {
        const dispY = y0 + fontSize + li * lineHeight;
        const emitted = await emitVectorTextLineOps({
          mupdf,
          doc,
          pageFontDict,
          fontCache,
          text: textLines[li],
          fontSizePts: fontSize,
          family: obj.fontFamily || 'helvetica',
          isBold: Boolean(obj.isBold),
          fontWeight: obj.fontWeight,
          colorHex: obj.color || '#111827',
          invTransform,
          originDisplayX: x0 + 2,
          originDisplayY: dispY,
        });
        if (emitted.ops) objectOps += emitted.ops;
        if (emitted.usedFallbackFont) usedFallbackFont = true;
      }
    } else if (obj.type === 'image' && obj.imageDataUrl) {
      try {
        const imgBytes = decodeDataUrlBytes(obj.imageDataUrl);
        const img = new mupdf.Image(imgBytes);
        const imgRef = doc.addImage(img);
        img.destroy();
        const key = `G95_IMG_${objIdx}_${Date.now() % 10000}`;
        pageXObjectDict.put(key, imgRef);

        let gsCmd = '';
        if (obj.isSignature) {
          const gsKey = 'G95_MUL';
          if (pageExtGStateDict.get(gsKey).isNull()) {
            const gs = doc.newDictionary();
            gs.put('Type', doc.newName('ExtGState'));
            gs.put('BM', doc.newName('Multiply'));
            pageExtGStateDict.put(gsKey, doc.addObject(gs));
          }
          gsCmd = `/${gsKey} gs\n`;
        }

        const [a, b, c, d, tx, ty] = buildDisplayToPdfMatrix(invTransform, x0, y1, 1, 0);
        const sx = Math.max(8, x1 - x0);
        const sy = Math.max(8, y1 - y0);
        const cmStr = `${(a * sx).toFixed(3)} ${(b * sx).toFixed(3)} ${(c * sy).toFixed(3)} ${(d * sy).toFixed(3)} ${tx.toFixed(3)} ${ty.toFixed(3)} cm`;
        objectOps += `q\n${gsCmd}${cmStr}\n/${key} Do\nQ\n`;
      } catch {
        // skip corrupt image payload cleanly
      }
    }
  }

  if (objectOps) {
    appendStreamToPageContents(doc, pageDict, objectOps);
  }

  return { usedFallbackFont };
}

/**
 * Renders a live page preview bitmap directly through MuPDF C++ WASM after applying all committed
 * vector text content-stream rewrites and redacting any currently focused inline edit span (with ZERO whiteout boxes).
 */
export async function renderEditedMupdfPageForPreview(opts: {
  pdfBytes: Uint8Array;
  pageIndex: number;
  rotationDelta: number;
  patches: TextEditPatch[];
  activeHideSpanId?: string | null;
  activeHideSpan?: DetectedTextSpan | null;
  canvas: HTMLCanvasElement;
  scale?: number;
  renderDpr?: number;
  maxBitmapEdge?: number;
}): Promise<{ width: number; height: number; scale: number; dpr: number }> {
  const { mupdf, doc } = await openMupdfPdf(opts.pdfBytes);
  try {
    const fontCache = new Map<UnicodeFontKey, DocFontCacheItem>();
    return await new Promise<{ width: number; height: number; scale: number; dpr: number }>(
      (resolve, reject) => {
        (async () => {
          try {
            const cleanDelta = ((opts.rotationDelta % 360) + 360) % 360;
            const pageDict = doc.findPage(opts.pageIndex).resolve();
            if (cleanDelta !== 0) {
              const origRotObj = pageDict.get('Rotate');
              const origRot = origRotObj.isNumber() ? origRotObj.asNumber() : 0;
              pageDict.put('Rotate', (((origRot + cleanDelta) % 360) + 360) % 360);
            }
            const page = doc.loadPage(opts.pageIndex);
            try {
              await rewritePageInMuPdf({
                mupdf,
                doc,
                page,
                patches: opts.patches,
                activeHideSpanId: opts.activeHideSpanId,
                activeHideSpan: opts.activeHideSpan,
                pageObjects: [],
                fontCache,
              });
              const dims = renderMupdfPageInstanceToCanvas(
                mupdf,
                page,
                opts.canvas,
                opts.scale ?? 1,
                opts.renderDpr,
                opts.maxBitmapEdge
              );
              resolve(dims);
            } finally {
              page.destroy();
            }
          } catch (e) {
            reject(e);
          }
        })();
      }
    );
  } finally {
    doc.destroy();
  }
}

/**
 * Full C++ MuPDF export engine:
 * - Reorders/deletes/rotates/crops pages cleanly without rasterizing untouched vector paths/waves/images
 * - Modifies edited PDF text objects in-place via MuPDF C++ content-stream rewriting + fallback TTF/HarfBuzz
 * - Subsets embedded fallback fonts and writes clean/incremental PDF output directly from C++.
 */
export async function exportEditedPdfWithMupdf(
  originalBytes: Uint8Array,
  snapshot: EditorSnapshot
): Promise<Uint8Array> {
  const { mupdf, doc } = await openMupdfPdf(originalBytes);
  try {
    const targetIndices = snapshot.pages.map((p) => p.originalPageIndex);
    const totalOrig = doc.countPages();
    const isIdentityOrder =
      targetIndices.length === totalOrig && targetIndices.every((v, idx) => v === idx);
    const hasDuplicates = new Set(targetIndices).size !== targetIndices.length;
    let docStructureChanged = !isIdentityOrder;

    if (!isIdentityOrder && !hasDuplicates && targetIndices.length > 0) {
      doc.rearrangePages(targetIndices);
    } else if (hasDuplicates && targetIndices.length > 0) {
      const cloneDoc = mupdf.Document.openDocument(originalBytes, 'application/pdf').asPDF()!;
      try {
        while (doc.countPages() > 0) doc.deletePage(0);
        for (let k = 0; k < targetIndices.length; k++) {
          doc.graftPage(-1, cloneDoc, targetIndices[k]);
        }
      } finally {
        cloneDoc.destroy();
      }
    }

    const totalOutPages = snapshot.pages.length;
    const fontCache = new Map<UnicodeFontKey, DocFontCacheItem>();
    let anyFallbackFontUsed = false;

    for (let i = 0; i < totalOutPages; i++) {
      if (i > 0) await yieldToUiThread();

      const pageState = snapshot.pages[i];
      const pagePatches = Object.values(snapshot.textPatches).filter(
        (p) =>
          p.pageIndex === pageState.originalPageIndex &&
          (p.deleted || p.newText !== p.originalText || Boolean(p.styleChanged))
      );
      const pageObjects = snapshot.objects.filter(
        (o) => o.pageIndex === pageState.originalPageIndex
      );

      if (pageState.rotationDelta !== 0) {
        docStructureChanged = true;
      }

      // Apply rotation permanently onto page dict before loading for export
      await withPageRotationDeltaAsync(
        doc,
        i,
        pageState.rotationDelta,
        async (page) => {
          const pageDict = page.getObject().resolve();
          const res = await rewritePageInMuPdf({
            mupdf,
            doc,
            page,
            patches: pagePatches,
            pageObjects,
            fontCache,
          });
          if (res.usedFallbackFont) anyFallbackFontUsed = true;

          // Crop Box
          if (pageState.crop) {
            docStructureChanged = true;
            const b = page.getBounds();
            const pw = b[2] - b[0];
            const ph = b[3] - b[1];
            const inv = mupdf.Matrix.invert(page.getTransform());
            const cropBox = mapDisplayRectToPdfBox(
              inv,
              b[0] + pageState.crop.left * pw,
              b[1] + pageState.crop.top * ph,
              b[0] + (1 - pageState.crop.right) * pw,
              b[1] + (1 - pageState.crop.bottom) * ph
            );
            const r: [number, number, number, number] = [
              cropBox.x,
              cropBox.y,
              Math.max(cropBox.x + 20, cropBox.x + cropBox.w),
              Math.max(cropBox.y + 20, cropBox.y + cropBox.h),
            ];
            page.setPageBox('CropBox', r);
            page.setPageBox('MediaBox', r);
          }

          // Watermark & Page Numbers on updated crop/bounds
          const ab = page.getBounds();
          const abx0 = ab[0];
          const aby0 = ab[1];
          const aw = ab[2] - abx0;
          const ah = ab[3] - aby0;
          const inv = mupdf.Matrix.invert(page.getTransform());
          const pageFontDict = getPageDictResourceSubdict(doc, pageDict, 'Font');
          const pageExtGStateDict = getPageDictResourceSubdict(doc, pageDict, 'ExtGState');

          let overlayOps = '';
          if (snapshot.watermark.enabled && snapshot.watermark.text.trim()) {
            const rad = (-snapshot.watermark.rotation * Math.PI) / 180;
            const emWm = await emitVectorTextLineOps({
              mupdf,
              doc,
              pageFontDict,
              fontCache,
              text: snapshot.watermark.text.trim(),
              fontSizePts: snapshot.watermark.fontSize,
              family: 'helvetica',
              isBold: true,
              fontWeight: 700,
              colorHex: snapshot.watermark.color,
              invTransform: inv,
              originDisplayX: abx0 + aw * 0.5,
              originDisplayY: aby0 + ah * 0.5,
              dirX: Math.cos(rad),
              dirY: Math.sin(rad),
              centerAtOrigin: true,
              opacity: Math.max(0.05, Math.min(1, snapshot.watermark.opacity)),
              pageExtGStateDict,
            });
            if (emWm.ops) overlayOps += emWm.ops;
            if (emWm.usedFallbackFont) anyFallbackFontUsed = true;
          }

          if (snapshot.pageNumbers.enabled) {
            const num = snapshot.pageNumbers.startFrom + i;
            const label =
              snapshot.pageNumbers.format === 'page-of-total'
                ? `Page ${num} of ${totalOutPages + snapshot.pageNumbers.startFrom - 1}`
                : `${num}`;
            const margin = 24;
            let px = abx0 + aw * 0.5;
            let py = aby0 + ah - margin;
            let centered = true;

            switch (snapshot.pageNumbers.position) {
              case 'bottom-left':
                px = abx0 + margin;
                centered = false;
                break;
              case 'bottom-right':
                px = abx0 + aw - margin - label.length * snapshot.pageNumbers.fontSize * 0.52;
                centered = false;
                break;
              case 'top-center':
                py = aby0 + margin + snapshot.pageNumbers.fontSize;
                centered = true;
                break;
              case 'top-right':
                px = abx0 + aw - margin - label.length * snapshot.pageNumbers.fontSize * 0.52;
                py = aby0 + margin + snapshot.pageNumbers.fontSize;
                centered = false;
                break;
              default:
                break;
            }

            const emPn = await emitVectorTextLineOps({
              mupdf,
              doc,
              pageFontDict,
              fontCache,
              text: label,
              fontSizePts: snapshot.pageNumbers.fontSize,
              family: 'helvetica',
              isBold: false,
              fontWeight: 400,
              colorHex: snapshot.pageNumbers.color,
              invTransform: inv,
              originDisplayX: px,
              originDisplayY: py,
              centerAtOrigin: centered,
            });
            if (emPn.ops) overlayOps += emPn.ops;
            if (emPn.usedFallbackFont) anyFallbackFontUsed = true;
          }

          if (overlayOps) {
            appendStreamToPageContents(doc, pageDict, overlayOps);
          }
        },
        true
      );
    }

    if (anyFallbackFontUsed) {
      doc.subsetFonts();
    }

    const canIncremental =
      !docStructureChanged && !anyFallbackFontUsed && doc.canBeSavedIncrementally();
    const outBuf = doc.saveToBuffer(
      canIncremental ? 'incremental' : 'compress,garbage'
    );
    try {
      return outBuf.asUint8Array().slice();
    } finally {
      outBuf.destroy();
    }
  } finally {
    doc.destroy();
  }
}
