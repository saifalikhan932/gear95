import { PDFDocument, StandardFonts, rgb, degrees, PageSizes } from 'pdf-lib';
import { PDFDocument as CantooPDFDocument } from '@cantoo/pdf-lib';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, PageBreak } from 'docx';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { loadPdfJsDocument, renderPdfPageToCanvas } from './pdfWorker';
import { releaseCanvasMemory } from './pdfCanvasCore';
import { MAX_SAFE_IMAGE_DIM, yieldToUiThread } from './safeImageRuntime';

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

export function parsePageRange(input: string, maxPages: number): number[] {
  const result = new Set<number>();
  const parts = input
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-').map((s) => s.trim());
      const start = Math.max(1, parseInt(aStr, 10));
      const end = Math.min(maxPages, parseInt(bStr, 10));
      if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end) {
        for (let i = start; i <= end; i++) result.add(i - 1);
      }
    } else {
      const num = parseInt(part, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= maxPages) {
        result.add(num - 1);
      }
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

/* -------------------------------------------------------------------------- */
/*  1. PDF TO TEXT                                                            */
/* -------------------------------------------------------------------------- */
export async function pdfToPlainText(bytes: Uint8Array): Promise<string> {
  const pdf = await loadPdfJsDocument(bytes);
  const pagesText: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    await yieldToUiThread();
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items = content.items.filter((it): it is typeof it & { str: string; transform: number[] } => 'str' in it);

    // Group by Y baseline
    const lines: Array<{ y: number; parts: Array<{ x: number; str: string }> }> = [];
    for (const item of items) {
      if (!item.str) continue;
      const x = item.transform[4];
      const y = item.transform[5];
      let line = lines.find((l) => Math.abs(l.y - y) < 4);
      if (!line) {
        line = { y, parts: [] };
        lines.push(line);
      }
      line.parts.push({ x, str: item.str });
    }

    lines.sort((a, b) => b.y - a.y);
    const pageLines = lines.map((l) => {
      l.parts.sort((a, b) => a.x - b.x);
      return l.parts.map((part) => part.str).join(' ').replace(/\s{2,}/g, ' ').trim();
    });

    pagesText.push(`--- Page ${p} ---\n${pageLines.filter(Boolean).join('\n')}`);
  }

  return pagesText.join('\n\n');
}

