import {
  PDFDocument,
  StandardFonts,
  BlendMode,
  TextRenderingMode,
  setCharacterSpacing,
  setLineWidth,
  setStrokingColor,
  setTextRenderingMode,
  rgb,
  degrees,
  LineCapStyle,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type {
  EditorSnapshot,
  PdfFontWeight,
  PdfStandardFont,
} from '../types/pdf';
import { yieldToUiThread } from './safeImageRuntime';
import {
  classifyEraseBackgroundSurface,
  computeExpandedEraseRect,
  generateInpaintedPatchPngBytes,
} from './bgInpainting';
import { canvasToBlob, loadImageElement, releaseCanvasMemory } from './pdfCanvasCore';
import { extractEmbeddedImageFrames } from './imageDetection';
import { loadPdfJsDocument, pdfjsLib, renderPdfPageToCanvas } from './pdfWorker';
import {
  containsDevanagari,
  drawMixedScriptTextLine,
  ensureBrowserPdfFontsLoaded,
  loadUnicodeFontsForDoc,
  measureMixedScriptTextWidth,
  resolveDevanagariFontKey,
  resolveFontWeight,
  resolveLatinUnicodeFontKey,
  type DocUnicodeFontSet,
  type UnicodeFontKey,
} from './unicodePdfFonts';
import { computeSurgicalTextDiff, measureTextWidthPts } from './surgicalDiff';

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return rgb(0, 0, 0);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return rgb(r, g, b);
}

async function loadFontMap(doc: PDFDocument) {
  return {
    helvetica: {
      normal: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
      italic: await doc.embedFont(StandardFonts.HelveticaOblique),
      boldItalic: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    },
    times: {
      normal: await doc.embedFont(StandardFonts.TimesRoman),
      bold: await doc.embedFont(StandardFonts.TimesRomanBold),
      italic: await doc.embedFont(StandardFonts.TimesRomanItalic),
      boldItalic: await doc.embedFont(StandardFonts.TimesRomanBoldItalic),
    },
    courier: {
      normal: await doc.embedFont(StandardFonts.Courier),
      bold: await doc.embedFont(StandardFonts.CourierBold),
      italic: await doc.embedFont(StandardFonts.CourierOblique),
      boldItalic: await doc.embedFont(StandardFonts.CourierBoldOblique),
    },
  };
}

function pickFont(
  fontMap: Awaited<ReturnType<typeof loadFontMap>>,
  family: PdfStandardFont = 'helvetica',
  isBold = false,
  isItalic = false
): PDFFont {
  const group = fontMap[family] || fontMap.helvetica;
  if (isBold && isItalic) return group.boldItalic;
  if (isBold) return group.bold;
  if (isItalic) return group.italic;
  return group.normal;
}

function getPageBox(page: PDFPage) {
  return page.getCropBox() || page.getMediaBox();
}

function toPdfPoint(box: { x: number; y: number; width: number; height: number }, nx: number, ny: number) {
  return {
    x: box.x + nx * box.width,
    y: box.y + (1 - ny) * box.height,
  };
}

