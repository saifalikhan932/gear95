import JSZip from 'jszip';
import mammoth from 'mammoth';
import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import {
  A4_CANVAS_LANDSCAPE,
  A4_CANVAS_PORTRAIT,
  UI_FONT_STACK,
  canvasToBlob,
  canvasesToPdfOutput,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  releaseCanvasMemory,
  type GeneratedDocOutput,
} from './pdfCanvasCore';

function escapeXml(val: string): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isWinAnsiSafe(text: string): boolean {
  return !/[^\t\n\r\u0020-\u007E\u00A0-\u00FF\u20AC\u2018-\u2022]/.test(text);
}

function hexToRgb01(hex: string): ReturnType<typeof rgb> {
  const c = hex.replace('#', '');
  const r = parseInt(c.slice(0, 2), 16) || 0;
  const g = parseInt(c.slice(2, 4), 16) || 0;
  const b = parseInt(c.slice(4, 6), 16) || 0;
  return rgb(r / 255, g / 255, b / 255);
}

function wrapVectorParagraphs(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let curr = '';
    for (const word of words) {
      const candidate = curr ? `${curr} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) > maxWidth && curr) {
        lines.push(curr);
        curr = word;
      } else {
        curr = candidate;
      }
    }
    if (curr) lines.push(curr);
  }
  return lines;
}

/* -------------------------------------------------------------------------- */
/*  1. LIVE WORD (.DOCX) PARSER, WRITER & PDF PREVIEW                         */
/* -------------------------------------------------------------------------- */
export interface EditableWordDoc {
  title: string;
  subtitle: string;
  bodyText: string;
  tableRows: string[][];
  headerImageDataUrl?: string;
  accentHex?: string;
}

function cleanDocxHex(hex?: string, fallback = '2563EB'): string {
  const clean = (hex || '').replace('#', '').trim();
  return /^[0-9a-f]{6}$/i.test(clean) ? clean.toUpperCase() : fallback;
}

async function decodeImageForEmbed(
  dataUrl: string
): Promise<{ bytes: Uint8Array; isPng: boolean; naturalW: number; naturalH: number } | null> {
  if (!dataUrl) return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = dataUrl;
    });
    const naturalW = Math.max(1, img.naturalWidth || 800);
    const naturalH = Math.max(1, img.naturalHeight || 600);
    const isPng = dataUrl.startsWith('data:image/png');
    const isJpg = dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg');
    if (isPng || isJpg) {
      const buf = await fetch(dataUrl).then((r) => r.arrayBuffer());
      return { bytes: new Uint8Array(buf), isPng, naturalW, naturalH };
    }
    const maxEdge = 1600;
    const s = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(naturalW * s));
    c.height = Math.max(1, Math.round(naturalH * s));
    const ctx = c.getContext('2d');
    if (!ctx) {
      releaseCanvasMemory(c);
      return null;
    }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const pngBlob = await canvasToBlob(c, 'image/png', 1);
    releaseCanvasMemory(c);
    const buf = await pngBlob.arrayBuffer();
    return { bytes: new Uint8Array(buf), isPng: true, naturalW, naturalH };
  } catch {
    return null;
  }
}

export async function parseDocxFile(file: File): Promise<EditableWordDoc> {
  const buf = await file.arrayBuffer();
  const res = await mammoth.convertToHtml({ arrayBuffer: buf });
  const parser = new DOMParser();
  const doc = parser.parseFromString(res.value || '', 'text/html');

  let title = file.name.replace(/\.docx?$/i, '');
  const paragraphs: string[] = [];
  const tableRows: string[][] = [];

  Array.from(doc.body.children).forEach((el, idx) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'h1' && idx === 0 && el.textContent?.trim()) {
      title = el.textContent.trim();
      return;
    }
    if (tag === 'table') {
      el.querySelectorAll('tr').forEach((tr) => {
        const row = Array.from(tr.querySelectorAll('th,td')).map((c) =>
          (c.textContent || '').trim()
        );
        if (row.some(Boolean)) tableRows.push(row);
      });
      return;
    }
    const text = (el.textContent || '').trim();
    if (text) paragraphs.push(text);
  });

  if (paragraphs.length === 0) {
    const raw = await mammoth.extractRawText({ arrayBuffer: buf });
    if (raw.value.trim()) paragraphs.push(raw.value.trim());
  }

  return {
    title,
    subtitle: 'Edited Offline in Gear95 Word Editor',
    bodyText: paragraphs.join('\n\n'),
    tableRows:
      tableRows.length > 0
        ? tableRows
        : [
            ['Item / Particular', 'Details', 'Status'],
            ['Row 1', 'Sample entry', 'Active'],
          ],
  };
}

export async function exportEditableWordToDocxBlob(docData: EditableWordDoc): Promise<Blob> {
  const children: Array<Paragraph | Table> = [];
  const accentHex = cleanDocxHex(docData.accentHex, '2563EB');

  if (docData.headerImageDataUrl) {
    const imgInfo = await decodeImageForEmbed(docData.headerImageDataUrl);
    if (imgInfo) {
      const maxW = 540;
      const maxH = 260;
      const fit = Math.min(maxW / imgInfo.naturalW, maxH / imgInfo.naturalH, 1);
      children.push(
        new Paragraph({
          spacing: { after: 180 },
          children: [
            new ImageRun({
              data: imgInfo.bytes,
              type: imgInfo.isPng ? 'png' : 'jpg',
              transformation: {
                width: Math.max(40, Math.round(imgInfo.naturalW * fit)),
                height: Math.max(30, Math.round(imgInfo.naturalH * fit)),
              },
            }),
          ],
        })
      );
    }
  }

  if (docData.title.trim()) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun({ text: docData.title.trim(), bold: true, size: 32 })],
      })
    );
  }
  if (docData.subtitle.trim()) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: docData.subtitle.trim(), color: accentHex, size: 22 })],
      })
    );
  }

  docData.bodyText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .forEach((block) => {
      const clean = block.trim();
      if (!clean) return;
      children.push(
        new Paragraph({
          spacing: { after: 140 },
          children: [new TextRun({ text: clean, size: 24 })],
        })
      );
    });

  if (docData.tableRows.length > 0) {
    const table = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: docData.tableRows.map(
        (r, rIdx) =>
          new TableRow({
            children: r.map(
              (cell) =>
                new TableCell({
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: cell || '',
                          bold: rIdx === 0,
                          size: 22,
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
      ),
    });
    children.push(new Paragraph({ text: '' }), table);
  }

  const doc = new Document({
    sections: [{ children }],
  });
  return await Packer.toBlob(doc);
}

export async function renderWordDocToPdf(docData: EditableWordDoc): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const margin = 100;
  const cw = width - margin * 2;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const accentCss = docData.accentHex && /^#[0-9a-f]{6}$/i.test(docData.accentHex) ? docData.accentHex : '#2563EB';
  const accentRgb = hexToRgb01(accentCss);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  let y = 120;
  let embeddedPhotoInfo: { bytes: Uint8Array; isPng: boolean; drawW: number; drawH: number } | null =
    null;

  if (docData.headerImageDataUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = docData.headerImageDataUrl!;
      });
      const maxPhotoW = cw;
      const maxPhotoH = 720;
      const fit = Math.min(
        maxPhotoW / Math.max(1, img.naturalWidth),
        maxPhotoH / Math.max(1, img.naturalHeight)
      );
      const drawW = Math.round(img.naturalWidth * fit);
      const drawH = Math.round(img.naturalHeight * fit);
      const px = margin + Math.round((cw - drawW) / 2);

      ctx.save();
      drawRoundedRectPath(ctx, px, y, drawW, drawH, 16);
      ctx.clip();
      ctx.drawImage(img, px, y, drawW, drawH);
      ctx.restore();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      drawRoundedRectPath(ctx, px, y, drawW, drawH, 16);
      ctx.stroke();

      y += drawH + 58;
      const decoded = await decodeImageForEmbed(docData.headerImageDataUrl);
      if (decoded) {
        const ptMaxW = 595.28 - 84;
        const ptMaxH = 195;
        const ptFit = Math.min(ptMaxW / decoded.naturalW, ptMaxH / decoded.naturalH);
        embeddedPhotoInfo = {
          bytes: decoded.bytes,
          isPng: decoded.isPng,
          drawW: decoded.naturalW * ptFit,
          drawH: decoded.naturalH * ptFit,
        };
      }
    } catch {
      // Ignore header image decode issues gracefully
    }
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 44px ${UI_FONT_STACK}`;
  ctx.fillText(docData.title || 'Untitled Document', margin, y, cw);
  y += 44;

  if (docData.subtitle.trim()) {
    ctx.fillStyle = accentCss;
    ctx.font = `600 22px ${UI_FONT_STACK}`;
    ctx.fillText(docData.subtitle.trim(), margin, y, cw);
    y += 32;
  }

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, y);
  ctx.lineTo(width - margin, y);
  ctx.stroke();
  y += 42;

  ctx.fillStyle = '#1E293B';
  ctx.font = `500 24px ${UI_FONT_STACK}`;
  y = drawWrappedText(ctx, docData.bodyText || '', margin, y, cw, 38) + 34;

  if (docData.tableRows.length > 0 && y < height - 220) {
    const colCount = Math.max(1, ...docData.tableRows.map((r) => r.length));
    const colW = cw / colCount;
    docData.tableRows.slice(0, 14).forEach((row, rIdx) => {
      if (y > height - 120) return;
      const rh = 54;
      ctx.fillStyle = rIdx === 0 ? accentCss : rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      ctx.fillRect(margin, y, cw, rh);
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(margin, y, cw, rh);

      for (let c = 0; c < colCount; c++) {
        ctx.fillStyle = rIdx === 0 ? '#FFFFFF' : '#0F172A';
        ctx.font = `${rIdx === 0 ? '800 21px' : '500 20px'} ${UI_FONT_STACK}`;
        ctx.fillText(row[c] || '', margin + c * colW + 14, y + 34, colW - 24);
      }
      y += rh;
    });
  }

  const allText = [
    docData.title,
    docData.subtitle,
    docData.bodyText,
    ...docData.tableRows.flat(),
  ].join('\n');

  const rasterOut = await canvasesToPdfOutput([canvas], 'portrait');
  if (!isWinAnsiSafe(allText)) {
    return rasterOut;
  }

  // Produce crisp 100% vector PDF with selectable text while preserving high-res full-color photo
  const vecDoc = await PDFDocument.create();
  const fontReg = await vecDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await vecDoc.embedFont(StandardFonts.HelveticaBold);
  const [pw, ph] = PageSizes.A4;
  const ptMargin = 42;
  const maxW = pw - ptMargin * 2;
  let page = vecDoc.addPage([pw, ph]);
  page.drawRectangle({
    x: 20,
    y: 20,
    width: pw - 40,
    height: ph - 40,
    borderColor: rgb(0.89, 0.91, 0.94),
    borderWidth: 1,
  });

  let vy = ph - 46;
  if (embeddedPhotoInfo) {
    try {
      const pic = embeddedPhotoInfo.isPng
        ? await vecDoc.embedPng(embeddedPhotoInfo.bytes)
        : await vecDoc.embedJpg(embeddedPhotoInfo.bytes);
      page.drawImage(pic, {
        x: (pw - embeddedPhotoInfo.drawW) / 2,
        y: vy - embeddedPhotoInfo.drawH,
        width: embeddedPhotoInfo.drawW,
        height: embeddedPhotoInfo.drawH,
      });
      vy -= embeddedPhotoInfo.drawH + 22;
    } catch {
      // skip if image embed fails
    }
  } else {
    vy = ph - 58;
  }

  page.drawText(docData.title || 'Untitled Document', {
    x: ptMargin,
    y: vy,
    size: 17,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
    maxWidth: maxW,
  });
  vy -= 18;

  if (docData.subtitle.trim()) {
    page.drawText(docData.subtitle.trim(), {
      x: ptMargin,
      y: vy,
      size: 9.5,
      font: fontBold,
      color: accentRgb,
      maxWidth: maxW,
    });
    vy -= 14;
  }

  page.drawLine({
    start: { x: ptMargin, y: vy },
    end: { x: pw - ptMargin, y: vy },
    thickness: 0.9,
    color: rgb(0.8, 0.84, 0.88),
  });
  vy -= 18;

  const bodyLines = wrapVectorParagraphs(docData.bodyText || '', fontReg, 10.5, maxW);
  for (const line of bodyLines) {
    if (vy < 58) {
      page = vecDoc.addPage([pw, ph]);
      page.drawRectangle({
        x: 20,
        y: 20,
        width: pw - 40,
        height: ph - 40,
        borderColor: rgb(0.89, 0.91, 0.94),
        borderWidth: 1,
      });
      vy = ph - 54;
    }
    if (line) {
      page.drawText(line, {
        x: ptMargin,
        y: vy,
        size: 10.5,
        font: fontReg,
        color: rgb(0.12, 0.16, 0.23),
      });
    }
    vy -= line ? 15 : 9;
  }

  if (docData.tableRows.length > 0) {
    vy -= 10;
    const colCount = Math.max(1, ...docData.tableRows.map((r) => r.length));
    const colW = maxW / colCount;
    for (let rIdx = 0; rIdx < docData.tableRows.length; rIdx++) {
      if (vy < 58) {
        page = vecDoc.addPage([pw, ph]);
        vy = ph - 54;
      }
      const rh = 22;
      const boxY = vy - rh + 5;
      page.drawRectangle({
        x: ptMargin,
        y: boxY,
        width: maxW,
        height: rh,
        color: rIdx === 0 ? accentRgb : rIdx % 2 === 1 ? rgb(0.97, 0.98, 0.99) : rgb(1, 1, 1),
        borderColor: rgb(0.8, 0.84, 0.88),
        borderWidth: 0.75,
      });
      const row = docData.tableRows[rIdx];
      for (let c = 0; c < colCount; c++) {
        const val = (row[c] || '').trim();
        if (val) {
          page.drawText(val.slice(0, 60), {
            x: ptMargin + c * colW + 6,
            y: boxY + 7,
            size: 9,
            font: rIdx === 0 ? fontBold : fontReg,
            color: rIdx === 0 ? rgb(1, 1, 1) : rgb(0.06, 0.09, 0.16),
            maxWidth: colW - 12,
          });
        }
      }
      vy -= rh;
    }
  }

  const vecBytes = await vecDoc.save({ useObjectStreams: true });
  const copy = new Uint8Array(vecBytes.length);
  copy.set(vecBytes);
  return {
    pdfBytes: vecBytes,
    blob: new Blob([copy.buffer], { type: 'application/pdf' }),
    previewDataUrls: rasterOut.previewDataUrls,
    jpgBlob: rasterOut.jpgBlob,
  };
}

