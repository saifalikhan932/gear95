import type * as MupdfType from 'mupdf';
import type {
  DetectedCharBox,
  DetectedImageFrame,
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
  if (!color || color.length === 0) return '#111827';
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

export function classifyMupdfFont(font: MupdfType.Font): {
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

  const isBold =
    font.isBold() ||
    /bold|heavy|black|extrab|ultrab|strong|700|800|900/i.test(stripped) ||
    /(?:^|[-_,. +]|[a-z0-9])Bd(?=$|[-_,. +0-9A-Z])/.test(stripped) ||
    /(?:^|[-_,. +])bd(?=$|[-_,. +0-9])/i.test(stripped);

  const isMedium =
    !isBold && /medium|semibold|demibold|demi|\bmed\b|\bw?500\b|\bw?600\b/i.test(stripped);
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
export function extractMupdfPageMetadata(
  doc: MupdfType.PDFDocument,
  pageIndex: number,
  rotationDelta = 0,
  displayCanvas?: HTMLCanvasElement | null,
  displayScale = 1
): { spans: DetectedTextSpan[]; images: DetectedImageFrame[] } {
  return withPageRotationDelta(doc, pageIndex, rotationDelta, (page) => {
    const bounds = page.getBounds();
    const bx0 = bounds[0];
    const by0 = bounds[1];
    const vw = Math.max(1, bounds[2] - bx0);
    const vh = Math.max(1, bounds[3] - by0);

    const images: DetectedImageFrame[] = [];
    const lines: RawCharItem[][] = [];
    let curLine: RawCharItem[] = [];
    let curDirX = 1;
    let curDirY = 0;

    const stext = page.toStructuredText('preserve-whitespace');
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
          const fc = classifyMupdfFont(font);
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

    const spans: DetectedTextSpan[] = [];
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

      let bgColor = '#ffffff';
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
      }

      // Compute exact letterSpacingEm cleanly vs expected CSS advance width for seamless inline typing alignment
      let letterSpacingEm = 0;
      if (!containsDevanagari(str) && Array.from(str).length >= 3) {
        const expectedW = measureTextWidthPts(
          str,
          first.size,
          first.fontFamily,
          first.isBold,
          first.isItalic,
          first.fontWeight,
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

      spans.push({
        id: `p${pageIndex}-span-${idx}`,
        pageIndex,
        str,
        nx: Math.max(0, x0 / vw),
        ny: Math.max(0, y0 / vh),
        nw: Math.min(1, boxW / vw),
        nh: Math.min(1, boxH / vh),
        fontSizePts: Number(first.size.toFixed(2)),
        fontFamily: first.fontFamily,
        fontWeight: first.fontWeight,
        isBold: first.isBold,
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

    return { spans, images };
  });
}
