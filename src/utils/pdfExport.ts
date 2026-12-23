import {
  PDFDocument,
  StandardFonts,
  BlendMode,
  setCharacterSpacing,
  rgb,
  degrees,
  LineCapStyle,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type {
  EditorSnapshot,
  PdfStandardFont,
} from '../types/pdf';
import { yieldToUiThread } from './safeImageRuntime';
import {
  computeExpandedEraseRect,
  generateInpaintedPatchPngBytes,
} from './bgInpainting';
import { releaseCanvasMemory } from './pdfCanvasCore';
import { loadPdfJsDocument, pdfjsLib, renderPdfPageToCanvas } from './pdfWorker';
import {
  containsDevanagari,
  containsNonWinAnsi,
  drawMixedScriptTextLine,
  ensureBrowserDevanagariFontsLoaded,
  loadUnicodeFontsForDoc,
  measureMixedScriptTextWidth,
  renderShapedTextLinePngBytes,
  resolveDevanagariFontKey,
  resolveLatinUnicodeFontKey,
  type DocUnicodeFontSet,
  type UnicodeFontKey,
} from './unicodePdfFonts';
import { computeSurgicalTextDiff } from '../utils/surgicalDiff';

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

/**
 * Maps normalized top-left UI coordinates [0..1] into PDF bottom-left coordinates
 * accounting for the page's visible CropBox/MediaBox.
 */
function getPageBox(page: PDFPage) {
  const box = page.getCropBox() || page.getMediaBox();
  return box;
}

function toPdfPoint(box: { x: number; y: number; width: number; height: number }, nx: number, ny: number) {
  return {
    x: box.x + nx * box.width,
    y: box.y + (1 - ny) * box.height,
  };
}

function sanitizeWinAnsiText(text: string): string {
  // Standard PDF fonts support WinAnsi; replace unsupported glyphs cleanly so pdf-lib never throws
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
    // Fallback: convert arbitrary image data URL through canvas to PNG
    const img = new Image();
    img.src = obj.imageDataUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej();
    });
    const tmp = document.createElement('canvas');
    tmp.width = img.naturalWidth || 200;
    tmp.height = img.naturalHeight || 80;
    const tctx = tmp.getContext('2d');
    tctx?.drawImage(img, 0, 0);
    const pngUrl = tmp.toDataURL('image/png');
    tmp.width = 0;
    tmp.height = 0;
    const pngBytes = await fetch(pngUrl).then((r) => r.arrayBuffer());
    const embedded = await outDoc.embedPng(pngBytes);
    page.drawImage(embedded, {
      x: objX,
      y: objY,
      width: Math.max(8, objW),
      height: Math.max(8, objH),
      ...(obj.isSignature ? { blendMode: BlendMode.Multiply } : {}),
    });
  }
}

function collectNeededUnicodeFontKeys(snapshot: EditorSnapshot): UnicodeFontKey[] {
  const needed = new Set<UnicodeFontKey>();
  const scanText = (txt: string, family: PdfStandardFont = 'helvetica', isBold = false) => {
    if (!containsNonWinAnsi(txt)) return;
    const hasDev = /[\u0900-\u097F\uA8E0-\uA8FF]/.test(txt);
    if (hasDev) {
      needed.add(resolveDevanagariFontKey(isBold));
    }
    needed.add(resolveLatinUnicodeFontKey(family, isBold));
    if (hasDev) {
      needed.add('devanagari-regular');
    }
    needed.add('sans-regular');
  };

  Object.values(snapshot.textPatches).forEach((patch) => {
    if (!patch.deleted && patch.newText) {
      scanText(patch.newText, patch.fontFamily, patch.isBold);
    }
  });
  snapshot.objects.forEach((obj) => {
    if (obj.type === 'text' && obj.text) {
      scanText(obj.text, obj.fontFamily || 'helvetica', Boolean(obj.isBold));
    }
  });
  if (snapshot.watermark.enabled && snapshot.watermark.text) {
    scanText(snapshot.watermark.text, 'helvetica', true);
  }
  return Array.from(needed);
}