function sanitizeWinAnsiText(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

async function drawImageObjectOnPage(
  outDoc: PDFDocument,
  page: PDFPage,
  box: { x: number; y: number; width: number; height: number },
  obj: EditorSnapshot['objects'][number]
) {
  if (!obj.imageDataUrl) return;
  const objX = box.x + obj.nx * box.width;
  const objW = obj.nw * box.width;
  const objH = obj.nh * box.height;
  const objY = box.y + (1 - (obj.ny + obj.nh)) * box.height;
  try {
    const isPng = obj.imageDataUrl.startsWith('data:image/png');
    const imgBytes = await fetch(obj.imageDataUrl).then((r) => r.arrayBuffer());
    const embedded = isPng
      ? await outDoc.embedPng(imgBytes)
      : await outDoc.embedJpg(imgBytes);
    page.drawImage(embedded, {
      x: objX,
      y: objY,
      width: Math.max(8, objW),
      height: Math.max(8, objH),
      ...(obj.isSignature ? { blendMode: BlendMode.Multiply } : {}),
    });
  } catch {
    const img = await loadImageElement(obj.imageDataUrl);
    const tmp = document.createElement('canvas');
    tmp.width = img.naturalWidth || 200;
    tmp.height = img.naturalHeight || 80;
    const tctx = tmp.getContext('2d');
    tctx?.drawImage(img, 0, 0);
    const pngBlob = await canvasToBlob(tmp, 'image/png', 1);
    releaseCanvasMemory(tmp);
    const embedded = await outDoc.embedPng(await pngBlob.arrayBuffer());
    page.drawImage(embedded, {
      x: objX,
      y: objY,
      width: Math.max(8, objW),
      height: Math.max(8, objH),
      ...(obj.isSignature ? { blendMode: BlendMode.Multiply } : {}),
    });
  }
}

/**
 * Samples exact median dark ink RGB directly from untouched prefix characters on the same line
 * (so replaced text matches adjacent original text darkness pixel-for-pixel instead of harsh #000000).
 */
function sampleUntouchedPrefixInkHex(
  srcCanvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  prefixW: number,
  nh: number,
  fallbackHex: string
): string {
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || prefixW <= 0.002) return fallbackHex;

  const cw = srcCanvas.width;
  const ch = srcCanvas.height;
  const px = Math.max(0, Math.min(cw - 1, Math.floor(nx * cw)));
  const py = Math.max(0, Math.min(ch - 1, Math.floor(ny * ch)));
  const pw = Math.max(4, Math.min(cw - px, Math.floor(prefixW * cw)));
  const ph = Math.max(4, Math.min(ch - py, Math.ceil(nh * ch)));

  try {
    const buf = ctx.getImageData(px, py, pw, ph).data;
    const refTop = ctx.getImageData(px, Math.max(0, py - 4), pw, 1).data;
    let rBg = 0;
    let gBg = 0;
    let bBg = 0;
    for (let c = 0; c < pw; c++) {
      rBg += refTop[c * 4];
      gBg += refTop[c * 4 + 1];
      bBg += refTop[c * 4 + 2];
    }
    rBg /= pw;
    gBg /= pw;
    bBg /= pw;

    const samples: Array<{ dist: number; r: number; g: number; b: number }> = [];
    let maxD = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const r = buf[i];
      const g = buf[i + 1];
      const b = buf[i + 2];
      const d = (r - rBg) * (r - rBg) + (g - gBg) * (g - gBg) + (b - bBg) * (b - bBg);
      if (d > 900) {
        samples.push({ dist: d, r, g, b });
        if (d > maxD) maxD = d;
      }
    }
    if (samples.length < 4) return fallbackHex;
    samples.sort((a, b) => b.dist - a.dist);
    const core = samples.filter((s) => s.dist >= Math.max(1500, maxD * 0.68));
    const pool = core.length >= 4 ? core : samples.slice(0, Math.max(4, Math.ceil(samples.length * 0.25)));
    const mid = Math.floor(pool.length / 2);
    const mr = pool.map((p) => p.r).sort((a, b) => a - b)[mid];
    const mg = pool.map((p) => p.g).sort((a, b) => a - b)[mid];
    const mb = pool.map((p) => p.b).sort((a, b) => a - b)[mid];
    return (
      '#' +
      [mr, mg, mb].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
    );
  } catch {
    return fallbackHex;
  }
}

/**
 * Always collects TrueType font keys (Noto Sans, Noto Serif, Noto Sans Mono, and Noto Sans
 * Devanagari) for ALL edited text patches, added text objects, and watermarks so every character
 * renders as 100% native PDF vector outlines via @pdf-lib/fontkit + page.drawText().
 */