/* -------------------------------------------------------------------------- */
/*  2. PDF TO WORD (DOCX)                                                     */
/* -------------------------------------------------------------------------- */
export async function pdfToWordDocx(bytes: Uint8Array): Promise<Blob> {
  const pdf = await loadPdfJsDocument(bytes);
  const children: Paragraph[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    await yieldToUiThread();
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    interface Item {
      str: string;
      x: number;
      y: number;
      height: number;
      isBold: boolean;
      isItalic: boolean;
    }

    const items: Item[] = [];
    const sizes: number[] = [];

    for (const raw of content.items) {
      if (!('str' in raw) || !raw.str.trim()) continue;
      const height = Math.hypot(raw.transform[2], raw.transform[3]) || Math.hypot(raw.transform[0], raw.transform[1]) || 11;
      sizes.push(height);
      const fontName = (raw.fontName || '').toLowerCase();
      const styleFamily = (content.styles?.[raw.fontName]?.fontFamily || '').toLowerCase();
      const combined = `${fontName} ${styleFamily}`;
      items.push({
        str: raw.str,
        x: raw.transform[4],
        y: raw.transform[5],
        height,
        isBold: /bold|black|heavy|700|800/.test(combined),
        isItalic: /italic|oblique/.test(combined),
      });
    }

    sizes.sort((a, b) => a - b);
    const medianSize = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 11;

    // Group into lines
    const lines: Array<{ y: number; maxH: number; items: Item[] }> = [];
    for (const item of items) {
      let line = lines.find((l) => Math.abs(l.y - item.y) <= Math.max(4, item.height * 0.4));
      if (!line) {
        line = { y: item.y, maxH: item.height, items: [] };
        lines.push(line);
      }
      line.items.push(item);
      line.maxH = Math.max(line.maxH, item.height);
    }

    lines.sort((a, b) => b.y - a.y);

    for (const line of lines) {
      line.items.sort((a, b) => a.x - b.x);
      const isHeading1 = line.maxH >= medianSize * 1.45;
      const isHeading2 = !isHeading1 && line.maxH >= medianSize * 1.2;

      const runs: TextRun[] = [];
      line.items.forEach((it, idx) => {
        const prev = idx > 0 ? line.items[idx - 1] : null;
        const needsSpace = prev && it.x - prev.x > 4 && !it.str.startsWith(' ');
        runs.push(
          new TextRun({
            text: (needsSpace ? ' ' : '') + it.str,
            bold: it.isBold || isHeading1 || isHeading2,
            italics: it.isItalic,
            size: Math.round(Math.max(16, Math.min(56, it.height * 2))),
          })
        );
      });

      children.push(
        new Paragraph({
          heading: isHeading1
            ? HeadingLevel.HEADING_1
            : isHeading2
              ? HeadingLevel.HEADING_2
              : undefined,
          spacing: { after: 120 },
          children: runs,
        })
      );
    }

    if (p < pdf.numPages) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  if (children.length === 0) {
    children.push(new Paragraph({ text: 'No selectable text detected in this PDF.' }));
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  return await Packer.toBlob(doc);
}

/* -------------------------------------------------------------------------- */
/*  3. PDF TO EXCEL (CSV TABLE EXTRACTION)                                    */
/* -------------------------------------------------------------------------- */
export async function pdfToCsvTables(bytes: Uint8Array): Promise<{
  csv: string;
  previewRows: string[][];
  totalRows: number;
}> {
  const pdf = await loadPdfJsDocument(bytes);
  const allRows: string[][] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    await yieldToUiThread();
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const rawItems: Array<{ x: number; y: number; w: number; h: number; str: string }> = [];

    for (const raw of content.items) {
      if (!('str' in raw) || !raw.str.trim()) continue;
      const h = Math.max(6, Math.abs(raw.transform[3] || raw.height || 10));
      const w = Math.max(2, raw.width || raw.str.length * h * 0.45);
      rawItems.push({
        x: raw.transform[4],
        y: raw.transform[5],
        w,
        h,
        str: raw.str.replace(/\s+/g, ' ').trim(),
      });
    }

    if (rawItems.length === 0) continue;

    // 1. Cluster raw text spans into visual rows by Y coordinate
    const rowBuckets: Array<{ y: number; items: typeof rawItems }> = [];
    for (const item of rawItems) {
      const tol = Math.max(3.5, item.h * 0.42);
      const bucket = rowBuckets.find((b) => Math.abs(b.y - item.y) <= tol);
      if (bucket) {
        bucket.items.push(item);
      } else {
        rowBuckets.push({ y: item.y, items: [item] });
      }
    }
    rowBuckets.sort((a, b) => b.y - a.y);

    // 2. Merge tightly spaced adjacent tokens on each row into cohesive cells
    const mergedRows: Array<Array<{ x: number; rightX: number; centerX: number; str: string }>> = [];
    for (const row of rowBuckets) {
      row.items.sort((a, b) => a.x - b.x);
      const rowCells: Array<{ x: number; rightX: number; centerX: number; str: string; h: number }> = [];
      for (const item of row.items) {
        const prev = rowCells[rowCells.length - 1];
        const gap = prev ? item.x - prev.rightX : Infinity;
        if (prev && gap <= Math.max(5, prev.h * 0.55)) {
          prev.str = `${prev.str} ${item.str}`;
          prev.rightX = Math.max(prev.rightX, item.x + item.w);
          prev.centerX = (prev.x + prev.rightX) / 2;
        } else {
          rowCells.push({
            x: item.x,
            rightX: item.x + item.w,
            centerX: item.x + item.w / 2,
            str: item.str,
            h: item.h,
          });
        }
      }
      if (rowCells.length > 0) {
        mergedRows.push(rowCells);
      }
    }

    if (mergedRows.length === 0) continue;

    // 3. Build page-wide column anchors by clustering X starts & midpoints cleanly
    const allCells = mergedRows.flat();
    const candidateCols = allCells
      .map((c) => ({ x: c.x, rightX: c.rightX }))
      .sort((a, b) => a.x - b.x);

    const colAnchors: number[] = [];
    for (const c of candidateCols) {
      const existing = colAnchors.find((ax) => Math.abs(ax - c.x) <= 22);
      if (existing === undefined) {
        colAnchors.push(c.x);
      }
    }
    colAnchors.sort((a, b) => a - b);

    if (pdf.numPages > 1) {
      allRows.push([`--- Page ${p} ---`]);
    }

    for (const rowCells of mergedRows) {
      const cols = new Array(Math.max(1, colAnchors.length)).fill('');
      for (const cell of rowCells) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < colAnchors.length; i++) {
          const d = Math.abs(cell.x - colAnchors[i]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        cols[bestIdx] = cols[bestIdx] ? `${cols[bestIdx]} ${cell.str}` : cell.str;
      }
      while (cols.length > 1 && cols[cols.length - 1] === '') {
        cols.pop();
      }
      allRows.push(cols);
    }
  }

  const escapeCsv = (val: string) => {
    if (/[",\n\r]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const csv = '\uFEFF' + allRows.map((r) => r.map(escapeCsv).join(',')).join('\r\n');
  return { csv, previewRows: allRows.slice(0, 120), totalRows: allRows.length };
}

/* -------------------------------------------------------------------------- */
/*  4. PDF TO JPG / PNG                                                       */
/* -------------------------------------------------------------------------- */
export interface RenderedPageImage {
  pageNumber: number;
  dataUrl: string;
  blob: Blob;
  filename: string;
}

export async function pdfToImages(
  bytes: Uint8Array,
  format: 'jpeg' | 'png',
  scale = 2,
  quality = 0.92,
  baseName = 'gear95-page'
): Promise<{ images: RenderedPageImage[]; zipBlob: Blob }> {
  const pdf = await loadPdfJsDocument(bytes);
  const images: RenderedPageImage[] = [];
  const zip = new JSZip();
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';

  for (let p = 1; p <= pdf.numPages; p++) {
    await yieldToUiThread();
    const page = await pdf.getPage(p);
    const canvas = document.createElement('canvas');
    await renderPdfPageToCanvas(page, canvas, scale);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))),
        mime,
        quality
      );
    });
    const dataUrl = canvas.toDataURL(mime, quality);
    releaseCanvasMemory(canvas);
    const filename = `${baseName}-page-${p}.${ext}`;
    images.push({ pageNumber: p, dataUrl, blob, filename });
    zip.file(filename, blob);
  }
  await pdf.cleanup?.();

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return { images, zipBlob };
}