/* -------------------------------------------------------------------------- */
/*  2. LIVE EXCEL (.XLSX / .CSV) PARSER, FORMULA ENGINE & WRITER              */
/* -------------------------------------------------------------------------- */
export interface SpreadsheetSheet {
  name: string;
  cells: string[][];
}

export function colIndexToLetter(colIdx: number): string {
  let n = colIdx;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

export function cellRefToCoords(ref: string): { row: number; col: number } | null {
  const m = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  const colStr = m[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < colStr.length; i++) {
    col = col * 26 + (colStr.charCodeAt(i) - 64);
  }
  return { row: parseInt(m[2], 10) - 1, col: col - 1 };
}

function expandRangeRefs(rangeStr: string, grid: string[][], depth: number): number[] {
  const parts = rangeStr.split(':');
  if (parts.length !== 2) return [];
  const a = cellRefToCoords(parts[0]);
  const b = cellRefToCoords(parts[1]);
  if (!a || !b) return [];
  const r1 = Math.min(a.row, b.row);
  const r2 = Math.max(a.row, b.row);
  const c1 = Math.min(a.col, b.col);
  const c2 = Math.max(a.col, b.col);
  const nums: number[] = [];
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const val = Number(evaluateCellDisplay(grid[r]?.[c] || '', grid, depth + 1));
      if (!Number.isNaN(val) && Number.isFinite(val)) nums.push(val);
    }
  }
  return nums;
}