function collectNeededUnicodeFontKeys(snapshot: EditorSnapshot): UnicodeFontKey[] {
  const needed = new Set<UnicodeFontKey>();
  const scanText = (
    txt: string,
    family: PdfStandardFont = 'helvetica',
    isBold = false,
    fontWeight?: PdfFontWeight
  ) => {
    const w = resolveFontWeight(isBold, fontWeight);
    needed.add(resolveLatinUnicodeFontKey(family, isBold, w));
    needed.add('sans-regular');
    if (containsDevanagari(txt)) {
      needed.add(resolveDevanagariFontKey(isBold, w));
      needed.add('devanagari-regular');
    }
  };

  Object.values(snapshot.textPatches).forEach((patch) => {
    if (!patch.deleted && patch.newText) {
      scanText(patch.newText, patch.fontFamily, patch.isBold, patch.fontWeight);
    }
  });
  snapshot.objects.forEach((obj) => {
    if (obj.type === 'text' && obj.text) {
      scanText(obj.text, obj.fontFamily || 'helvetica', Boolean(obj.isBold), obj.fontWeight);
    }
  });
  if (snapshot.watermark.enabled && snapshot.watermark.text.trim()) {
    scanText(snapshot.watermark.text, 'helvetica', true, 700);
  }
  return Array.from(needed);
}