/* -------------------------------------------------------------------------- */
/*  5. IMAGES (JPG/PNG) TO PDF                                                */
/* -------------------------------------------------------------------------- */
export async function imagesToPdf(
  files: File[],
  pageMode: 'fit' | 'a4' | 'letter' = 'a4',
  marginPts = 24
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();

  for (const file of files) {
    await yieldToUiThread();
    const buffer = await file.arrayBuffer();
    let img;
    const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
    const isJpg =
      file.type === 'image/jpeg' ||
      file.name.toLowerCase().endsWith('.jpg') ||
      file.name.toLowerCase().endsWith('.jpeg');

    try {
      if (isPng) img = await doc.embedPng(buffer);
      else if (isJpg) img = await doc.embedJpg(buffer);
      else throw new Error('fallback');
    } catch {
      // Fallback: normalize via HTML5 canvas to PNG
      const url = URL.createObjectURL(file);
      const canvas = document.createElement('canvas');
      try {
        const htmlImg = new Image();
        htmlImg.src = url;
        await new Promise<void>((res, rej) => {
          htmlImg.onload = () => res();
          htmlImg.onerror = () => rej(new Error(`Could not decode image ${file.name}`));
        });
        const downScale = Math.min(
          1,
          MAX_SAFE_IMAGE_DIM / Math.max(1, htmlImg.naturalWidth, htmlImg.naturalHeight)
        );
        canvas.width = Math.max(1, Math.round(htmlImg.naturalWidth * downScale));
        canvas.height = Math.max(1, Math.round(htmlImg.naturalHeight * downScale));
        canvas.getContext('2d')?.drawImage(htmlImg, 0, 0, canvas.width, canvas.height);
        const pngBytes = await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
        img = await doc.embedPng(pngBytes);
      } finally {
        URL.revokeObjectURL(url);
        releaseCanvasMemory(canvas);
      }
    }

    if (pageMode === 'fit') {
      const page = doc.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    } else {
      const [pw, ph] = pageMode === 'letter' ? PageSizes.Letter : PageSizes.A4;
      const page = doc.addPage([pw, ph]);
      const availW = pw - marginPts * 2;
      const availH = ph - marginPts * 2;
      const ratio = Math.min(availW / img.width, availH / img.height);
      const drawW = img.width * ratio;
      const drawH = img.height * ratio;
      page.drawImage(img, {
        x: (pw - drawW) / 2,
        y: (ph - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return await doc.save();
}

/* -------------------------------------------------------------------------- */
/*  6. WORD (DOCX) & HTML/TEXT TO PDF                                         */
/* -------------------------------------------------------------------------- */
interface TextBlock {
  text: string;
  fontSize: number;
  bold?: boolean;
  italic?: boolean;
  spaceAfter: number;
  indent?: number;
  color?: [number, number, number];
}

function htmlToStructuredBlocks(html: string): TextBlock[] {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, 'text/html');
  const blocks: TextBlock[] = [];

  const walk = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'h1') {
      const txt = el.textContent?.trim();
      if (txt) blocks.push({ text: txt, fontSize: 20, bold: true, spaceAfter: 12, color: [0.1, 0.25, 0.65] });
      return;
    }
    if (tag === 'h2') {
      const txt = el.textContent?.trim();
      if (txt) blocks.push({ text: txt, fontSize: 16, bold: true, spaceAfter: 10, color: [0.12, 0.16, 0.25] });
      return;
    }
    if (tag === 'h3' || tag === 'h4') {
      const txt = el.textContent?.trim();
      if (txt) blocks.push({ text: txt, fontSize: 13.5, bold: true, spaceAfter: 8 });
      return;
    }
    if (tag === 'li') {
      const txt = el.textContent?.trim();
      if (txt) blocks.push({ text: `* ${txt}`, fontSize: 11, spaceAfter: 6, indent: 14 });
      return;
    }
    if (tag === 'p' || tag === 'blockquote' || tag === 'pre') {
      const txt = el.textContent?.trim();
      if (txt) {
        blocks.push({
          text: txt,
          fontSize: 11,
          italic: tag === 'blockquote',
          spaceAfter: 8,
          indent: tag === 'blockquote' ? 16 : 0,
        });
      }
      return;
    }
    if (tag === 'tr') {
      const cells = Array.from(el.querySelectorAll('th,td'))
        .map((c) => c.textContent?.trim() || '')
        .filter(Boolean);
      if (cells.length) {
        blocks.push({ text: cells.join('   |   '), fontSize: 10.5, spaceAfter: 6 });
      }
      return;
    }
    Array.from(el.children).forEach(walk);
  };

  Array.from(parsed.body.children).forEach(walk);

  if (blocks.length === 0) {
    const plain = parsed.body.textContent?.trim() || '';
    plain.split(/\r?\n/).forEach((line) => {
      blocks.push({ text: line, fontSize: 11, spaceAfter: 6 });
    });
  }

  return blocks;
}

async function renderBlocksToPdf(blocks: TextBlock[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique);

  const [pageW, pageH] = PageSizes.A4;
  const margin = 52;
  const maxWidth = pageW - margin * 2;

  let page = doc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;

  for (const block of blocks) {
    const font = block.bold ? bold : block.italic ? italic : regular;
    const indent = block.indent || 0;
    const availW = maxWidth - indent;
    const lineHeight = block.fontSize * 1.38;
    const cleanText = sanitizeWinAnsi(block.text);

    // Word wrap
    const words = cleanText.split(/\s+/).filter(Boolean);
    const wrappedLines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, block.fontSize) <= availW) {
        currentLine = candidate;
      } else {
        if (currentLine) wrappedLines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) wrappedLines.push(currentLine);
    if (wrappedLines.length === 0) wrappedLines.push('');

    for (const line of wrappedLines) {
      if (cursorY - lineHeight < margin) {
        page = doc.addPage([pageW, pageH]);
        cursorY = pageH - margin;
      }
      if (line) {
        const [r, g, b] = block.color || [0.1, 0.14, 0.22];
        page.drawText(line, {
          x: margin + indent,
          y: cursorY - block.fontSize,
          size: block.fontSize,
          font,
          color: rgb(r, g, b),
        });
      }
      cursorY -= lineHeight;
    }

    cursorY -= block.spaceAfter;
  }

  return await doc.save();
}