export function evaluateCellDisplay(
  raw: string,
  grid: string[][],
  depth = 0
): string {
  const val = String(raw ?? '');
  if (!val.startsWith('=') || depth > 8) return val;
  const expr = val.slice(1).trim();
  if (!expr) return '';

  try {
    // Handle SUM(...), AVERAGE(...), MIN(...), MAX(...), COUNT(...)
    const aggReplaced = expr.replace(
      /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\(([^)]+)\)/gi,
      (_, fn: string, args: string) => {
        const vals: number[] = [];
        args.split(',').forEach((part) => {
          if (part.includes(':')) {
            vals.push(...expandRangeRefs(part, grid, depth));
          } else {
            const coords = cellRefToCoords(part);
            if (coords) {
              const n = Number(evaluateCellDisplay(grid[coords.row]?.[coords.col] || '', grid, depth + 1));
              if (!Number.isNaN(n)) vals.push(n);
            } else {
              const lit = Number(part.trim());
              if (!Number.isNaN(lit)) vals.push(lit);
            }
          }
        });
        const upper = fn.toUpperCase();
        if (vals.length === 0) return '0';
        if (upper === 'COUNT') return String(vals.length);
        if (upper === 'MIN') return String(Math.min(...vals));
        if (upper === 'MAX') return String(Math.max(...vals));
        const sum = vals.reduce((s, n) => s + n, 0);
        if (upper === 'AVERAGE' || upper === 'AVG') return String(sum / vals.length);
        return String(sum);
      }
    );

    const refsReplaced = aggReplaced.replace(/\b([A-Z]{1,3}\d{1,4})\b/g, (m) => {
      const c = cellRefToCoords(m);
      if (!c) return m;
      const evaluated = evaluateCellDisplay(grid[c.row]?.[c.col] || '', grid, depth + 1);
      const n = Number(evaluated);
      return Number.isNaN(n) ? '0' : String(n);
    });

    if (!/^[0-9+\-*/().\s]+$/.test(refsReplaced)) return '#ERR';
    const result = Function(`"use strict"; return (${refsReplaced});`)();
    if (typeof result === 'number' && Number.isFinite(result)) {
      return Number.isInteger(result) ? String(result) : result.toFixed(2);
    }
    return '#ERR';
  } catch {
    return '#ERR';
  }
}