export async function exportEditedPdf(
  originalBytes: Uint8Array,
  snapshot: EditorSnapshot
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(originalBytes, { ignoreEncryption: true });
  // Flatten interactive AcroForm fields upfront so widget annotations never draw on top of vector edits
  try {
    srcDoc.getForm().flatten();
  } catch {
    // ignore PDFs without AcroForms
  }

  const outDoc = await PDFDocument.create();
  const fontMap = await loadFontMap(outDoc);
  const neededUnicodeKeys = collectNeededUnicodeFontKeys(snapshot);
  const hasAnyInlinePatches = Object.values(snapshot.textPatches).some(
    (p) => p.deleted || p.newText !== p.originalText || Boolean(p.styleChanged)
  );
  if (neededUnicodeKeys.length > 0 || hasAnyInlinePatches) {
    await ensureBrowserPdfFontsLoaded();
  }
  const unicodeFonts: DocUnicodeFontSet =
    neededUnicodeKeys.length > 0
      ? await loadUnicodeFontsForDoc(outDoc, neededUnicodeKeys)
      : {};

  // Preserve original vector PDF pages directly via copyPages (untouched text/logos stay infinite vector)
  const pageIndices = snapshot.pages.map((p) => p.originalPageIndex);
  const copiedPages = await outDoc.copyPages(srcDoc, pageIndices);
  const totalOutPages = copiedPages.length;

  let pdfJsDoc: Awaited<ReturnType<typeof loadPdfJsDocument>> | null = null;
  if (hasAnyInlinePatches) {
    try {
      pdfJsDoc = await loadPdfJsDocument(originalBytes);
    } catch {
      pdfJsDoc = null;
    }
  }

  try {
    for (let i = 0; i < copiedPages.length; i++) {
      if (i > 0) {
        await yieldToUiThread();
      }
      const page = copiedPages[i];
      const pageState = snapshot.pages[i];
      outDoc.addPage(page);

      if (pageState.rotationDelta !== 0) {
        const currentRot = page.getRotation().angle;
        page.setRotation(degrees((currentRot + pageState.rotationDelta) % 360));
      }

      const box = getPageBox(page);

      // 0. Draw any cleaned scan backgrounds underneath text patches and annotations
      const cleanBgObjects = snapshot.objects.filter(
        (obj) =>
          obj.pageIndex === pageState.originalPageIndex &&
          obj.id.startsWith('clean-bg-')
      );
      for (const bgObj of cleanBgObjects) {
        await drawImageObjectOnPage(outDoc, page, box, bgObj);
      }

      // 1. Inline text edits: remove/mask ONLY old text box, then draw 100% True Native Vector text
      const patches = Object.values(snapshot.textPatches).filter(
        (p) =>
          p.pageIndex === pageState.originalPageIndex &&
          (p.deleted || p.newText !== p.originalText || Boolean(p.styleChanged))
      );

      let hiResPageCanvas: HTMLCanvasElement | null = null;
      let exportNeighborSpans: Array<{ id?: string; nx: number; ny: number; nw: number; nh: number }> = [];
      let exportImageFrames: Array<{ nx: number; ny: number; nw: number; nh: number }> = [];

      if (patches.length > 0 && pdfJsDoc) {
        try {
          const pageJs = await pdfJsDoc.getPage(pageState.originalPageIndex + 1);
          const vp1 = pageJs.getViewport({ scale: 1 });
          const dpiScale = Math.max(
            4.0,
            Math.min(4.3, 3650 / Math.max(1, vp1.width, vp1.height))
          );
          hiResPageCanvas = document.createElement('canvas');
          await renderPdfPageToCanvas(pageJs, hiResPageCanvas, dpiScale, 0, 1, undefined, 3800);
          exportImageFrames = await extractEmbeddedImageFrames(
            pageJs,
            pageState.originalPageIndex,
            vp1
          ).catch(() => []);

          try {
            const tc = await pageJs.getTextContent();
            const vw1 = Math.max(1, vp1.width);
            const vh1 = Math.max(1, vp1.height);
            const rawBoxes: Array<{ nx: number; ny: number; nw: number; nh: number; baselineY: number }> = [];
            for (const item of tc.items) {
              if (!('str' in item) || !item.str.trim()) continue;
              const tx = pdfjsLib.Util.transform(vp1.transform, item.transform);
              const fh = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 12;
              const w = Math.max(4, (item.width || 0) > 1 ? item.width : fh * item.str.length * 0.54);
              const h = Math.max(6, fh * 1.18);
              const topY = tx[5] - fh * 0.92;
              rawBoxes.push({
                nx: Math.max(0, tx[4] / vw1),
                ny: Math.max(0, topY / vh1),
                nw: Math.min(1, w / vw1),
                nh: Math.min(1, h / vh1),
                baselineY: tx[5],
              });
            }
            rawBoxes.sort((a, b) =>
              Math.abs(a.baselineY - b.baselineY) <= Math.max(a.nh, b.nh) * vh1 * 0.35
                ? a.nx - b.nx
                : a.baselineY - b.baselineY
            );
            for (const rb of rawBoxes) {
              const prev = exportNeighborSpans[exportNeighborSpans.length - 1];
              if (
                prev &&
                Math.abs(rb.ny - prev.ny) <= Math.max(prev.nh, rb.nh) * 0.4 &&
                rb.nx - (prev.nx + prev.nw) >= -prev.nh * 0.5 &&
                rb.nx - (prev.nx + prev.nw) <= prev.nh * 1.1
              ) {
                const right = Math.max(prev.nx + prev.nw, rb.nx + rb.nw);
                prev.nw = right - prev.nx;
                prev.ny = Math.min(prev.ny, rb.ny);
                prev.nh = Math.max(prev.nh, rb.nh);
              } else {
                exportNeighborSpans.push({ nx: rb.nx, ny: rb.ny, nw: rb.nw, nh: rb.nh });
              }
            }
          } catch {
            exportNeighborSpans = [];
          }
        } catch {
          releaseCanvasMemory(hiResPageCanvas);
          hiResPageCanvas = null;
        }
      }

      try {
        for (const patch of patches) {
          const fontSize = Math.max(5, patch.fontSizePts);
          const resolvedWeight = resolveFontWeight(patch.isBold, patch.fontWeight);

          const surgical = patch.deleted
            ? {
                prefixLen: 0,
                untouchedPrefix: '',
                oldTailText: patch.originalText,
                newTailText: '',
                splitRatio: 0,
              }
            : computeSurgicalTextDiff({
                originalText: patch.originalText,
                newText: patch.newText,
                fontSizePts: fontSize,
                fontFamily: patch.fontFamily,
                fontWeight: resolvedWeight,
                isBold: patch.isBold,
                isItalic: patch.isItalic,
                srcCanvas: hiResPageCanvas,
                nx: patch.nx,
                ny: patch.ny,
                nw: patch.nw,
                nh: patch.nh,
              });

          const hasUntouchedPrefix = surgical.prefixLen > 0 && !patch.deleted;
          const effectiveNx = hasUntouchedPrefix
            ? patch.nx + patch.nw * surgical.splitRatio
            : patch.nx;
          const effectiveNw = hasUntouchedPrefix
            ? Math.max(0.002, patch.nw * (1 - surgical.splitRatio))
            : patch.nw;
          const textToRender = hasUntouchedPrefix ? surgical.newTailText : patch.newText;

          const cleanRenderLine = textToRender.replace(/\r?\n/g, ' ');
          const charSpacingPtsForMeasure =
            !containsDevanagari(cleanRenderLine) &&
            patch.letterSpacingEm &&
            Math.abs(patch.letterSpacingEm) >= 0.01
              ? Number((patch.letterSpacingEm * fontSize).toFixed(3))
              : 0;
          const canvasMeasuredPts =
            !patch.deleted && cleanRenderLine.trim().length > 0
              ? measureTextWidthPts(
                  cleanRenderLine,
                  fontSize,
                  patch.fontFamily,
                  patch.isBold,
                  patch.isItalic,
                  resolvedWeight,
                  patch.letterSpacingEm || 0
                )
              : 0;
          const fontMeasuredPts =
            !patch.deleted && cleanRenderLine.trim().length > 0
              ? Object.keys(unicodeFonts).length > 0
                ? measureMixedScriptTextWidth(
                    cleanRenderLine,
                    fontSize,
                    patch.fontFamily,
                    patch.isBold,
                    unicodeFonts,
                    resolvedWeight
                  ) +
                  Math.max(0, charSpacingPtsForMeasure) * Array.from(cleanRenderLine).length
                : pickFont(
                    fontMap,
                    patch.fontFamily,
                    resolvedWeight === 700 || patch.isBold,
                    patch.isItalic
                  ).widthOfTextAtSize(sanitizeWinAnsiText(cleanRenderLine), fontSize)
              : 0;
          const newTextWidthPts = Math.max(canvasMeasuredPts, fontMeasuredPts);

          // Expand erase box to full ascender-descender height (+3px top/bottom) and Math.max(oldWidth, newTextWidth) + 2px (0px left)
          const eraseRect = computeExpandedEraseRect(
            effectiveNx,
            patch.ny,
            effectiveNw,
            patch.nh,
            {
              pageWidthPts: box.width,
              pageHeightPts: box.height,
              targetNewWidthPts: newTextWidthPts,
              srcCanvas: hiResPageCanvas,
              hasUntouchedPrefix,
              selfSpanId: patch.spanId,
              neighborSpans: exportNeighborSpans,
              neighborImages: exportImageFrames,
            }
          );

          const rectX = box.x + eraseRect.nx * box.width;
          const rectW = Math.max(3, eraseRect.nw * box.width);
          const rectH = Math.max(4, eraseRect.nh * box.height);
          const rectY = box.y + (1 - (eraseRect.ny + eraseRect.nh)) * box.height;

          const needsMask =
            patch.deleted || !hasUntouchedPrefix || surgical.oldTailText.trim().length > 0;

          if (needsMask) {
            let masked = false;
            if (hiResPageCanvas) {
              try {
                const surface = classifyEraseBackgroundSurface(
                  hiResPageCanvas,
                  eraseRect.nx,
                  eraseRect.ny,
                  eraseRect.nw,
                  eraseRect.nh,
                  { pageWidthPts: box.width }
                );
                if (surface.isUniformSolid) {
                  // Pure crisp vector rectangle for white/uniform tinted PDFs
                  page.drawRectangle({
                    x: rectX,
                    y: rectY,
                    width: rectW,
                    height: rectH,
                    color: hexToRgb(surface.solidColorHex),
                  });
                  masked = true;
                } else {
                  // 4x vertical-column + wave-texture patch strictly for patterned cards (e.g. Voter ID)
                  const patchPng = await generateInpaintedPatchPngBytes(
                    hiResPageCanvas,
                    eraseRect.nx,
                    eraseRect.ny,
                    eraseRect.nw,
                    eraseRect.nh,
                    { pageWidthPts: box.width }
                  );
                  const embeddedPatch = await outDoc.embedPng(patchPng);
                  page.drawImage(embeddedPatch, {
                    x: rectX,
                    y: rectY,
                    width: rectW,
                    height: rectH,
                  });
                  masked = true;
                }
              } catch {
                masked = false;
              }
            }

            if (!masked) {
              page.drawRectangle({
                x: rectX,
                y: rectY,
                width: rectW,
                height: rectH,
                color: hexToRgb(patch.bgColor || '#ffffff'),
              });
            }
          }

          // Draw ALL edited text via true native vector page.drawText() + @pdf-lib/fontkit TrueType fonts
          if (!patch.deleted && textToRender.trim().length > 0) {
            const baselineRatio = patch.baselineOffsetRatio ?? 0.82;
            const baselineY =
              box.y + (1 - (patch.ny + patch.nh * baselineRatio)) * box.height;
            const colorHex =
              hasUntouchedPrefix && hiResPageCanvas && !patch.styleChanged
                ? sampleUntouchedPrefixInkHex(
                    hiResPageCanvas,
                    patch.nx,
                    patch.ny,
                    Math.max(0.002, effectiveNx - patch.nx),
                    patch.nh,
                    patch.textColor || '#231f20'
                  )
                : patch.textColor || '#231f20';
            const inkColor = hexToRgb(colorHex);
            const cleanLineText = textToRender.replace(/\r?\n/g, ' ');
            const drawStartX = box.x + effectiveNx * box.width;
            const charSpacingPts =
              !containsDevanagari(cleanLineText) &&
              patch.letterSpacingEm &&
              Math.abs(patch.letterSpacingEm) >= 0.01
                ? Number((patch.letterSpacingEm * fontSize).toFixed(3))
                : 0;

            if (Object.keys(unicodeFonts).length > 0) {
              drawMixedScriptTextLine({
                page,
                text: cleanLineText,
                x: drawStartX,
                y: baselineY,
                size: fontSize,
                family: patch.fontFamily,
                isBold: patch.isBold,
                fontWeight: resolvedWeight,
                color: inkColor,
                opacity: 1,
                charSpacingPts,
                unicodeFonts,
              });
            } else {
              const winFont = pickFont(
                fontMap,
                patch.fontFamily,
                resolvedWeight === 700 || patch.isBold,
                patch.isItalic
              );
              const safeText = sanitizeWinAnsiText(cleanLineText);
              const useMediumStroke = resolvedWeight === 500 && !patch.isBold;
              if (charSpacingPts !== 0) {
                page.pushOperators(setCharacterSpacing(charSpacingPts));
              }
              if (useMediumStroke) {
                page.pushOperators(
                  setTextRenderingMode(TextRenderingMode.FillAndOutline),
                  setLineWidth(Number((fontSize * 0.016).toFixed(3))),
                  setStrokingColor(inkColor)
                );
              }
              page.drawText(safeText, {
                x: drawStartX,
                y: baselineY,
                size: fontSize,
                lineHeight: fontSize * (patch.lineHeightRatio ?? 1.15),
                font: winFont,
                color: inkColor,
                opacity: 1,
              });
              if (useMediumStroke) {
                page.pushOperators(setTextRenderingMode(TextRenderingMode.Fill));
              }
              if (charSpacingPts !== 0) {
                page.pushOperators(setCharacterSpacing(0));
              }
            }
          }
        }
      } finally {
        releaseCanvasMemory(hiResPageCanvas);
        hiResPageCanvas = null;
      }

      // 2. Apply placed objects (text via native TrueType vector, images, signatures, shapes, whiteouts)
      const pageObjects = snapshot.objects.filter(
        (obj) =>
          obj.pageIndex === pageState.originalPageIndex &&
          !obj.id.startsWith('clean-bg-')
      );

      for (const obj of pageObjects) {
        const objX = box.x + obj.nx * box.width;
        const objW = obj.nw * box.width;
        const objH = obj.nh * box.height;
        const objY = box.y + (1 - (obj.ny + obj.nh)) * box.height;

        if (obj.type === 'whiteout') {
          page.drawRectangle({
            x: objX,
            y: objY,
            width: Math.max(2, objW),
            height: Math.max(2, objH),
            color: hexToRgb(obj.fillColor || '#ffffff'),
          });
        } else if (obj.type === 'redact') {
          page.drawRectangle({
            x: objX,
            y: objY,
            width: Math.max(2, objW),
            height: Math.max(2, objH),
            color: rgb(0, 0, 0),
          });
        } else if (obj.type === 'highlight') {
          page.drawRectangle({
            x: objX,
            y: objY,
            width: Math.max(2, objW),
            height: Math.max(2, objH),
            color: hexToRgb(obj.fillColor || '#fde047'),
            opacity: obj.opacity ?? 0.38,
          });
        } else if (obj.type === 'rect') {
          page.drawRectangle({
            x: objX,
            y: objY,
            width: Math.max(2, objW),
            height: Math.max(2, objH),
            borderColor: hexToRgb(obj.color || '#2563eb'),
            borderWidth: obj.strokeWidth ?? 2,
            color: obj.fillColor && obj.fillColor !== 'transparent' ? hexToRgb(obj.fillColor) : undefined,
            opacity: obj.fillColor && obj.fillColor !== 'transparent' ? (obj.opacity ?? 0.2) : undefined,
          });
        } else if (obj.type === 'circle') {
          page.drawEllipse({
            x: objX + objW / 2,
            y: objY + objH / 2,
            xScale: Math.max(1, objW / 2),
            yScale: Math.max(1, objH / 2),
            borderColor: hexToRgb(obj.color || '#2563eb'),
            borderWidth: obj.strokeWidth ?? 2,
            color: obj.fillColor && obj.fillColor !== 'transparent' ? hexToRgb(obj.fillColor) : undefined,
            opacity: obj.fillColor && obj.fillColor !== 'transparent' ? (obj.opacity ?? 0.2) : undefined,
          });
        } else if (obj.type === 'line' && obj.x1 !== undefined && obj.y1 !== undefined && obj.x2 !== undefined && obj.y2 !== undefined) {
          const pStart = toPdfPoint(box, obj.x1, obj.y1);
          const pEnd = toPdfPoint(box, obj.x2, obj.y2);
          page.drawLine({
            start: pStart,
            end: pEnd,
            thickness: obj.strokeWidth ?? 2.5,
            color: hexToRgb(obj.color || '#2563eb'),
            lineCap: LineCapStyle.Round,
          });
        } else if (obj.type === 'draw' && obj.points && obj.points.length > 1) {
          const strokeColor = hexToRgb(obj.color || '#2563eb');
          const thickness = obj.strokeWidth ?? 2.5;
          for (let k = 1; k < obj.points.length; k++) {
            const prev = toPdfPoint(box, obj.points[k - 1].x, obj.points[k - 1].y);
            const curr = toPdfPoint(box, obj.points[k].x, obj.points[k].y);
            page.drawLine({
              start: prev,
              end: curr,
              thickness,
              color: strokeColor,
              lineCap: LineCapStyle.Round,
              opacity: obj.opacity ?? 1,
            });
          }
        } else if (obj.type === 'text' && obj.text) {
          const fontSize = obj.fontSizePts ?? 14;
          const lines = obj.text.split('\n');
          const lineHeight = fontSize * 1.25;
          const startY = objY + objH - fontSize;
          const colorHex = obj.color || '#111827';
          const inkColor = hexToRgb(colorHex);
          const objWeight = resolveFontWeight(Boolean(obj.isBold), obj.fontWeight);

          if (Object.keys(unicodeFonts).length > 0) {
            lines.forEach((line, lineIdx) => {
              drawMixedScriptTextLine({
                page,
                text: line,
                x: objX,
                y: startY - lineIdx * lineHeight,
                size: fontSize,
                family: obj.fontFamily || 'helvetica',
                isBold: Boolean(obj.isBold),
                fontWeight: objWeight,
                color: inkColor,
                opacity: 1,
                unicodeFonts,
              });
            });
          } else {
            const font = pickFont(fontMap, obj.fontFamily, obj.isBold, obj.isItalic);
            lines.forEach((line, lineIdx) => {
              page.drawText(sanitizeWinAnsiText(line), {
                x: objX,
                y: startY - lineIdx * lineHeight,
                size: fontSize,
                font,
                color: inkColor,
                opacity: 1,
              });
            });
          }
        } else if (obj.type === 'image' && obj.imageDataUrl) {
          await drawImageObjectOnPage(outDoc, page, box, obj);
        }
      }

      // 3. Crop
      if (pageState.crop) {
        const { top, right, bottom, left } = pageState.crop;
        const newX = box.x + left * box.width;
        const newY = box.y + bottom * box.height;
        const newW = Math.max(40, box.width * (1 - left - right));
        const newH = Math.max(40, box.height * (1 - top - bottom));
        page.setCropBox(newX, newY, newW, newH);
        page.setMediaBox(newX, newY, newW, newH);
      }

      const activeBox = page.getCropBox() || page.getMediaBox();

      // 4. Watermark (native vector)
      if (snapshot.watermark.enabled && snapshot.watermark.text.trim()) {
        const rawWm = snapshot.watermark.text.trim();
        const wmSize = snapshot.watermark.fontSize;
        const wmColor = hexToRgb(snapshot.watermark.color);
        const rad = (snapshot.watermark.rotation * Math.PI) / 180;
        if (Object.keys(unicodeFonts).length > 0) {
          const textWidth = measureMixedScriptTextWidth(
            rawWm,
            wmSize,
            'helvetica',
            true,
            unicodeFonts,
            700
          );
          const cx = activeBox.x + activeBox.width / 2 - (textWidth / 2) * Math.cos(rad);
          const cy = activeBox.y + activeBox.height / 2 - (textWidth / 2) * Math.sin(rad);
          drawMixedScriptTextLine({
            page,
            text: rawWm,
            x: cx,
            y: cy,
            size: wmSize,
            family: 'helvetica',
            isBold: true,
            fontWeight: 700,
            color: wmColor,
            opacity: snapshot.watermark.opacity,
            rotate: degrees(snapshot.watermark.rotation),
            unicodeFonts,
          });
        } else {
          const wmFont = fontMap.helvetica.bold;
          const wmText = sanitizeWinAnsiText(rawWm);
          const textWidth = wmFont.widthOfTextAtSize(wmText, wmSize);
          const cx = activeBox.x + activeBox.width / 2 - (textWidth / 2) * Math.cos(rad);
          const cy = activeBox.y + activeBox.height / 2 - (textWidth / 2) * Math.sin(rad);

          page.drawText(wmText, {
            x: cx,
            y: cy,
            size: wmSize,
            font: wmFont,
            color: wmColor,
            opacity: snapshot.watermark.opacity,
            rotate: degrees(snapshot.watermark.rotation),
          });
        }
      }

      // 5. Page Numbers
      if (snapshot.pageNumbers.enabled) {
        const pnFont = fontMap.helvetica.normal;
        const num = snapshot.pageNumbers.startFrom + i;
        const label =
          snapshot.pageNumbers.format === 'page-of-total'
            ? `Page ${num} of ${totalOutPages + snapshot.pageNumbers.startFrom - 1}`
            : `${num}`;
        const size = snapshot.pageNumbers.fontSize;
        const textW = pnFont.widthOfTextAtSize(label, size);
        const margin = 24;

        let px = activeBox.x + activeBox.width / 2 - textW / 2;
        let py = activeBox.y + margin;

        switch (snapshot.pageNumbers.position) {
          case 'bottom-left':
            px = activeBox.x + margin;
            py = activeBox.y + margin;
            break;
          case 'bottom-right':
            px = activeBox.x + activeBox.width - textW - margin;
            py = activeBox.y + margin;
            break;
          case 'top-center':
            px = activeBox.x + activeBox.width / 2 - textW / 2;
            py = activeBox.y + activeBox.height - margin - size;
            break;
          case 'top-right':
            px = activeBox.x + activeBox.width - textW - margin;
            py = activeBox.y + activeBox.height - margin - size;
            break;
          case 'bottom-center':
          default:
            break;
        }

        page.drawText(label, {
          x: px,
          y: py,
          size,
          font: pnFont,
          color: hexToRgb(snapshot.pageNumbers.color),
          opacity: 1,
        });
      }
    }

    return await outDoc.save();
  } finally {
    await pdfJsDoc?.cleanup?.();
    await pdfJsDoc?.destroy?.();
  }
}