export async function docxToPdf(file: File): Promise<{ pdfBytes: Uint8Array; previewHtml: string }> {
  const buffer = await file.arrayBuffer();
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const blocks = htmlToStructuredBlocks(html);
  const pdfBytes = await renderBlocksToPdf(blocks);
  return { pdfBytes, previewHtml: html };
}

export async function htmlOrTextToPdf(content: string, isHtml: boolean): Promise<Uint8Array> {
  const blocks: TextBlock[] = isHtml
    ? htmlToStructuredBlocks(content)
    : content.split(/\r?\n/).map((line) => ({
        text: line,
        fontSize: 11,
        spaceAfter: line.trim() ? 6 : 8,
      }));
  return await renderBlocksToPdf(blocks);
}

/* -------------------------------------------------------------------------- */
/*  7. MERGE / SPLIT / ORGANIZE / COMPRESS                                    */
/* -------------------------------------------------------------------------- */
export async function mergePdfs(fileBuffers: Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const buf of fileBuffers) {
    await yieldToUiThread();
    const src = await PDFDocument.load(buf, { ignoreEncryption: true });
    const copied = await merged.copyPages(src, src.getPageIndices());
    copied.forEach((p) => merged.addPage(p));
  }
  return await merged.save();
}

export async function splitPdf(
  bytes: Uint8Array,
  mode: 'all' | 'ranges',
  rangesText = ''
): Promise<{ files: Array<{ name: string; bytes: Uint8Array }>; zipBlob: Blob }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const zip = new JSZip();
  const files: Array<{ name: string; bytes: Uint8Array }> = [];

  if (mode === 'all') {
    for (let i = 0; i < total; i++) {
      await yieldToUiThread();
      const out = await PDFDocument.create();
      const [page] = await out.copyPages(src, [i]);
      out.addPage(page);
      const outBytes = await out.save();
      const name = `page-${i + 1}.pdf`;
      files.push({ name, bytes: outBytes });
      zip.file(name, outBytes);
    }
  } else {
    const groups = rangesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let idx = 1;
    for (const grp of groups) {
      await yieldToUiThread();
      const indices = parsePageRange(grp, total);
      if (indices.length === 0) continue;
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, indices);
      copied.forEach((p) => out.addPage(p));
      const outBytes = await out.save();
      const name = `split-${idx++}-pages-${grp.replace(/\s+/g, '')}.pdf`;
      files.push({ name, bytes: outBytes });
      zip.file(name, outBytes);
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return { files, zipBlob };
}

