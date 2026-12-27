import type * as MupdfType from 'mupdf';
import type {
  DetectedCharBox,
  DetectedImageFrame,
  DetectedParagraphLine,
  DetectedTextSpan,
  PdfFontWeight,
  PdfStandardFont,
} from '../types/pdf';
import { loadMupdf, type MupdfModule } from './mupdfLoader';
import { sampleColorsFromCanvas } from './textDetection';
import { measureTextWidthPts } from './surgicalDiff';
import { containsDevanagari } from './unicodePdfFonts';

const canvasRenderSeqMap = new WeakMap<HTMLCanvasElement, number>();

export class MupdfPasswordError extends Error {
  readonly code: 'need-password' | 'incorrect-password';
  constructor(code: 'need-password' | 'incorrect-password', message?: string) {
    super(message || (code === 'incorrect-password' ? 'Incorrect PDF password' : 'Password required'));
    this.name = 'MupdfPasswordError';
    this.code = code;
  }
}

export function isMupdfPasswordError(err: unknown): 'need-password' | 'incorrect-password' | null {
  if (err instanceof MupdfPasswordError) return err.code;
  if (!err || typeof err !== 'object') return null;
  const e = err as { message?: string; name?: string };
  const msg = String(e.message || '');
  if (e.name === 'MupdfPasswordError' || /MUPDF_INCORRECT_PASSWORD/i.test(msg)) {
    return 'incorrect-password';
  }
  if (/MUPDF_NEED_PASSWORD|encrypted|password/i.test(msg)) {
    return /incorrect/i.test(msg) ? 'incorrect-password' : 'need-password';
  }
  return null;
}

/**
 * Opens a PDF buffer inside C++ MuPDF WebAssembly and validates optional password protection.
 */
export async function openMupdfPdf(
  bytes: Uint8Array,
  password?: string
): Promise<{ mupdf: MupdfModule; doc: MupdfType.PDFDocument }> {
  const mupdf = await loadMupdf();
  const opened = mupdf.Document.openDocument(bytes, 'application/pdf');
  const doc = opened.asPDF();
  if (!doc) {
    opened.destroy();
    throw new Error('The selected file is not a valid PDF document.');
  }

  if (doc.needsPassword()) {
    // Some PDFs enforce owner restrictions with empty user password — try authenticating "" cleanly first
    if (!password) {
      if (doc.authenticatePassword('') === 0) {
        doc.destroy();
        throw new MupdfPasswordError('need-password');
      }
    } else if (doc.authenticatePassword(password) === 0) {
      doc.destroy();
      throw new MupdfPasswordError('incorrect-password');
    }
  }

  return { mupdf, doc };
}

/**
 * Unlocks an encrypted PDF cleanly in C++ MuPDF with zero rasterization or quality loss.
 */
export async function unlockPdfWithMupdf(
  bytes: Uint8Array,
  password: string
): Promise<Uint8Array> {
  const { doc } = await openMupdfPdf(bytes, password);
  try {
    const outBuf = doc.saveToBuffer('encrypt=none,compress,garbage');
    try {
      return outBuf.asUint8Array().slice();
    } finally {
      outBuf.destroy();
    }
  } finally {
    doc.destroy();
  }
}

export function withPageRotationDelta<T>(
  doc: MupdfType.PDFDocument,
  pageIndex: number,
  rotationDelta: number,
  fn: (page: MupdfType.PDFPage) => T,
  keepMutatedRotation = false
): T {
  const cleanDelta = ((rotationDelta % 360) + 360) % 360;
  const pageDict = doc.findPage(pageIndex).resolve();
  const origRotObj = pageDict.get('Rotate');
  const origRot = origRotObj.isNumber() ? origRotObj.asNumber() : 0;

  if (cleanDelta !== 0) {
    pageDict.put('Rotate', (((origRot + cleanDelta) % 360) + 360) % 360);
  }

  const page = doc.loadPage(pageIndex);
  try {
    return fn(page);
  } finally {
    page.destroy();
    if (cleanDelta !== 0 && !keepMutatedRotation) {
      pageDict.put('Rotate', origRot);
    }
  }
}

export async function withPageRotationDeltaAsync<T>(
  doc: MupdfType.PDFDocument,
  pageIndex: number,
  rotationDelta: number,
  fn: (page: MupdfType.PDFPage) => Promise<T>,
  keepMutatedRotation = false
): Promise<T> {
  const cleanDelta = ((rotationDelta % 360) + 360) % 360;
  const pageDict = doc.findPage(pageIndex).resolve();
  const origRotObj = pageDict.get('Rotate');
  const origRot = origRotObj.isNumber() ? origRotObj.asNumber() : 0;

  if (cleanDelta !== 0) {
    pageDict.put('Rotate', (((origRot + cleanDelta) % 360) + 360) % 360);
  }

  const page = doc.loadPage(pageIndex);
  try {
    return await fn(page);
  } finally {
    page.destroy();
    if (cleanDelta !== 0 && !keepMutatedRotation) {
      pageDict.put('Rotate', origRot);
    }
  }
}

export function getMupdfPageLogicalSize(
  doc: MupdfType.PDFDocument,
  pageIndex: number,
  rotationDelta = 0
): { width: number; height: number; bx0: number; by0: number } {
  return withPageRotationDelta(doc, pageIndex, rotationDelta, (page) => {
    const b = page.getBounds();
    return {
      width: Math.max(1, b[2] - b[0]),
      height: Math.max(1, b[3] - b[1]),
      bx0: b[0],
      by0: b[1],
    };
  });
}

/**
 * Renders a MuPDF PDFPage natively via C++ pixmap rasterizer into a visible HTMLCanvasElement.
 * Prevents concurrent canvas crashes cleanly via sequence guards and explicit Pixmap memory release.
 */