export async function exportEditedPdf(
  originalBytes: Uint8Array,
  snapshot: EditorSnapshot
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(originalBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const fontMap = await loadFontMap(outDoc);
  const neededUnicodeKeys = collectNeededUnicodeFontKeys(snapshot);
  if (neededUnicodeKeys.length > 0) {
    await ensureBrowserDevanagariFontsLoaded();
  }
  const unicodeFonts: DocUnicodeFontSet =
    neededUnicodeKeys.length > 0
      ? await loadUnicodeFontsForDoc(outDoc, neededUnicodeKeys)
      : {};

  const pageIndices = snapshot.pages.map((p) => p.originalPageIndex);
  const copiedPages = await outDoc.copyPages(srcDoc, pageIndices);

  const totalOutPages = copiedPages.length;
  const hasInlinePatches = Object.keys(snapshot.textPatches).length > 0;
  let pdfJsDoc: Awaited<ReturnType<typeof loadPdfJsDocument>> | null = null;
  if (hasInlinePatches) {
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

    // 0. Draw cleaned scan backgrounds underneath text patches and annotations
    const cleanBgObjects = snapshot.objects.filter(
      (obj) =>
        obj.pageIndex === pageState.originalPageIndex &&
        obj.id.startsWith('clean-bg-')
    );
    for (const bgObj of cleanBgObjects) {
      await drawImageObjectOnPage(outDoc, page, box, bgObj);
    }

    // 1. Apply inline text edit patches ONLY to spans the user actually modified/deleted
    //    (leaves untouched Hindi/English PDF lines like "जन्म तिथि" 100% intact)
    const patches = Object.values(snapshot.textPatches).filter(
      (p) =>
        p.pageIndex === pageState.originalPageIndex &&
        (p.deleted || p.newText !== p.originalText)
    );

    let hiResPageCanvas: HTMLCanvasElement | null = null;
    let exportNeighborSpans: Array<{ id?: string; nx: number; ny: number; nw: number; nh: number }> = [];
    if (patches.length > 0 && pdfJsDoc) {
      try {
        const pageJs = await pdfJsDoc.getPage(pageState.originalPageIndex + 1);
        const vp1 = pageJs.getViewport({ scale: 1 });
        // Render page at 300 DPI (bounded cleanly <= 3400px edge for mobile RAM safety)
        const dpiScale = Math.max(2.2, Math.min(300 / 72, 3400 / Math.max(1, vp1.width, vp1.height)));
        hiResPageCanvas = document.createElement('canvas');
        await renderPdfPageToCanvas(pageJs, hiResPageCanvas, dpiScale, 0, 1);

        try {
          const tc = await pageJs.getTextContent();
          const vw1 = Math.max(1, vp1.width);
          const vh1 = Math.max(1, vp1.height);
          for (const item of tc.items) {
            if (!('str' in item) || !item.str.trim()) continue;
            const tx = pdfjsLib.Util.transform(vp1.transform, item.transform);
            const fh = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 12;
            const w = Math.max(4, (item.width || 0) > 1 ? item.width : fh * item.str.length * 0.52);
            const h = Math.max(6, fh * 1.08);
            const topY = tx[5] - fh * 0.85;
            exportNeighborSpans.push({
              nx: Math.max(0, tx[4] / vw1),
              ny: Math.max(0, topY / vh1),
              nw: Math.min(1, w / vw1),
              nh: Math.min(1, h / vh1),
            });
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
        const winFont = pickFont(fontMap, patch.fontFamily, patch.isBold, patch.isItalic);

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
        const isUnicode = !patch.deleted && containsNonWinAnsi(textToRender);

        // Expand erase rectangle by 0px on left and +3px on right/top/bottom
        // (protects left neighbor labels like ":" in "DOB: " and nearby rows)
        const eraseRect = computeExpandedEraseRect(
          effectiveNx,
          patch.ny,
          effectiveNw,
          patch.nh,
          {
            pageWidthPts: box.width,
            pageHeightPts: box.height,
            srcCanvas: hiResPageCanvas,
            hasUntouchedPrefix,
            neighborSpans: exportNeighborSpans,
          }
        );

        const rectX = box.x + eraseRect.nx * box.width;
        const rectW = Math.max(3, eraseRect.nw * box.width);
        const rectH = Math.max(4, eraseRect.nh * box.height);
        const rectY = box.y + (1 - (eraseRect.ny + eraseRect.nh)) * box.height;

        let drewTexturePatch = false;
        if (hiResPageCanvas && (!hasUntouchedPrefix || surgical.oldTailText.trim().length > 0)) {
          try {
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
            drewTexturePatch = true;
          } catch {
            drewTexturePatch = false;
          }
        }

        if (!drewTexturePatch && (!hasUntouchedPrefix || surgical.oldTailText.trim().length > 0)) {
          page.drawRectangle({
            x: rectX,
            y: rectY,
            width: rectW,
            height: rectH,
            color: hexToRgb(patch.bgColor || '#ffffff'),
          });
        }

        if (!patch.deleted && textToRender.trim().length > 0) {
          const baselineRatio = patch.baselineOffsetRatio ?? 0.82;
          const baselineY =
            box.y + (1 - (patch.ny + patch.nh * baselineRatio)) * box.height;
          const colorHex = patch.textColor || '#111827';
          const inkColor = hexToRgb(colorHex);
          const cleanLineText = textToRender.replace(/\r?\n/g, ' ');
          const drawStartX = box.x + effectiveNx * box.width;

          let drewShapedDevanagari = false;
          if (containsDevanagari(cleanLineText)) {
            try {
              const sprite = await renderShapedTextLinePngBytes({
                text: cleanLineText,
                fontSizePts: fontSize,
                family: patch.fontFamily,
                isBold: patch.isBold,
                isItalic: patch.isItalic,
                colorHex,
                letterSpacingEm: patch.letterSpacingEm,
                opacity: 1,
              });
              if (sprite) {
                const embeddedSprite = await outDoc.embedPng(sprite.pngBytes);
                page.drawImage(embeddedSprite, {
                  x: drawStartX - sprite.leftOffsetPts,
                  y: baselineY - sprite.descentPts,
                  width: sprite.widthPts,
                  height: sprite.heightPts,
                });
                drewShapedDevanagari = true;
              }
            } catch {
              drewShapedDevanagari = false;
            }
          }

          if (!drewShapedDevanagari) {
            if (isUnicode && Object.keys(unicodeFonts).length > 0) {
              drawMixedScriptTextLine({
                page,
                text: cleanLineText,
                x: drawStartX,
                y: baselineY,
                size: fontSize,
                family: patch.fontFamily,
                isBold: patch.isBold,
                color: inkColor,
                opacity: 1,
                unicodeFonts,
              });
            } else {
              const safeText = sanitizeWinAnsiText(textToRender);
              const charSpacingPts =
                patch.letterSpacingEm && Math.abs(patch.letterSpacingEm) >= 0.012
                  ? Number((patch.letterSpacingEm * fontSize).toFixed(3))
                  : 0;

              if (charSpacingPts !== 0) {
                page.pushOperators(setCharacterSpacing(charSpacingPts));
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
              if (charSpacingPts !== 0) {
                page.pushOperators(setCharacterSpacing(0));
              }
            }
          }
        }
      }
    } finally {
      releaseCanvasMemory(hiResPageCanvas);
      hiResPageCanvas = null;
    }

    // 2. Apply placed objects (text, images, signatures, shapes, drawings, whiteouts, redactions)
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
        const isUnicodeObj = containsNonWinAnsi(obj.text);

        if (containsDevanagari(obj.text)) {
          for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            const line = lines[lineIdx];
            if (!line.trim()) continue;
            const baselineY = startY - lineIdx * lineHeight;
            let drewSprite = false;
            try {
              const sprite = await renderShapedTextLinePngBytes({
                text: line,
                fontSizePts: fontSize,
                family: obj.fontFamily || 'helvetica',
                isBold: Boolean(obj.isBold),
                isItalic: Boolean(obj.isItalic),
                colorHex,
              });
              if (sprite) {
                const embeddedSprite = await outDoc.embedPng(sprite.pngBytes);
                page.drawImage(embeddedSprite, {
                  x: objX - sprite.leftOffsetPts,
                  y: baselineY - sprite.descentPts,
                  width: sprite.widthPts,
                  height: sprite.heightPts,
                });
                drewSprite = true;
              }
            } catch {
              drewSprite = false;
            }
            if (!drewSprite && Object.keys(unicodeFonts).length > 0) {
              drawMixedScriptTextLine({
                page,
                text: line,
                x: objX,
                y: baselineY,
                size: fontSize,
                family: obj.fontFamily || 'helvetica',
                isBold: Boolean(obj.isBold),
                color: inkColor,
                unicodeFonts,
              });
            }
          }
        } else if (isUnicodeObj && Object.keys(unicodeFonts).length > 0) {
          lines.forEach((line, lineIdx) => {
            drawMixedScriptTextLine({
              page,
              text: line,
              x: objX,
              y: startY - lineIdx * lineHeight,
              size: fontSize,
              family: obj.fontFamily || 'helvetica',
              isBold: Boolean(obj.isBold),
              color: inkColor,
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
            });
          });
        }
      } else if (obj.type === 'image' && obj.imageDataUrl) {
        await drawImageObjectOnPage(outDoc, page, box, obj);
      }
    }

    // 3. Apply crop if configured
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

    // 4. Watermark
    if (snapshot.watermark.enabled && snapshot.watermark.text.trim()) {
      const rawWm = snapshot.watermark.text.trim();
      const wmSize = snapshot.watermark.fontSize;
      const wmColor = hexToRgb(snapshot.watermark.color);
      if (containsNonWinAnsi(rawWm) && Object.keys(unicodeFonts).length > 0) {
        const textWidth = measureMixedScriptTextWidth(
          rawWm,
          wmSize,
          'helvetica',
          true,
          unicodeFonts
        );
        const cx = activeBox.x + activeBox.width / 2 - textWidth / 2;
        const cy = activeBox.y + activeBox.height / 2;
        drawMixedScriptTextLine({
          page,
          text: rawWm,
          x: cx,
          y: cy,
          size: wmSize,
          family: 'helvetica',
          isBold: true,
          color: wmColor,
          opacity: snapshot.watermark.opacity,
          unicodeFonts,
        });
      } else {
        const wmFont = fontMap.helvetica.bold;
        const wmText = sanitizeWinAnsiText(rawWm);
        const textWidth = wmFont.widthOfTextAtSize(wmText, wmSize);
        const rad = (snapshot.watermark.rotation * Math.PI) / 180;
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
      });
    }
  }

  return await outDoc.save();
  } finally {
    await pdfJsDoc?.cleanup?.();
    await pdfJsDoc?.destroy?.();
  }
}