export async function transformPdfPages(
  bytes: Uint8Array,
  orderedPages: Array<{ originalIndex: number; rotationDelta: number }>
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(
    src,
    orderedPages.map((p) => p.originalIndex)
  );
  copied.forEach((page, i) => {
    const rot = orderedPages[i].rotationDelta;
    if (rot !== 0) {
      page.setRotation(degrees((page.getRotation().angle + rot) % 360));
    }
    out.addPage(page);
  });
  return await out.save();
}

export type CompressLevel =
  | 'lossless'
  | 'balanced'
  | 'maximum'
  | 'under-50kb'
  | 'under-100kb'
  | 'under-200kb'
  | 'under-250kb'
  | 'under-500kb'
  | 'custom-kb';

async function encodePdfFromRenderedPages(
  renderedPages: Array<{ canvas: HTMLCanvasElement; widthPts: number; heightPts: number }>,
  quality: number
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const item of renderedPages) {
    const jpgDataUrl = item.canvas.toDataURL('image/jpeg', quality);
    const bin = atob(jpgDataUrl.slice(jpgDataUrl.indexOf(',') + 1));
    const jpgBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      jpgBytes[i] = bin.charCodeAt(i);
    }
    const img = await out.embedJpg(jpgBytes);
    const outPage = out.addPage([item.widthPts, item.heightPts]);
    outPage.drawImage(img, {
      x: 0,
      y: 0,
      width: item.widthPts,
      height: item.heightPts,
    });
  }
  return await out.save({ useObjectStreams: true });
}