export function renderMupdfPageInstanceToCanvas(
  mupdf: MupdfModule,
  page: MupdfType.PDFPage,
  canvas: HTMLCanvasElement,
  scale = 1,
  renderDpr?: number,
  maxBitmapEdge = 3600
): { width: number; height: number; scale: number; dpr: number } {
  const mySeq = (canvasRenderSeqMap.get(canvas) || 0) + 1;
  canvasRenderSeqMap.set(canvas, mySeq);

  const bounds = page.getBounds();
  const bx0 = bounds[0];
  const by0 = bounds[1];
  const logicalW = Math.max(1, bounds[2] - bx0);
  const logicalH = Math.max(1, bounds[3] - by0);

  const requestedDpr =
    typeof renderDpr === 'number' && renderDpr > 0
      ? renderDpr
      : Math.max(2.0, Math.min(window.devicePixelRatio || 1, 3.0));

  const maxCssDim = Math.max(1, logicalW * scale, logicalH * scale);
  const maxAllowedDpr = Math.max(1200, maxBitmapEdge) / maxCssDim;
  const effectiveDpr = Math.max(0.5, Math.min(requestedDpr, maxAllowedDpr));

  const totalScale = scale * effectiveDpr;
  const mat = mupdf.Matrix.concat(
    mupdf.Matrix.translate(-bx0, -by0),
    mupdf.Matrix.scale(totalScale, totalScale)
  );

  const pix = page.toPixmap(mat, mupdf.ColorSpace.DeviceRGB, false, true);
  try {
    if (canvasRenderSeqMap.get(canvas) !== mySeq) {
      return { width: logicalW * scale, height: logicalH * scale, scale, dpr: effectiveDpr };
    }

    const pw = Math.max(1, pix.getWidth());
    const ph = Math.max(1, pix.getHeight());
    const stride = pix.getStride();
    const src = pix.getPixels();

    const rgba = new Uint8ClampedArray(pw * ph * 4);
    let dstIdx = 0;
    for (let y = 0; y < ph; y++) {
      let srcIdx = y * stride;
      for (let x = 0; x < pw; x++) {
        rgba[dstIdx] = src[srcIdx];
        rgba[dstIdx + 1] = src[srcIdx + 1];
        rgba[dstIdx + 2] = src[srcIdx + 2];
        rgba[dstIdx + 3] = 255;
        srcIdx += 3;
        dstIdx += 4;
      }
    }

    canvas.width = pw;
    canvas.height = ph;
    canvas.style.width = `${Math.floor(logicalW * scale)}px`;
    canvas.style.height = `${Math.floor(logicalH * scale)}px`;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.putImageData(new ImageData(rgba, pw, ph), 0, 0);
    }

    return { width: logicalW * scale, height: logicalH * scale, scale, dpr: effectiveDpr };
  } finally {
    pix.destroy();
  }
}

export function renderMupdfDocPageToCanvas(
  mupdf: MupdfModule,
  doc: MupdfType.PDFDocument,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale = 1,
  rotationDelta = 0,
  renderDpr?: number,
  maxBitmapEdge = 3600
): { width: number; height: number; scale: number; dpr: number } {
  return withPageRotationDelta(doc, pageIndex, rotationDelta, (page) =>
    renderMupdfPageInstanceToCanvas(mupdf, page, canvas, scale, renderDpr, maxBitmapEdge)
  );
}