export function parseCsvLineList(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.length > 0 ? rows : [['Item', 'Qty', 'Rate', 'Total']];
}

export function normalizeGridShape(rows: string[][], minRows = 12, minCols = 6): string[][] {
  const rCount = Math.max(minRows, rows.length);
  const cCount = Math.max(minCols, ...rows.map((r) => r.length));
  return Array.from({ length: rCount }, (_, r) =>
    Array.from({ length: cCount }, (_, c) => rows[r]?.[c] ?? '')
  );
}

export async function parseSpreadsheetFile(file: File): Promise<SpreadsheetSheet[]> {
  if (file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    return [{ name: file.name.replace(/\.csv$/i, '') || 'Sheet1', cells: normalizeGridShape(parseCsvLineList(text)) }];
  }

  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const parser = new DOMParser();

  // Shared strings
  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssDoc = parser.parseFromString(await ssFile.async('text'), 'application/xml');
    ssDoc.querySelectorAll('si').forEach((si) => {
      const joined = Array.from(si.querySelectorAll('t'))
        .map((t) => t.textContent || '')
        .join('');
      sharedStrings.push(joined);
    });
  }

  const sheetFiles = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const sheets: SpreadsheetSheet[] = [];
  for (let idx = 0; idx < sheetFiles.length; idx++) {
    const xmlStr = await zip.file(sheetFiles[idx])!.async('text');
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const grid: string[][] = [];

    doc.querySelectorAll('sheetData > row').forEach((rowEl) => {
      rowEl.querySelectorAll('c').forEach((cEl) => {
        const ref = cEl.getAttribute('r') || '';
        const coords = cellRefToCoords(ref);
        if (!coords) return;
        while (grid.length <= coords.row) grid.push([]);
        const fEl = cEl.querySelector('f');
        if (fEl?.textContent) {
          grid[coords.row][coords.col] = `=${fEl.textContent}`;
          return;
        }
        const type = cEl.getAttribute('t');
        const vEl = cEl.querySelector('v');
        const isEl = cEl.querySelector('is');
        let value = '';
        if (type === 's' && vEl?.textContent) {
          value = sharedStrings[parseInt(vEl.textContent, 10)] ?? '';
        } else if (type === 'inlineStr' && isEl) {
          value = isEl.textContent || '';
        } else {
          value = vEl?.textContent || '';
        }
        grid[coords.row][coords.col] = value;
      });
    });

    sheets.push({
      name: `Sheet${idx + 1}`,
      cells: normalizeGridShape(grid),
    });
  }

  return sheets.length > 0
    ? sheets
    : [{ name: 'Sheet1', cells: normalizeGridShape([['Item', 'Qty', 'Price', 'Total']]) }];
}