export async function compressPdf(
  bytes: Uint8Array,
  level: CompressLevel,
  customTargetKb = 150
): Promise<Uint8Array> {
  if (level === 'lossless') {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return await doc.save({ useObjectStreams: true, addDefaultPage: false });
  }

  const targetKbMap: Partial<Record<CompressLevel, number>> = {
    'under-50kb': 47,
    'under-100kb': 96,
    'under-200kb': 194,
    'under-250kb': 244,
    'under-500kb': 490,
    'custom-kb': Math.max(10, Math.round(customTargetKb)),
  };

  const targetKb = targetKbMap[level];
  const pdf = await loadPdfJsDocument(bytes);

  if (!targetKb) {
    const scale = level === 'balanced' ? 1.35 : 0.95;
    const quality = level === 'balanced' ? 0.72 : 0.48;
    const rendered: Array<{ canvas: HTMLCanvasElement; widthPts: number; heightPts: number }> = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      await yieldToUiThread();
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      await renderPdfPageToCanvas(page, canvas, scale, 0, 1);
      rendered.push({ canvas, widthPts: vp.width, heightPts: vp.height });
    }
    try {
      return await encodePdfFromRenderedPages(rendered, quality);
    } finally {
      rendered.forEach((item) => releaseCanvasMemory(item.canvas));
      await pdf.cleanup?.();
    }
  }

  // Leave a tiny metadata safety headroom so compressed PDF stays cleanly <= user's selected KB
  const targetBytes = Math.max(8 * 1024, Math.floor((targetKb - Math.min(3, targetKb * 0.02)) * 1024));
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const lossless = await doc.save({ useObjectStreams: true, addDefaultPage: false });
    if (lossless.length <= targetBytes) {
      return lossless;
    }
  } catch {
    // continue with raster re-compression
  }

  // Iterative adaptive compression: step down DPI scale tiers & binary search JPEG quality cleanly
  const scaleTiers =
    targetKb <= 65
      ? [0.85, 0.62, 0.44, 0.31, 0.22, 0.16]
      : targetKb <= 120
        ? [1.15, 0.82, 0.56, 0.38, 0.28]
        : targetKb <= 260
          ? [1.45, 1.05, 0.74, 0.5, 0.34]
          : [1.75, 1.25, 0.88, 0.58];

  let smallestOverall: Uint8Array | null = null;

  for (const scale of scaleTiers) {
    const rendered: Array<{ canvas: HTMLCanvasElement; widthPts: number; heightPts: number }> = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      await yieldToUiThread();
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      await renderPdfPageToCanvas(page, canvas, scale, 0, 1);
      rendered.push({ canvas, widthPts: vp.width, heightPts: vp.height });
    }

    let low = 0.08;
    let high = 0.9;
    let bestFittingAtScale: Uint8Array | null = null;

    try {
      for (let iter = 0; iter < 6; iter++) {
        const mid = (low + high) / 2;
        const candidate = await encodePdfFromRenderedPages(rendered, mid);
        if (!smallestOverall || candidate.length < smallestOverall.length) {
          smallestOverall = candidate;
        }
        if (candidate.length <= targetBytes) {
          bestFittingAtScale = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }

      if (bestFittingAtScale) {
        await pdf.cleanup?.();
        return bestFittingAtScale;
      }
    } finally {
      rendered.forEach((item) => releaseCanvasMemory(item.canvas));
    }
  }

  await pdf.cleanup?.();
  return smallestOverall ?? bytes;
}