function mupdfColorToHex(color: number[] | undefined): string {
  if (!color || color.length === 0) return '#000000';
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  let r = 0;
  let g = 0;
  let b = 0;
  if (color.length === 1) {
    r = g = b = clampByte(color[0]);
  } else if (color.length === 3) {
    r = clampByte(color[0]);
    g = clampByte(color[1]);
    b = clampByte(color[2]);
  } else if (color.length >= 4) {
    const [c, m, y, k] = color;
    r = clampByte((1 - c) * (1 - k));
    g = clampByte((1 - m) * (1 - k));
    b = clampByte((1 - y) * (1 - k));
  }
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

interface FontDescriptorHint {
  isBold: boolean;
  isMedium: boolean;
  fontWeight: number;
  stemV: number;
}

function safeResolve(obj: MupdfType.PDFObject | null | undefined): MupdfType.PDFObject | null {
  if (!obj || obj.isNull()) return null;
  try {
    const r = obj.resolve();
    return r && !r.isNull() ? r : null;
  } catch {
    return null;
  }
}

function normalizeFontKey(name: string): string {
  return name.replace(/^[A-Z]{6}\+/, '').replace(/[-_,\s]+/g, '').toLowerCase();
}

/**
 * Reads PDF /Resources/Font -> /FontDescriptor attributes (/FontWeight, /StemV, /Flags ForceBold)
 * so fonts lacking OS/2 bold flags or using Weight >= 600 / StemV >= 104 still retain exact Bold thickness.
 */
function readPageFontDescriptorHints(page: MupdfType.PDFPage): Map<string, FontDescriptorHint> {
  const hints = new Map<string, FontDescriptorHint>();
  try {
    const pDict = safeResolve(page.getObject());
    const res = pDict ? safeResolve(pDict.get('Resources')) : null;
    const fonts = res && res.isDictionary() ? safeResolve(res.get('Font')) : null;
    if (!fonts || !fonts.isDictionary()) return hints;

    fonts.forEach((val) => {
      try {
        const fObj = safeResolve(val);
        if (!fObj || !fObj.isDictionary()) return;
        const baseFont = fObj.get('BaseFont').isName() ? fObj.get('BaseFont').asName() : '';
        const subtype = fObj.get('Subtype').isName() ? fObj.get('Subtype').asName() : '';

        let fd = safeResolve(fObj.get('FontDescriptor'));
        if (!fd && subtype === 'Type0') {
          const desc = safeResolve(fObj.get('DescendantFonts'));
          if (desc && desc.isArray() && desc.length > 0) {
            const cidFont = safeResolve(desc.get(0));
            fd = cidFont ? safeResolve(cidFont.get('FontDescriptor')) : null;
          }
        }
        if (!fd || !fd.isDictionary()) return;

        const fdName = fd.get('FontName').isName() ? fd.get('FontName').asName() : baseFont;
        const weightObj = fd.get('FontWeight');
        const stemVObj = fd.get('StemV');
        const flagsObj = fd.get('Flags');
        const fontWeight = weightObj.isNumber() ? weightObj.asNumber() : 0;
        const stemV = stemVObj.isNumber() ? stemVObj.asNumber() : 0;
        const flags = flagsObj.isNumber() ? flagsObj.asNumber() : 0;
        const forceBold = (flags & (1 << 18)) !== 0;

        const hint: FontDescriptorHint = {
          isBold:
            forceBold ||
            fontWeight >= 600 ||
            stemV >= 104 ||
            /semibold|demibold|demi|bold|heavy|black|extrab|ultrab/i.test(`${baseFont} ${fdName}`),
          isMedium: fontWeight >= 480 && fontWeight < 600,
          fontWeight,
          stemV,
        };
        for (const candidate of [baseFont, fdName]) {
          const norm = normalizeFontKey(candidate);
          if (norm) hints.set(norm, hint);
        }
      } catch {
        // ignore single malformed font descriptor
      }
    });
  } catch {
    // ignore missing font dict
  }
  return hints;
}

export function classifyMupdfFont(
  font: MupdfType.Font,
  descriptorHints?: Map<string, FontDescriptorHint>
): {
  rawName: string;
  fontFamily: PdfStandardFont;
  fontWeight: PdfFontWeight;
  isBold: boolean;
  isItalic: boolean;
} {
  const rawName = font.getName() || '';
  const stripped = rawName.replace(/^[A-Z]{6}\+/, '');
  const lower = stripped.toLowerCase();
  const noSans = lower.replace(/\bsans[-_\s]*serif\b/g, ' ');
  const descHint = descriptorHints?.get(normalizeFontKey(stripped));

  const isBold =
    font.isBold() ||
    Boolean(descHint?.isBold) ||
    /bold|heavy|black|extrab|ultrab|strong|semibold|demibold|demi|blk|w?600|w?700|w?800|w?900/i.test(
      stripped
    ) ||
    /(?:^|[-_,. +]|[a-z0-9])Bd(?=$|[-_,. +0-9A-Z])/.test(stripped) ||
    /(?:^|[-_,. +])bd(?=$|[-_,. +0-9])/i.test(stripped);

  const isMedium =
    !isBold &&
    (Boolean(descHint?.isMedium) || /medium|\bmed\b|\bw?500\b/i.test(stripped));
  const fontWeight: PdfFontWeight = isBold ? 700 : isMedium ? 500 : 400;
  const isItalic = font.isItalic() || /italic|oblique|slant/.test(lower);

  const isExplicitSans =
    /\bsans\b|helvetica|arial|calibri|roboto|inter|verdana|tahoma|segoe|trebuchet|noto\s*sans|dejavu\s*sans|nimbus\s*san|frutiger|myriad|futura|gothic|swiss/i.test(
      stripped
    );

  let fontFamily: PdfStandardFont = 'helvetica';
  if (font.isMono() || /courier|mono|consolas|menlo|code|fira|jetbrains/.test(lower)) {
    fontFamily = 'courier';
  } else if (
    !isExplicitSans &&
    (font.isSerif() ||
      /times|serif|georgia|garamond|cambria|palatino|baskerville|minion|charter|tinos|bookman|century/.test(
        noSans
      ))
  ) {
    fontFamily = 'times';
  }

  return { rawName, fontFamily, fontWeight, isBold, isItalic };
}

interface RawCharItem {
  c: string;
  ox: number;
  oy: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  size: number;
  colorHex: string;
  fontFamily: PdfStandardFont;
  fontWeight: PdfFontWeight;
  isBold: boolean;
  isItalic: boolean;
  mupdfFontName: string;
  dirX: number;
  dirY: number;
}

/**
 * Extracts exact PDF text runs (with per-char quads & baseline origins) and embedded image frames
 * straight from C++ MuPDF StructuredText on the given page.
 */
export interface DividerLineHint {
  x: number;
  y0: number;
  y1: number;
}

export interface HorizontalDividerHint {
  y: number;
  x0: number;
  x1: number;
}

interface PageVectorHints {
  verticalDividers: DividerLineHint[];
  horizontalDividers: HorizontalDividerHint[];
  strokedTextBoxes: Array<[number, number, number, number]>;
}

/**
 * Collects vertical/horizontal divider rules and faux-bold (2 Tr) strokeText regions cleanly.
 */
function collectPageVectorHints(
  mupdfModule: MupdfModule | undefined,
  page: MupdfType.PDFPage,
  bx0: number,
  by0: number,
  vw: number,
  vh: number
): PageVectorHints {
  const verticalDividers: DividerLineHint[] = [];
  const horizontalDividers: HorizontalDividerHint[] = [];
  const strokedTextBoxes: Array<[number, number, number, number]> = [];
  if (!mupdfModule || typeof mupdfModule.Device !== 'function') {
    return { verticalDividers, horizontalDividers, strokedTextBoxes };
  }

  const walkSegs = (path: MupdfType.Path, ctm: MupdfType.Matrix) => {
    let sx = 0;
    let sy = 0;
    let cx = 0;
    let cy = 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let ptsCount = 0;

    const xf = (x: number, y: number): [number, number] => [
      x * ctm[0] + y * ctm[2] + ctm[4] - bx0,
      x * ctm[1] + y * ctm[3] + ctm[5] - by0,
    ];

    const recordSeg = (ax: number, ay: number, bx: number, by: number) => {
      const dx = Math.abs(bx - ax);
      const dy = Math.abs(by - ay);
      if (dx <= 1.5 && dy >= 16 && dy <= vh * 0.96) {
        const px = (ax + bx) * 0.5;
        if (px > 4 && px < vw - 4) {
          verticalDividers.push({ x: px, y0: Math.min(ay, by), y1: Math.max(ay, by) });
        }
      } else if (dy <= 1.5 && dx >= 24 && dx <= vw * 0.96) {
        const py = (ay + by) * 0.5;
        if (py > 4 && py < vh - 4) {
          horizontalDividers.push({ y: py, x0: Math.min(ax, bx), x1: Math.max(ax, bx) });
        }
      }
    };

    path.walk({
      moveTo(x, y) {
        const [px, py] = xf(x, y);
        sx = px;
        sy = py;
        cx = px;
        cy = py;
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
        ptsCount++;
      },
      lineTo(x, y) {
        const [px, py] = xf(x, y);
        recordSeg(cx, cy, px, py);
        cx = px;
        cy = py;
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
        ptsCount++;
      },
      curveTo(_x1, _y1, _x2, _y2, x3, y3) {
        const [px, py] = xf(x3, y3);
        cx = px;
        cy = py;
        ptsCount++;
      },
      closePath() {
        recordSeg(cx, cy, sx, sy);
        cx = sx;
        cy = sy;
      },
    });

    if (ptsCount >= 2 && Number.isFinite(minX)) {
      const rw = maxX - minX;
      const rh = maxY - minY;
      // Thin filled rule rects (e.g. "0 0 0.75 180 re f")
      if (rw <= 3.5 && rh >= 16 && rh <= vh * 0.96 && minX > 4 && maxX < vw - 4) {
        verticalDividers.push({ x: (minX + maxX) * 0.5, y0: minY, y1: maxY });
      } else if (rh <= 3.5 && rw >= 24 && rw <= vw * 0.96 && minY > 4 && maxY < vh - 4) {
        horizontalDividers.push({ y: (minY + maxY) * 0.5, x0: minX, x1: maxX });
      }
    }
  };

  let dev: MupdfType.Device | null = null;
  try {
    dev = new mupdfModule.Device({
      strokePath(path, _stroke, ctm) {
        walkSegs(path, ctm);
      },
      fillPath(path, _evenOdd, ctm) {
        walkSegs(path, ctm);
      },
      strokeText(text, stroke, ctm) {
        try {
          const b = text.getBounds(stroke, ctm);
          strokedTextBoxes.push([b[0] - bx0, b[1] - by0, b[2] - bx0, b[3] - by0]);
        } catch {
          // ignore invalid text bounds
        }
      },
    });
    page.run(dev, mupdfModule.Matrix.identity);
  } catch {
    // Graceful fallback if Device traversal is unsupported on an edge document
  } finally {
    if (dev) {
      try {
        dev.close();
      } catch {
        // ignore close error
      }
      try {
        dev.destroy();
      } catch {
        // ignore cleanup error
      }
    }
  }

  return { verticalDividers, horizontalDividers, strokedTextBoxes };
}

const SEPARATE_FIELD_LINE_RE =
  /^(?:(?:father|husband|mother|guardian|spouse|wife|son|daughter|care\s*of)?['’]?\s*(?:name)|dob|d\.o\.b\.?|date\s*of\s*birth|year\s*of\s*birth|yob|gender|sex|mobile(?:\s*no\.?)?|phone(?:\s*no\.?)?|email|vid\b|epic(?:\s*no\.?)?|aadhaar(?:\s*no\.?)?|pan(?:\s*no\.?)?|roll(?:\s*no\.?)?|reg(?:istration)?(?:\s*no\.?)?|enrol+ment(?:\s*no\.?)?|download\s*date|issue\s*date|valid\s*upto|male|female|transgender|help@|www\.|नाम|पिता\s*का\s*नाम|पति\s*का\s*नाम|माता\s*का\s*नाम|जन्म\s*(?:तिथि|वर्ष)|लिंग|पुरुष|महिला|मोबाइल)\s*(?:[:：\-]|$)/i;

const ADDRESS_HEADING_ONLY_RE =
  /^(?:address|addr|permanent\s*address|correspondence\s*address|present\s*address|residential\s*address|पता|स्थायी\s*पता|वर्तमान\s*पता)\s*[:：\-]?$/i;

const ADDRESS_LINE_PREFIX_RE =
  /^(?:address|addr|permanent\s*address|correspondence\s*address|present\s*address|पता|स्थायी\s*पता|वर्तमान\s*पता)\s*[:：]/i;

const PURE_PIN_OR_PUNCT_RE = /^[\d\s\-/,.:()[\]]+$/;

function isSeparateFormFieldStart(str: string): boolean {
  const t = str.trim();
  if (!t || ADDRESS_HEADING_ONLY_RE.test(t) || ADDRESS_LINE_PREFIX_RE.test(t)) {
    return false;
  }
  return SEPARATE_FIELD_LINE_RE.test(t);
}

/**
 * Computes safe maximum column width (in PDF points) stopping strictly BEFORE any right-side QR code,
 * photo frame, text column, or vertical divider rule.
 */
function computeSafeRightObstacleLimitPts(
  x0: number,
  y0: number,
  y1: number,
  fontSizePts: number,
  selfSpanIds: Set<number>,
  allSpans: DetectedTextSpan[],
  images: DetectedImageFrame[],
  verticalDividers: DividerLineHint[],
  vw: number,
  vh: number
): number {
  const scanTop = y0 - fontSizePts * 0.4;
  const scanBot = y1 + fontSizePts * 2.2;
  const clearance = Math.max(6, fontSizePts * 0.65);
  let nearestRightX = vw - 8;

  for (const img of images) {
    const ix0 = img.nx * vw;
    const iy0 = img.ny * vh;
    const iy1 = (img.ny + img.nh) * vh;
    if (ix0 > x0 + 18 && iy0 < scanBot && iy1 > scanTop) {
      nearestRightX = Math.min(nearestRightX, ix0);
    }
  }

  for (const div of verticalDividers) {
    if (div.x > x0 + 18 && div.y0 < scanBot && div.y1 > scanTop) {
      nearestRightX = Math.min(nearestRightX, div.x);
    }
  }

  for (let idx = 0; idx < allSpans.length; idx++) {
    if (selfSpanIds.has(idx)) continue;
    const other = allSpans[idx];
    const ox0 = other.nx * vw;
    const oy0 = other.ny * vh;
    const oy1 = (other.ny + other.nh) * vh;
    if (ox0 > x0 + 18 && oy0 < y1 + fontSizePts * 0.6 && oy1 > y0 - fontSizePts * 0.35) {
      nearestRightX = Math.min(nearestRightX, ox0);
    }
  }

  return Math.max(24, nearestRightX - x0 - clearance);
}

/**
 * Groups vertically adjacent lines belonging to the same paragraph/address column into a unified
 * multi-line block with locked `maxWidthPts` (never overlapping QR codes or divider rules),
 * while keeping Voter ID / key-value form lines separate.
 */
export function groupAddressAndParagraphSpans(
  rawSpans: DetectedTextSpan[],
  images: DetectedImageFrame[],
  vw: number,
  vh: number,
  verticalDividers: DividerLineHint[] = [],
  horizontalDividers: HorizontalDividerHint[] = []
): DetectedTextSpan[] {
  if (rawSpans.length === 0) return [];

  const indexed = rawSpans.map((sp, idx) => ({ sp, idx }));
  indexed.sort((a, b) => {
    const dy = a.sp.ny - b.sp.ny;
    if (Math.abs(dy * vh) > 2.5) return dy;
    return a.sp.nx - b.sp.nx;
  });

  const consumed = new Set<number>();
  const resultGroups: Array<{ indices: number[]; lines: DetectedTextSpan[] }> = [];

  for (let pos = 0; pos < indexed.length; pos++) {
    if (consumed.has(pos)) continue;
    const head = indexed[pos].sp;
    consumed.add(pos);
    const groupLines: DetectedTextSpan[] = [head];
    const groupPositions: number[] = [pos];

    const isHorizontal = Math.abs(head.dirX ?? 1) >= 0.85;
    const canStartGroup = isHorizontal && !isSeparateFormFieldStart(head.str);

    if (canStartGroup) {
      while (true) {
        const tail = groupLines[groupLines.length - 1];
        const headX0 = head.nx * vw;
        const tailX0 = tail.nx * vw;
        const tailY1 = (tail.ny + tail.nh) * vh;
        const tailBaseY =
          tail.baselineOriginY ?? (tail.ny + tail.nh * (tail.baselineOffsetRatio ?? 0.82)) * vh;
        const fz = tail.fontSizePts;
        const tailRight = (tail.nx + tail.nw) * vw;

        let bestCandPos = -1;
        let bestDeltaY = Infinity;

        for (let k = pos + 1; k < indexed.length; k++) {
          if (consumed.has(k)) continue;
          const cand = indexed[k].sp;
          if (Math.abs(cand.dirX ?? 1) < 0.85) continue;
          if (isSeparateFormFieldStart(cand.str)) continue;

          const candY0 = cand.ny * vh;
          const candBaseY =
            cand.baselineOriginY ??
            (cand.ny + cand.nh * (cand.baselineOffsetRatio ?? 0.82)) * vh;
          const dBase = candBaseY - tailBaseY;
          const dGap = candY0 - tailY1;

          if (dBase > fz * 2.05) break;
          if (dBase < fz * 0.78 || dGap < -fz * 0.35 || dGap > fz * 0.88) continue;

          const candX0 = cand.nx * vw;
          const xTol = Math.max(fz * 0.85, 9);
          if (Math.abs(candX0 - headX0) > xTol || Math.abs(candX0 - tailX0) > xTol) continue;

          // Keep font style consistent; allow bold Address:/पता: heading to bridge cleanly into body
          if (tail.fontFamily !== cand.fontFamily) continue;
          if (Math.abs(tail.fontSizePts - cand.fontSizePts) > 1.25) continue;
          if (tail.isItalic !== cand.isItalic) continue;
          if (tail.textColor !== cand.textColor) continue;
          if (tail.isBold !== cand.isBold) {
            const allowHeadingBridge = groupLines.length === 1 && ADDRESS_HEADING_ONLY_RE.test(head.str.trim());
            if (!allowHeadingBridge) continue;
          }

          // Keep English vs Hindi prose blocks cleanly separated (allow pure digits/PIN tail inside Hindi address)
          const headBodyHasDev = groupLines.some((l) => containsDevanagari(l.str));
          const candHasDev = containsDevanagari(cand.str);
          const candIsDigitsOrPunct = PURE_PIN_OR_PUNCT_RE.test(cand.str.trim());
          if (headBodyHasDev !== candHasDev) {
            const headIsJustEngLabel = groupLines.length === 1 && ADDRESS_HEADING_ONLY_RE.test(head.str.trim());
            if (!(headBodyHasDev && candIsDigitsOrPunct) && !headIsJustEngLabel) continue;
          }

          // Reject if a horizontal divider rule sits between tail and candidate
          const blockedByHorizDivider = horizontalDividers.some(
            (hd) =>
              hd.y >= tailY1 - 1 &&
              hd.y <= candY0 + 1 &&
              hd.x0 < Math.max(tailRight, candX0 + cand.nw * vw) &&
              hd.x1 > Math.min(headX0, candX0)
          );
          if (blockedByHorizDivider) continue;

          // Prefer closest vertical continuation line
          if (dBase < bestDeltaY) {
            bestDeltaY = dBase;
            bestCandPos = k;
          }
        }

        if (bestCandPos === -1) break;
        consumed.add(bestCandPos);
        groupPositions.push(bestCandPos);
        groupLines.push(indexed[bestCandPos].sp);
      }
    }

    resultGroups.push({
      indices: groupPositions.map((p) => indexed[p].idx),
      lines: groupLines,
    });
  }

  const out: DetectedTextSpan[] = [];

  for (let gIdx = 0; gIdx < resultGroups.length; gIdx++) {
    const { indices, lines } = resultGroups[gIdx];
    const head = lines[0];

    if (lines.length === 1) {
      // Single-line Address fields near QR codes also lock maxWidthPts so typing wraps safely before QR
      if (ADDRESS_LINE_PREFIX_RE.test(head.str.trim())) {
        const selfSet = new Set(indices);
        const x0 = head.nx * vw;
        const y0 = head.ny * vh;
        const y1 = (head.ny + head.nh) * vh;
        const limitW = computeSafeRightObstacleLimitPts(
          x0,
          y0,
          y1,
          head.fontSizePts,
          selfSet,
          rawSpans,
          images,
          verticalDividers,
          vw,
          vh
        );
        const origW = head.nw * vw;
        const colW = Math.max(origW, Math.min(limitW, Math.max(origW, limitW)));
        if (colW < vw - x0 - 20) {
          out.push({
            ...head,
            id: `p${head.pageIndex}-span-${out.length}`,
            maxWidthPts: Number(colW.toFixed(2)),
            lineHeightPts: Number((head.fontSizePts * 1.24).toFixed(2)),
          });
          continue;
        }
      }

      out.push({
        ...head,
        id: `p${head.pageIndex}-span-${out.length}`,
      });
      continue;
    }

    // Build unified multi-line paragraph block
    const selfSet = new Set(indices);
    const x0 = Math.min(...lines.map((l) => l.nx * vw));
    const y0 = Math.min(...lines.map((l) => l.ny * vh));
    const x1 = Math.max(...lines.map((l) => (l.nx + l.nw) * vw));
    const y1 = Math.max(...lines.map((l) => (l.ny + l.nh) * vh));
    const origBlockWidth = Math.max(8, x1 - x0);
    const blockHeight = Math.max(8, y1 - y0);

    // Representative body line (prefer line 1 when line 0 was a bold "Address:" heading)
    const bodyRef =
      lines.length >= 2 && ADDRESS_HEADING_ONLY_RE.test(lines[0].str.trim()) ? lines[1] : lines[0];

    const limitW = computeSafeRightObstacleLimitPts(
      x0,
      y0,
      y1,
      bodyRef.fontSizePts,
      selfSet,
      rawSpans,
      images,
      verticalDividers,
      vw,
      vh
    );

    // Lock strictly to original column width (+2pt epsilon), bounded safely before QR/divider obstacles
    const minSensibleW = Math.min(limitW, Math.max(origBlockWidth, bodyRef.fontSizePts * 10));
    const colMaxWidthPts =
      limitW < origBlockWidth
        ? Math.max(origBlockWidth * 0.94, Math.min(origBlockWidth, limitW + 2))
        : origBlockWidth >= minSensibleW
          ? Math.min(limitW, origBlockWidth + 2)
          : minSensibleW;

    const baseDeltas: number[] = [];
    for (let li = 1; li < lines.length; li++) {
      const prevY =
        lines[li - 1].baselineOriginY ??
        (lines[li - 1].ny + lines[li - 1].nh * (lines[li - 1].baselineOffsetRatio ?? 0.82)) * vh;
      const curY =
        lines[li].baselineOriginY ??
        (lines[li].ny + lines[li].nh * (lines[li].baselineOffsetRatio ?? 0.82)) * vh;
      const d = curY - prevY;
      if (d >= bodyRef.fontSizePts * 0.9 && d <= bodyRef.fontSizePts * 1.9) {
        baseDeltas.push(d);
      }
    }
    const avgLineHeightPts =
      baseDeltas.length > 0
        ? baseDeltas.reduce((s, v) => s + v, 0) / baseDeltas.length
        : bodyRef.fontSizePts * 1.24;

    const paragraphLines: DetectedParagraphLine[] = lines.map((l) => ({
      str: l.str,
      nx: l.nx,
      ny: l.ny,
      nw: l.nw,
      nh: l.nh,
      fontSizePts: l.fontSizePts,
      fontFamily: l.fontFamily,
      fontWeight: l.fontWeight,
      isBold: l.isBold,
      isItalic: l.isItalic,
      textColor: l.textColor,
      baselineOffsetRatio: l.baselineOffsetRatio,
      mupdfFontName: l.mupdfFontName,
      dirX: l.dirX,
      dirY: l.dirY,
      baselineOriginX: l.baselineOriginX,
      baselineOriginY: l.baselineOriginY,
      charBoxes: l.charBoxes,
    }));

    const line0BaseY =
      head.baselineOriginY ?? (head.ny + head.nh * (head.baselineOffsetRatio ?? 0.82)) * vh;

    out.push({
      id: `p${head.pageIndex}-span-${out.length}`,
      pageIndex: head.pageIndex,
      str: lines.map((l) => l.str).join('\n'),
      nx: Math.max(0, x0 / vw),
      ny: Math.max(0, y0 / vh),
      nw: Math.min(1 - Math.max(0, x0 / vw), colMaxWidthPts / vw),
      nh: Math.min(1 - Math.max(0, y0 / vh), blockHeight / vh),
      fontSizePts: bodyRef.fontSizePts,
      fontFamily: bodyRef.fontFamily,
      fontWeight: bodyRef.fontWeight,
      isBold: bodyRef.isBold,
      isItalic: bodyRef.isItalic,
      textColor: bodyRef.textColor,
      bgColor: bodyRef.bgColor || head.bgColor,
      baselineOffsetRatio: Math.max(0.4, Math.min(1.0, (line0BaseY - y0) / Math.max(4, head.nh * vh))),
      letterSpacingEm: bodyRef.letterSpacingEm,
      lineHeightRatio: Number(Math.max(1.0, Math.min(1.75, avgLineHeightPts / Math.max(4, bodyRef.fontSizePts))).toFixed(3)),
      isOcrSpan: lines.every((l) => Boolean(l.isOcrSpan)),
      mupdfFontName: bodyRef.mupdfFontName,
      dirX: bodyRef.dirX,
      dirY: bodyRef.dirY,
      baselineOriginX: head.baselineOriginX,
      baselineOriginY: head.baselineOriginY,
      charBoxes: lines.flatMap((l) => l.charBoxes || []),
      isParagraph: true,
      maxWidthPts: Number(colMaxWidthPts.toFixed(2)),
      lineHeightPts: Number(avgLineHeightPts.toFixed(2)),
      paragraphLines,
    });
  }

  return out;
}

/**
 * Extracts exact PDF text runs (with per-char quads & baseline origins), multi-line address paragraphs,
 * and embedded image frames straight from C++ MuPDF StructuredText on the given page.
 */
export function extractMupdfPageMetadata(
  doc: MupdfType.PDFDocument,
  pageIndex: number,
  rotationDelta = 0,
  displayCanvas?: HTMLCanvasElement | null,
  displayScale = 1,
  mupdfModule?: MupdfModule
): { spans: DetectedTextSpan[]; images: DetectedImageFrame[] } {
  return withPageRotationDelta(doc, pageIndex, rotationDelta, (page) => {
    const bounds = page.getBounds();
    const bx0 = bounds[0];
    const by0 = bounds[1];
    const vw = Math.max(1, bounds[2] - bx0);
    const vh = Math.max(1, bounds[3] - by0);

    const fontDescriptorHints = readPageFontDescriptorHints(page);
    const vectorHints = collectPageVectorHints(mupdfModule, page, bx0, by0, vw, vh);

    const images: DetectedImageFrame[] = [];
    const lines: RawCharItem[][] = [];
    let curLine: RawCharItem[] = [];
    let curDirX = 1;
    let curDirY = 0;

    const stext = page.toStructuredText('preserve-whitespace,preserve-images');
    try {
      stext.walk({
        onImageBlock(bbox) {
          const x0 = Math.max(0, bbox[0] - bx0);
          const y0 = Math.max(0, bbox[1] - by0);
          const x1 = Math.min(vw, bbox[2] - bx0);
          const y1 = Math.min(vh, bbox[3] - by0);
          const w = x1 - x0;
          const h = y1 - y0;
          if (w >= 14 && h >= 14 && !(w > vw * 0.97 && h > vh * 0.97)) {
            const nx = x0 / vw;
            const ny = y0 / vh;
            const nw = w / vw;
            const nh = h / vh;
            const dup = images.some(
              (f) =>
                Math.abs(f.nx - nx) < 0.015 &&
                Math.abs(f.ny - ny) < 0.015 &&
                Math.abs(f.nw - nw) < 0.02 &&
                Math.abs(f.nh - nh) < 0.02
            );
            if (!dup) {
              images.push({
                id: `p${pageIndex}-img-${images.length}`,
                pageIndex,
                nx,
                ny,
                nw,
                nh,
              });
            }
          }
        },
        beginLine(_bbox, _wmode, dir) {
          curLine = [];
          const len = Math.hypot(dir[0], dir[1]) || 1;
          curDirX = dir[0] / len;
          curDirY = dir[1] / len;
        },
        onChar(c, origin, font, size, quad, color) {
          if (!c || c === '\u0000' || c === '\n' || c === '\r') return;
          const x0 = Math.min(quad[0], quad[2], quad[4], quad[6]) - bx0;
          const y0 = Math.min(quad[1], quad[3], quad[5], quad[7]) - by0;
          const x1 = Math.max(quad[0], quad[2], quad[4], quad[6]) - bx0;
          const y1 = Math.max(quad[1], quad[3], quad[5], quad[7]) - by0;
          const fc = classifyMupdfFont(font, fontDescriptorHints);
          curLine.push({
            c,
            ox: origin[0] - bx0,
            oy: origin[1] - by0,
            x0,
            y0,
            x1,
            y1,
            size: Math.max(4, size || 12),
            colorHex: mupdfColorToHex(color),
            fontFamily: fc.fontFamily,
            fontWeight: fc.fontWeight,
            isBold: fc.isBold,
            isItalic: fc.isItalic,
            mupdfFontName: fc.rawName,
            dirX: curDirX,
            dirY: curDirY,
          });
        },
        endLine() {
          if (curLine.length > 0) {
            lines.push(curLine);
            curLine = [];
          }
        },
      });
    } finally {
      stext.destroy();
    }

    // Group contiguous characters within each StructuredText line into editable phrase spans
    interface GroupedPhrase {
      chars: RawCharItem[];
    }
    const phrases: GroupedPhrase[] = [];

    for (const lineChars of lines) {
      let grp: RawCharItem[] = [];
      for (const ch of lineChars) {
        if (grp.length === 0) {
          if (!ch.c.trim()) continue;
          grp.push(ch);
          continue;
        }
        const prev = grp[grp.length - 1];
        const sameStyle =
          prev.fontFamily === ch.fontFamily &&
          prev.isBold === ch.isBold &&
          prev.isItalic === ch.isItalic &&
          Math.abs(prev.size - ch.size) <= 1.2 &&
          prev.colorHex === ch.colorHex;

        // Project gap along reading direction so horizontal & rotated lines merge accurately
        const prevEdge = Math.max(prev.x1, prev.ox);
        const gap = Math.abs(ch.dirX) >= 0.7 ? ch.x0 - prevEdge : Math.hypot(ch.ox - prev.ox, ch.oy - prev.oy) - prev.size;

        if (sameStyle && gap >= -prev.size * 0.45 && gap <= prev.size * 1.1) {
          grp.push(ch);
        } else {
          while (grp.length > 0 && grp[grp.length - 1].c === ' ') grp.pop();
          if (grp.some((g) => g.c.trim().length > 0)) phrases.push({ chars: grp });
          grp = ch.c.trim() ? [ch] : [];
        }
      }
      while (grp.length > 0 && grp[grp.length - 1].c === ' ') grp.pop();
      if (grp.some((g) => g.c.trim().length > 0)) phrases.push({ chars: grp });
    }

    const displayCtx = displayCanvas?.getContext('2d', { willReadFrequently: true }) || null;
    const dpr = displayCanvas && vw > 0 ? displayCanvas.width / Math.max(1, vw * displayScale) : 1;

    const rawSpans: DetectedTextSpan[] = [];
    for (let idx = 0; idx < phrases.length; idx++) {
      const { chars } = phrases[idx];
      if (chars.length === 0) continue;

      const str = chars.map((ch) => ch.c).join('');
      const nonSpace = chars.filter((ch) => ch.c.trim().length > 0);
      const first = chars[0];
      const boxSource = nonSpace.length > 0 ? nonSpace : chars;

      const x0 = Math.max(0, Math.min(...boxSource.map((ch) => ch.x0)));
      const y0 = Math.max(0, Math.min(...boxSource.map((ch) => ch.y0)));
      const x1 = Math.min(vw, Math.max(...boxSource.map((ch) => ch.x1)));
      const y1 = Math.min(vh, Math.max(...boxSource.map((ch) => ch.y1)));
      const boxW = Math.max(4, x1 - x0);
      const boxH = Math.max(6, y1 - y0);

      let isBold = first.isBold;
      let fontWeight: PdfFontWeight = first.fontWeight;
      let bgColor = '#ffffff';

      // Check faux-bold (2 Tr strokeText) bbox overlap cleanly
      if (!isBold && vectorHints.strokedTextBoxes.length > 0) {
        const hitStroked = vectorHints.strokedTextBoxes.some(
          ([sx0, sy0, sx1, sy1]) => sx0 < x1 - 1 && sx1 > x0 + 1 && sy0 < y1 - 1 && sy1 > y0 + 1
        );
        if (hitStroked) {
          isBold = true;
          fontWeight = 700;
        }
      }

      if (displayCtx && displayCanvas && displayCanvas.width > 16) {
        const cssX = x0 * displayScale;
        const cssY = y0 * displayScale;
        const cssW = boxW * displayScale;
        const cssH = boxH * displayScale;
        const sampled = sampleColorsFromCanvas(
          displayCtx,
          dpr,
          cssX,
          cssY,
          cssW,
          cssH,
          first.oy * displayScale
        );
        bgColor = sampled.bgColor;

        // Upgrade empirical bold stem weight when PDF font omitted bold flags / stroked thick digits (e.g. "9327 8303 5052")
        if (!isBold && !containsDevanagari(str) && boxW >= 10 && boxH >= 7) {
          if (
            (sampled.strokeRatio >= 0.124 && sampled.inkRatio >= 0.14) ||
            (sampled.strokeRatio >= 0.114 && sampled.inkRatio >= 0.24)
          ) {
            isBold = true;
            fontWeight = 700;
          }
        }
      }

      // Compute exact letterSpacingEm cleanly vs expected CSS advance width for seamless inline typing alignment
      let letterSpacingEm = 0;
      if (!containsDevanagari(str) && Array.from(str).length >= 3) {
        const expectedW = measureTextWidthPts(
          str,
          first.size,
          first.fontFamily,
          isBold,
          first.isItalic,
          fontWeight,
          0
        );
        if (expectedW > 4) {
          const deltaPerChar = (boxW - expectedW) / Math.max(1, Array.from(str).length - 1);
          const em = deltaPerChar / Math.max(4, first.size);
          if (Math.abs(em) >= 0.015 && Math.abs(em) <= 0.16) {
            letterSpacingEm = Number(em.toFixed(3));
          }
        }
      }

      const charBoxes: DetectedCharBox[] = chars.map((ch) => ({
        c: ch.c,
        ox: ch.ox,
        oy: ch.oy,
        x0: ch.x0,
        y0: ch.y0,
        x1: ch.x1,
        y1: ch.y1,
      }));

      rawSpans.push({
        id: `p${pageIndex}-span-${idx}`,
        pageIndex,
        str,
        nx: Math.max(0, x0 / vw),
        ny: Math.max(0, y0 / vh),
        nw: Math.min(1, boxW / vw),
        nh: Math.min(1, boxH / vh),
        fontSizePts: Number(first.size.toFixed(2)),
        fontFamily: first.fontFamily,
        fontWeight,
        isBold,
        isItalic: first.isItalic,
        textColor: first.colorHex,
        bgColor,
        baselineOffsetRatio: Math.max(0.5, Math.min(1.0, (first.oy - y0) / boxH)),
        letterSpacingEm,
        lineHeightRatio: Number(Math.max(1, Math.min(1.4, boxH / Math.max(1, first.size))).toFixed(2)),
        isOcrSpan: false,
        mupdfFontName: first.mupdfFontName,
        dirX: first.dirX,
        dirY: first.dirY,
        baselineOriginX: first.ox,
        baselineOriginY: first.oy,
        charBoxes,
      });
    }

    const spans = groupAddressAndParagraphSpans(
      rawSpans,
      images,
      vw,
      vh,
      vectorHints.verticalDividers,
      vectorHints.horizontalDividers
    );

    return { spans, images };
  });
}