export async function exportSheetsToXlsxBlob(sheets: SpreadsheetSheet[]): Promise<Blob> {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', cells: [['']] }];
  const zip = new JSZip();

  const sheetOverrides = safeSheets
    .map(
      (_, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.workbook+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheetOverrides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  const sheetRels = safeSheets
    .map(
      (_, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('');
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRels}
<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  const sheetNodes = safeSheets
    .map(
      (s, idx) =>
        `<sheet name="${escapeXml((s.name || `Sheet${idx + 1}`).slice(0, 31))}" sheetId="${
          idx + 1
        }" r:id="rId${idx + 1}"/>`
    )
    .join('');
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${sheetNodes}</sheets>
</workbook>`
  );

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>
</styleSheet>`
  );

  safeSheets.forEach((sheet, idx) => {
    const rowXml: string[] = [];
    sheet.cells.forEach((row, rIdx) => {
      const cellsXml: string[] = [];
      row.forEach((raw, cIdx) => {
        if (raw === '' || raw === undefined) return;
        const ref = `${colIndexToLetter(cIdx)}${rIdx + 1}`;
        const styleAttr = rIdx === 0 ? ' s="1"' : '';
        if (raw.startsWith('=')) {
          const evaluated = evaluateCellDisplay(raw, sheet.cells);
          const num = Number(evaluated);
          cellsXml.push(
            `<c r="${ref}"${styleAttr}><f>${escapeXml(raw.slice(1))}</f>${
              !Number.isNaN(num) && Number.isFinite(num) ? `<v>${num}</v>` : ''
            }</c>`
          );
        } else if (/^-?\d+(\.\d+)?$/.test(raw.trim())) {
          cellsXml.push(`<c r="${ref}"${styleAttr}><v>${raw.trim()}</v></c>`);
        } else {
          cellsXml.push(
            `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(raw)}</t></is></c>`
          );
        }
      });
      if (cellsXml.length > 0) {
        rowXml.push(`<row r="${rIdx + 1}">${cellsXml.join('')}</row>`);
      }
    });

    zip.file(
      `xl/worksheets/sheet${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>${rowXml.join('')}</sheetData>
</worksheet>`
    );
  });

  return await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function exportSheetToCsvBlob(sheet: SpreadsheetSheet): Blob {
  const lines = sheet.cells
    .filter((r) => r.some((c) => c.trim() !== ''))
    .map((r) =>
      r
        .map((c) => {
          const disp = evaluateCellDisplay(c, sheet.cells);
          return /[,"\n]/.test(disp) ? `"${disp.replace(/"/g, '""')}"` : disp;
        })
        .join(',')
    );
  return new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
}

export async function renderSpreadsheetToPdf(sheet: SpreadsheetSheet): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_LANDSCAPE;
  const margin = 80;
  const cw = width - margin * 2;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'left';
  ctx.font = `900 36px ${UI_FONT_STACK}`;
  ctx.fillText(sheet.name || 'Gear95 Spreadsheet', margin, 85);

  const usedRows = sheet.cells.filter((r) => r.some((c) => c.trim() !== ''));
  const rows = usedRows.length > 0 ? usedRows : [['Empty Sheet']];
  const colCount = Math.max(1, Math.min(10, ...rows.map((r) => r.length)));
  const colW = cw / colCount;
  let y = 125;

  rows.slice(0, 26).forEach((row, rIdx) => {
    const rh = 52;
    ctx.fillStyle = rIdx === 0 ? '#2563EB' : rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
    ctx.fillRect(margin, y, cw, rh);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(margin, y, cw, rh);

    for (let c = 0; c < colCount; c++) {
      const disp = evaluateCellDisplay(row[c] || '', sheet.cells);
      ctx.fillStyle = rIdx === 0 ? '#FFFFFF' : '#0F172A';
      ctx.font = `${rIdx === 0 ? '800 20px' : '500 19px'} ${UI_FONT_STACK}`;
      ctx.fillText(disp, margin + c * colW + 12, y + 33, colW - 20);
      if (c > 0) {
        ctx.beginPath();
        ctx.moveTo(margin + c * colW, y);
        ctx.lineTo(margin + c * colW, y + rh);
        ctx.stroke();
      }
    }
    y += rh;
  });

  const rasterOut = await canvasesToPdfOutput([canvas], 'landscape');
  const flatSheetText = [
    sheet.name || 'Gear95 Spreadsheet',
    ...rows.flat().map((cell) => evaluateCellDisplay(cell || '', sheet.cells)),
  ].join('\n');
  if (!isWinAnsiSafe(flatSheetText)) {
    return rasterOut;
  }

  // Genuine crisp Vector Landscape PDF for spreadsheets
  const vecDoc = await PDFDocument.create();
  const fontReg = await vecDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await vecDoc.embedFont(StandardFonts.HelveticaBold);
  const [pw, ph] = [PageSizes.A4[1], PageSizes.A4[0]];
  const ptMargin = 32;
  const maxW = pw - ptMargin * 2;
  let page = vecDoc.addPage([pw, ph]);
  let vy = ph - 38;
  page.drawText(sheet.name || 'Gear95 Spreadsheet', {
    x: ptMargin,
    y: vy,
    size: 14,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  vy -= 22;

  const colWVec = maxW / colCount;
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    if (vy < 42) {
      page = vecDoc.addPage([pw, ph]);
      vy = ph - 42;
    }
    const rh = 20;
    const boxY = vy - rh + 5;
    page.drawRectangle({
      x: ptMargin,
      y: boxY,
      width: maxW,
      height: rh,
      color: rIdx === 0 ? rgb(0.15, 0.39, 0.92) : rIdx % 2 === 1 ? rgb(0.97, 0.98, 0.99) : rgb(1, 1, 1),
      borderColor: rgb(0.8, 0.84, 0.88),
      borderWidth: 0.75,
    });
    const row = rows[rIdx];
    for (let c = 0; c < colCount; c++) {
      const disp = evaluateCellDisplay(row[c] || '', sheet.cells);
      if (disp) {
        page.drawText(disp.slice(0, 40), {
          x: ptMargin + c * colWVec + 5,
          y: boxY + 6,
          size: 8.5,
          font: rIdx === 0 ? fontBold : fontReg,
          color: rIdx === 0 ? rgb(1, 1, 1) : rgb(0.06, 0.09, 0.16),
          maxWidth: colWVec - 10,
        });
      }
      if (c > 0) {
        page.drawLine({
          start: { x: ptMargin + c * colWVec, y: boxY },
          end: { x: ptMargin + c * colWVec, y: boxY + rh },
          thickness: 0.6,
          color: rgb(0.8, 0.84, 0.88),
        });
      }
    }
    vy -= rh;
  }

  const vecBytes = await vecDoc.save({ useObjectStreams: true });
  const copy = new Uint8Array(vecBytes.length);
  copy.set(vecBytes);
  return {
    pdfBytes: vecBytes,
    blob: new Blob([copy.buffer], { type: 'application/pdf' }),
    previewDataUrls: rasterOut.previewDataUrls,
    jpgBlob: rasterOut.jpgBlob,
  };
}

/* -------------------------------------------------------------------------- */
/*  3. LIVE POWERPOINT (.PPTX) PARSER, WRITER & 16:9 PDF RENDERER             */
/* -------------------------------------------------------------------------- */
export type SlideTheme = 'royal' | 'emerald' | 'slate' | 'amber';

export interface EditablePptSlide {
  id: string;
  title: string;
  bullets: string;
  theme: SlideTheme;
}

const SLIDE_THEME_COLORS: Record<
  SlideTheme,
  { bgHex: string; headerHex: string; textHex: string; accentHex: string }
> = {
  royal: { bgHex: 'FFFFFF', headerHex: '2563EB', textHex: '0F172A', accentHex: 'DBEAFE' },
  emerald: { bgHex: 'FFFFFF', headerHex: '059669', textHex: '0F172A', accentHex: 'D1FAE5' },
  slate: { bgHex: '0F172A', headerHex: '1E293B', textHex: 'F8FAFC', accentHex: '38BDF8' },
  amber: { bgHex: 'FFFBEB', headerHex: 'B45309', textHex: '1E293B', accentHex: 'FDE68A' },
};

export async function parsePptxFile(file: File): Promise<EditablePptSlide[]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const parser = new DOMParser();

  const slideFiles = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const slides: EditablePptSlide[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.file(slideFiles[i])!.async('text');
    const doc = parser.parseFromString(xml, 'application/xml');
    const lines: string[] = [];

    doc.querySelectorAll('p').forEach((p) => {
      const txt = Array.from(p.querySelectorAll('t'))
        .map((t) => t.textContent || '')
        .join('')
        .trim();
      if (txt) lines.push(txt);
    });

    slides.push({
      id: `slide-${Date.now()}-${i}`,
      title: lines[0] || `Slide ${i + 1}`,
      bullets: lines.slice(1).join('\n'),
      theme: 'royal',
    });
  }

  return slides.length > 0
    ? slides
    : [{ id: `slide-${Date.now()}`, title: 'Presentation Title', bullets: 'Point 1\nPoint 2', theme: 'royal' }];
}

export async function exportSlidesToPptxBlob(slides: EditablePptSlide[]): Promise<Blob> {
  const safeSlides =
    slides.length > 0
      ? slides
      : [{ id: 's1', title: 'Gear95 Presentation', bullets: 'Editable slide', theme: 'royal' as const }];
  const zip = new JSZip();

  const slideOverrides = safeSlides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
${slideOverrides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const presRels = safeSlides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    )
    .join('');

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId100" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
<Relationship Id="rId101" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
${presRels}
</Relationships>`
  );

  const sldIdLst = safeSlides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`)
    .join('');

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId100"/></p:sldMasterIdLst>
<p:sldIdLst>${sldIdLst}</p:sldIdLst>
<p:sldSz cx="12192000" cy="6858000"/>
<p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  zip.file(
    'ppt/theme/theme1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Gear95">
<a:themeElements>
<a:clrScheme name="Office"><a:dk1><a:srgbClr val="0F172A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1E293B"/></a:dk2><a:lt2><a:srgbClr val="F8FAFC"/></a:lt2><a:accent1><a:srgbClr val="2563EB"/></a:accent1><a:accent2><a:srgbClr val="059669"/></a:accent2><a:accent3><a:srgbClr val="D97706"/></a:accent3><a:accent4><a:srgbClr val="7C3AED"/></a:accent4><a:accent5><a:srgbClr val="0891B2"/></a:accent5><a:accent6><a:srgbClr val="DC2626"/></a:accent6><a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="6D28D9"/></a:folHlink></a:clrScheme>
<a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
<a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
</a:themeElements>
</a:theme>`
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );

  safeSlides.forEach((slide, idx) => {
    const pal = SLIDE_THEME_COLORS[slide.theme] || SLIDE_THEME_COLORS.royal;
    const bulletLines = slide.bullets
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const bodyParagraphs = (bulletLines.length > 0 ? bulletLines : [''])
      .map(
        (b) =>
          `<a:p><a:r><a:rPr lang="en-IN" sz="2200"><a:solidFill><a:srgbClr val="${pal.textHex}"/></a:solidFill></a:rPr><a:t>${escapeXml(
            b.startsWith('•') ? b : `• ${b}`
          )}</a:t></a:r></a:p>`
      )
      .join('');

    zip.file(
      `ppt/slides/_rels/slide${idx + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
    );

    zip.file(
      `ppt/slides/slide${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld>
<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${pal.bgHex}"/></a:solidFill></p:bgPr></p:bg>
<p:spTree>
<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr/>
<p:sp>
<p:nvSpPr><p:cNvPr id="2" name="HeaderBar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="1450000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${pal.headerHex}"/></a:solidFill></p:spPr>
<p:txBody><a:bodyPr anchor="ctr" lIns="540000"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-IN" sz="3200" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>${escapeXml(
        slide.title || `Slide ${idx + 1}`
      )}</a:t></a:r></a:p></p:txBody>
</p:sp>
<p:sp>
<p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
<p:spPr><a:xfrm><a:off x="685800" y="1850000"/><a:ext cx="10820400" cy="4400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${bodyParagraphs}</p:txBody>
</p:sp>
</p:spTree>
</p:cSld>
</p:sld>`
    );
  });

  return await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
}

export async function renderSlidesToPdfOutput(
  slides: EditablePptSlide[]
): Promise<GeneratedDocOutput> {
  const w = 1600;
  const h = 900; // 16:9 slide ratio
  const pdfDoc = await PDFDocument.create();
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const previewDataUrls: string[] = [];
  let firstJpgBlob: Blob | null = null;

  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    const pal = SLIDE_THEME_COLORS[s.theme] || SLIDE_THEME_COLORS.royal;
    const { canvas, ctx } = createCanvas(w, h, `#${pal.bgHex}`);

    ctx.fillStyle = `#${pal.headerHex}`;
    ctx.fillRect(0, 0, w, 190);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 46px ${UI_FONT_STACK}`;
    ctx.fillText(s.title || `Slide ${i + 1}`, 76, 114, w - 152);

    const bullets = s.bullets
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((b) => b.trim())
      .filter(Boolean);

    let y = 275;
    ctx.fillStyle = `#${pal.textHex}`;
    ctx.font = `600 30px ${UI_FONT_STACK}`;
    for (const line of bullets) {
      if (y > h - 90) break;
      const formatted = line.startsWith('•') ? line : `•   ${line}`;
      y = drawWrappedText(ctx, formatted, 84, y, w - 168, 46) + 18;
    }

    ctx.fillStyle = '#64748B';
    ctx.font = `700 20px ${UI_FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(`Slide ${i + 1} / ${slides.length}  •  Gear95 Slides`, w - 60, h - 36);

    const previewUrl = canvas.toDataURL('image/jpeg', 0.94);
    previewDataUrls.push(previewUrl);
    if (i === 0) {
      firstJpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.95);
    }

    const slideText = `${s.title}\n${bullets.join('\n')}`;
    const pg = pdfDoc.addPage([PageSizes.A4[1], PageSizes.A4[0]]);
    const pw = pg.getWidth();
    const ph = pg.getHeight();
    const drawH = (pw * h) / w;
    const baseY = (ph - drawH) / 2;

    if (isWinAnsiSafe(slideText)) {
      const scalePt = pw / w;
      pg.drawRectangle({
        x: 0,
        y: baseY,
        width: pw,
        height: drawH,
        color: hexToRgb01(pal.bgHex),
      });
      const hdrH = 190 * scalePt;
      pg.drawRectangle({
        x: 0,
        y: baseY + drawH - hdrH,
        width: pw,
        height: hdrH,
        color: hexToRgb01(pal.headerHex),
      });
      pg.drawText(s.title || `Slide ${i + 1}`, {
        x: 76 * scalePt,
        y: baseY + drawH - 114 * scalePt,
        size: 24,
        font: fontBold,
        color: rgb(1, 1, 1),
        maxWidth: pw - 152 * scalePt,
      });

      let ptY = baseY + drawH - 275 * scalePt;
      for (const line of bullets) {
        const clean = line.replace(/^•\s*/, '- ');
        const wrapped = wrapVectorParagraphs(`-  ${clean}`, fontReg, 15.5, pw - 168 * scalePt);
        for (const wl of wrapped) {
          if (ptY < baseY + 50 * scalePt) break;
          pg.drawText(wl, {
            x: 84 * scalePt,
            y: ptY,
            size: 15.5,
            font: fontBold,
            color: hexToRgb01(pal.textHex),
          });
          ptY -= 24;
        }
        ptY -= 8;
      }
      pg.drawText(`Slide ${i + 1} / ${slides.length} - Gear95 Slides`, {
        x: pw - 210,
        y: baseY + 22 * scalePt,
        size: 10,
        font: fontBold,
        color: rgb(0.39, 0.45, 0.55),
      });
    } else {
      const pngBlobPage = await canvasToBlob(canvas, 'image/png', 1);
      const emb = await pdfDoc.embedPng(await pngBlobPage.arrayBuffer());
      pg.drawImage(emb, { x: 0, y: baseY, width: pw, height: drawH });
    }
    releaseCanvasMemory(canvas);
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  const copy = new Uint8Array(pdfBytes.length);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  return { pdfBytes, blob, previewDataUrls, jpgBlob: firstJpgBlob || blob };
}