export async function applyTargetKbToPdf(
  pdfBytes: Uint8Array,
  targetKb: number | null
): Promise<Uint8Array> {
  if (!targetKb || !Number.isFinite(targetKb) || targetKb <= 0) {
    return pdfBytes;
  }
  if (pdfBytes.length <= targetKb * 1024) {
    return pdfBytes;
  }
  return await compressPdf(pdfBytes, 'custom-kb', targetKb);
}

/* -------------------------------------------------------------------------- */
/*  8. SECURITY (PROTECT / UNLOCK)                                            */
/* -------------------------------------------------------------------------- */
export async function protectPdfWithPassword(
  bytes: Uint8Array,
  userPassword: string,
  ownerPassword?: string,
  permissions?: { printing?: boolean; copying?: boolean; modifying?: boolean }
): Promise<Uint8Array> {
  const doc = await CantooPDFDocument.load(bytes, { ignoreEncryption: true });
  doc.encrypt({
    userPassword,
    ownerPassword: ownerPassword || userPassword,
    algorithm: 'AES-256',
    permissions: {
      printing: permissions?.printing === false ? false : 'highResolution',
      copying: permissions?.copying !== false,
      modifying: permissions?.modifying !== false,
      annotating: permissions?.modifying !== false,
      fillingForms: true,
      contentAccessibility: true,
      documentAssembly: permissions?.modifying !== false,
    },
  });
  return await doc.save();
}

export async function unlockPdfWithPassword(
  bytes: Uint8Array,
  password: string
): Promise<Uint8Array> {
  try {
    const doc = await CantooPDFDocument.load(bytes, { password });
    // Copy into fresh unencrypted document
    const clean = await CantooPDFDocument.create();
    const copied = await clean.copyPages(doc, doc.getPageIndices());
    copied.forEach((p) => clean.addPage(p));
    return await clean.save();
  } catch {
    // Fallback via pdfjs-dist at full 300-DPI quality if cipher variant isn't directly supported
    const pdf = await loadPdfJsDocument(bytes, password);
    const out = await PDFDocument.create();
    try {
      for (let p = 1; p <= pdf.numPages; p++) {
        await yieldToUiThread();
        const page = await pdf.getPage(p);
        const vp1 = page.getViewport({ scale: 1 });
        // True 300 DPI (300/72 = 4.1667x), safely bounded <= 3400px max edge for mobile stability
        const dpiScale = Math.max(2, Math.min(300 / 72, 3400 / Math.max(1, vp1.width, vp1.height)));
        const canvas = document.createElement('canvas');
        try {
          await renderPdfPageToCanvas(page, canvas, dpiScale, 0, 1);
          const pngBlob = await new Promise<Blob>((res, rej) =>
            canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png', 1)
          );
          const img = await out.embedPng(await pngBlob.arrayBuffer());
          const outPage = out.addPage([vp1.width, vp1.height]);
          outPage.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
        } finally {
          releaseCanvasMemory(canvas);
        }
      }
    } finally {
      await pdf.cleanup?.();
      await pdf.destroy?.();
    }
    return await out.save();
  }
}
