import { PDFDocument, PageSizes, StandardFonts, rgb } from 'pdf-lib';
import { cleanScanCanvas, resizeImageToExactKb } from './indianPdfTools';
import {
  A4_CANVAS_300DPI,
  A4_CANVAS_LANDSCAPE,
  A4_CANVAS_PORTRAIT,
  CARD_4X6_300DPI,
  UI_FONT_STACK,
  SERIF_FONT_STACK,
  canvasToBlob,
  canvasesToPdfOutput,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  loadImageElement,
  type GeneratedDocOutput,
} from './pdfCanvasCore';
import { loadPdfJsDocument, renderPdfPageToCanvas } from './pdfWorker';

/* -------------------------------------------------------------------------- */
/*  1. EXAM PHOTO NAME & DATE (DOP) MAKER                                     */
/* -------------------------------------------------------------------------- */
export interface DopPhotoOptions {
  imageDataUrl: string;
  candidateName: string;
  dateOfPhoto: string;
  widthPx: number;
  heightPx: number;
  minKb: number;
  maxKb: number;
  whitenBg: boolean;
  fitMode: 'cover' | 'contain';
}

export async function generateDopPhoto(opts: DopPhotoOptions): Promise<{
  dataUrl: string;
  blob: Blob;
  kb: number;
  width: number;
  height: number;
  pdfBytes: Uint8Array;
}> {
  const img = await loadImageElement(opts.imageDataUrl);
  // Compose on hi-res master canvas first so text on bottom white strip stays tack-sharp
  const masterW = Math.max(400, opts.widthPx * 3);
  const masterH = Math.max(460, opts.heightPx * 3);
  const stripH = Math.round(masterH * 0.22);
  const photoH = masterH - stripH;

  const { canvas, ctx } = createCanvas(masterW, masterH, '#FFFFFF');
  const scale =
    opts.fitMode === 'cover'
      ? Math.max(masterW / img.naturalWidth, photoH / img.naturalHeight)
      : Math.min(masterW / img.naturalWidth, photoH / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = (masterW - dw) / 2;
  const dy = (photoH - dh) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, masterW, photoH);
  ctx.clip();
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  if (opts.whitenBg) {
    replacePhotoEdgeBackground(canvas, photoH, '#FFFFFF');
  }

  // Crisp white bottom strip with hairline separator
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, photoH, masterW, stripH);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(2, Math.round(masterW * 0.004));
  ctx.beginPath();
  ctx.moveTo(0, photoH);
  ctx.lineTo(masterW, photoH);
  ctx.stroke();

  const cleanName = (opts.candidateName.trim() || 'CANDIDATE NAME').toUpperCase();
  const cleanDop = opts.dateOfPhoto.trim() || new Date().toLocaleDateString('en-GB').replace(/\//g, '-');

  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const nameFontPx = Math.round(stripH * 0.34);
  ctx.font = `800 ${nameFontPx}px ${UI_FONT_STACK}`;
  ctx.fillText(cleanName, masterW / 2, photoH + stripH * 0.34, masterW - 20);

  const dopFontPx = Math.round(stripH * 0.31);
  ctx.font = `800 ${dopFontPx}px ${UI_FONT_STACK}`;
  ctx.fillText(`DOP: ${cleanDop}`, masterW / 2, photoH + stripH * 0.72, masterW - 20);

  const composedUrl = canvas.toDataURL('image/png');
  const resized = await resizeImageToExactKb(
    composedUrl,
    opts.widthPx,
    opts.heightPx,
    opts.minKb,
    opts.maxKb,
    { fitMode: 'cover', sharpen: true }
  );

  // Also package a centered 1-photo PDF for quick print
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([288, 360]);
  const jpgEmbedded = await pdfDoc.embedJpg(await resized.blob.arrayBuffer());
  page.drawImage(jpgEmbedded, {
    x: 44,
    y: 65,
    width: 200,
    height: Math.round((200 * resized.height) / Math.max(1, resized.width)),
  });
  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });

  return {
    dataUrl: resized.dataUrl,
    blob: resized.blob,
    kb: resized.kb,
    width: resized.width,
    height: resized.height,
    pdfBytes,
  };
}

/* -------------------------------------------------------------------------- */
/*  2. PHOTO TO PASSPORT SIZE SHEET (8 / 12 / 24 + WHITE OR BLUE BG)          */
/* -------------------------------------------------------------------------- */
export function replacePhotoEdgeBackground(
  canvas: HTMLCanvasElement,
  regionHeight: number,
  bgHex: string
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const w = canvas.width;
  const h = Math.min(canvas.height, Math.max(1, Math.round(regionHeight)));
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Target fill RGB
  const cleanHex = bgHex.replace('#', '');
  const tr = parseInt(cleanHex.slice(0, 2), 16) || 255;
  const tg = parseInt(cleanHex.slice(2, 4), 16) || 255;
  const tb = parseInt(cleanHex.slice(4, 6), 16) || 255;

  // Sample average edge seed colors from top/left/right border pixels
  const seeds: Array<[number, number, number]> = [];
  const samplePts = [
    [2, 2],
    [w - 3, 2],
    [Math.floor(w * 0.25), 2],
    [Math.floor(w * 0.75), 2],
    [2, Math.floor(h * 0.25)],
    [w - 3, Math.floor(h * 0.25)],
  ];
  for (const [sx, sy] of samplePts) {
    const idx = (Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))) * 4;
    seeds.push([d[idx], d[idx + 1], d[idx + 2]]);
  }

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushSeed = (x: number, y: number) => {
    const pos = y * w + x;
    if (!visited[pos]) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < w; x += 2) pushSeed(x, 0);
  for (let y = 0; y < Math.floor(h * 0.65); y += 2) {
    pushSeed(0, y);
    pushSeed(w - 1, y);
  }

  const colorDist = (idx: number, r: number, g: number, b: number) => {
    const dr = d[idx] - r;
    const dg = d[idx + 1] - g;
    const db = d[idx + 2] - b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  while (head < tail) {
    const pos = queue[head++];
    const px = pos % w;
    const py = (pos - px) / w;
    const idx = pos * 4;

    const r = d[idx];
    const g = d[idx + 1];
    const b = d[idx + 2];

    let minDist = 999;
    for (const [sr, sg, sb] of seeds) {
      const dist = colorDist(idx, sr, sg, sb);
      if (dist < minDist) minDist = dist;
    }

    // Flood across uniform studio/wall background while stopping cleanly at hair/face/shoulder contours
    if (minDist <= 46) {
      const blend = minDist <= 30 ? 1 : 1 - (minDist - 30) / 16;
      d[idx] = Math.round(r * (1 - blend) + tr * blend);
      d[idx + 1] = Math.round(g * (1 - blend) + tg * blend);
      d[idx + 2] = Math.round(b * (1 - blend) + tb * blend);

      if (px > 0 && !visited[pos - 1]) {
        visited[pos - 1] = 1;
        queue[tail++] = pos - 1;
      }
      if (px < w - 1 && !visited[pos + 1]) {
        visited[pos + 1] = 1;
        queue[tail++] = pos + 1;
      }
      if (py > 0 && !visited[pos - w]) {
        visited[pos - w] = 1;
        queue[tail++] = pos - w;
      }
      if (py < h - 1 && !visited[pos + w]) {
        visited[pos + w] = 1;
        queue[tail++] = pos + w;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export type PassportBgMode = 'original' | 'white' | 'blue' | 'sky-blue';
export type PassportPaperSize = 'a4' | '4x6';

export async function generatePassportPhotoSheet(opts: {
  imageDataUrl: string;
  count: 8 | 12 | 24;
  paper: PassportPaperSize;
  bgMode: PassportBgMode;
  showCutBorders: boolean;
  captionText?: string;
}): Promise<GeneratedDocOutput> {
  const img = await loadImageElement(opts.imageDataUrl);
  // 35mm x 45mm at 300 DPI = 413 x 531 px
  const photoW = 413;
  const photoH = 531;
  const { canvas: singlePhoto, ctx: pCtx } = createCanvas(photoW, photoH, '#FFFFFF');
  const scale = Math.max(photoW / img.naturalWidth, photoH / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  pCtx.drawImage(img, (photoW - dw) / 2, (photoH - dh) / 2, dw, dh);

  if (opts.bgMode !== 'original') {
    const bgHex =
      opts.bgMode === 'blue'
        ? '#1D4ED8'
        : opts.bgMode === 'sky-blue'
          ? '#60A5FA'
          : '#FFFFFF';
    replacePhotoEdgeBackground(singlePhoto, photoH, bgHex);
  }

  const sheetDim =
    opts.paper === '4x6'
      ? opts.count === 8
        ? CARD_4X6_300DPI
        : { width: 1200, height: 1800 }
      : A4_CANVAS_300DPI;

  const { canvas: sheet, ctx: sCtx } = createCanvas(sheetDim.width, sheetDim.height, '#FFFFFF');

  let cols = 4;
  let rows = Math.ceil(opts.count / cols);
  if (opts.paper === '4x6') {
    if (opts.count === 8) {
      cols = 4;
      rows = 2;
    } else if (opts.count === 12) {
      cols = 3;
      rows = 4;
    } else {
      cols = 4;
      rows = 6;
    }
  } else {
    cols = opts.count === 24 ? 4 : 4;
    rows = Math.ceil(opts.count / cols);
  }

  const padX = opts.paper === '4x6' ? 54 : 110;
  const topHeaderH = opts.captionText?.trim() ? 95 : opts.paper === '4x6' ? 42 : 90;
  const padY = topHeaderH;
  const gapX = opts.paper === '4x6' ? 24 : 38;
  const gapY = opts.paper === '4x6' ? 24 : 38;

  const availW = sheetDim.width - padX * 2 - gapX * (cols - 1);
  const availH = sheetDim.height - padY - 70 - gapY * (rows - 1);
  const fitRatio = Math.min(availW / (cols * photoW), availH / (rows * photoH), 1.05);
  const cellW = Math.round(photoW * fitRatio);
  const cellH = Math.round(photoH * fitRatio);

  const gridTotalW = cols * cellW + (cols - 1) * gapX;
  const startX = Math.round((sheetDim.width - gridTotalW) / 2);

  if (opts.captionText?.trim()) {
    sCtx.fillStyle = '#0F172A';
    sCtx.font = `700 ${opts.paper === '4x6' ? 24 : 34}px ${UI_FONT_STACK}`;
    sCtx.textAlign = 'center';
    sCtx.fillText(opts.captionText.trim(), sheetDim.width / 2, 54);
  }

  let drawn = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (drawn >= opts.count) break;
      const x = startX + c * (cellW + gapX);
      const y = padY + r * (cellH + gapY);

      sCtx.drawImage(singlePhoto, x, y, cellW, cellH);

      if (opts.showCutBorders) {
        sCtx.save();
        sCtx.strokeStyle = '#64748B';
        sCtx.lineWidth = 2;
        sCtx.setLineDash([10, 6]);
        sCtx.strokeRect(x, y, cellW, cellH);
        sCtx.restore();
      }
      drawn++;
    }
  }

  const orientation =
    opts.paper === '4x6'
      ? opts.count === 8
        ? '4x6-landscape'
        : '4x6-portrait'
      : 'portrait';

  return await canvasesToPdfOutput([sheet], orientation);
}

/* -------------------------------------------------------------------------- */
/*  3. SCHOOL/COACHING QUESTION PAPER & COMPLETION CERTIFICATE GENERATOR      */
/* -------------------------------------------------------------------------- */
export interface QuestionPaperSection {
  heading: string;
  itemsText: string; // one question per line
  marksLabel: string;
}

export interface QuestionPaperInput {
  instituteName: string;
  subHeader: string;
  examTitle: string;
  subjectClass: string;
  duration: string;
  maxMarks: string;
  instructions: string;
  sections: QuestionPaperSection[];
  footerText: string;
}

export async function generateQuestionPaperPdf(
  input: QuestionPaperInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const margin = 100;
  const contentW = width - margin * 2;
  const pages: HTMLCanvasElement[] = [];

  const createNewPage = (isFirst: boolean) => {
    const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 3;
    ctx.strokeRect(48, 48, width - 96, height - 96);

    let y = 105;
    if (isFirst) {
      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'center';
      ctx.font = `900 44px ${UI_FONT_STACK}`;
      ctx.fillText((input.instituteName || 'APEX COACHING ACADEMY').toUpperCase(), width / 2, y, contentW);
      y += 42;

      if (input.subHeader.trim()) {
        ctx.fillStyle = '#475569';
        ctx.font = `600 24px ${UI_FONT_STACK}`;
        ctx.fillText(input.subHeader.trim(), width / 2, y, contentW);
        y += 38;
      }

      ctx.fillStyle = '#1D4ED8';
      ctx.font = `800 32px ${UI_FONT_STACK}`;
      ctx.fillText(input.examTitle || 'ANNUAL EXAMINATION 2026', width / 2, y, contentW);
      y += 44;

      // Info bar
      ctx.fillStyle = '#EFF6FF';
      drawRoundedRectPath(ctx, margin, y, contentW, 64, 12);
      ctx.fill();
      ctx.strokeStyle = '#BFDBFE';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 24px ${UI_FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(input.subjectClass || 'Subject: Science • Class X', margin + 20, y + 40);
      ctx.textAlign = 'center';
      ctx.fillText(`Time: ${input.duration || '3 Hours'}`, width / 2 + 120, y + 40);
      ctx.textAlign = 'right';
      ctx.fillText(`M.M.: ${input.maxMarks || '100'}`, width - margin - 20, y + 40);
      y += 96;

      if (input.instructions.trim()) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 24px ${UI_FONT_STACK}`;
        ctx.fillText('General Instructions:', margin, y);
        y += 32;
        ctx.fillStyle = '#334155';
        ctx.font = `500 22px ${UI_FONT_STACK}`;
        y = drawWrappedText(ctx, input.instructions, margin, y, contentW, 32) + 18;
      }

      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(margin, y);
      ctx.lineTo(width - margin, y);
      ctx.stroke();
      y += 44;
    } else {
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'left';
      ctx.font = `700 22px ${UI_FONT_STACK}`;
      ctx.fillText(`${input.instituteName} — ${input.examTitle}`, margin, 90);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(margin, 108);
      ctx.lineTo(width - margin, 108);
      ctx.stroke();
      y = 152;
    }
    return { canvas, ctx, y };
  };

  let cur = createNewPage(true);
  pages.push(cur.canvas);

  const ensureSpace = (needed: number) => {
    if (cur.y + needed > height - 130) {
      cur = createNewPage(false);
      pages.push(cur.canvas);
    }
  };

  for (const sec of input.sections) {
    if (!sec.heading.trim() && !sec.itemsText.trim()) continue;
    ensureSpace(120);

    cur.ctx.fillStyle = '#1E293B';
    cur.ctx.textAlign = 'left';
    cur.ctx.font = `800 28px ${UI_FONT_STACK}`;
    cur.ctx.fillText(sec.heading || 'Section', margin, cur.y);

    if (sec.marksLabel.trim()) {
      cur.ctx.textAlign = 'right';
      cur.ctx.fillStyle = '#2563EB';
      cur.ctx.font = `700 24px ${UI_FONT_STACK}`;
      cur.ctx.fillText(sec.marksLabel.trim(), width - margin, cur.y);
    }
    cur.y += 40;

    const lines = sec.itemsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    cur.ctx.textAlign = 'left';
    cur.ctx.fillStyle = '#0F172A';
    cur.ctx.font = `500 24px ${UI_FONT_STACK}`;

    for (const qLine of lines) {
      ensureSpace(72);
      cur.y = drawWrappedText(cur.ctx, qLine, margin + 8, cur.y, contentW - 16, 35) + 10;
    }
    cur.y += 22;
  }

  pages.forEach((pg, idx) => {
    const pCtx = pg.getContext('2d');
    if (!pCtx) return;
    pCtx.fillStyle = '#64748B';
    pCtx.font = `600 21px ${UI_FONT_STACK}`;
    pCtx.textAlign = 'left';
    pCtx.fillText(input.footerText || '*** BEST OF LUCK ***', margin, height - 72);
    pCtx.textAlign = 'right';
    pCtx.fillText(`Page ${idx + 1} of ${pages.length}`, width - margin, height - 72);
  });

  return await canvasesToPdfOutput(pages, 'portrait');
}

export interface CertificateInput {
  instituteName: string;
  certificateTitle: string;
  subtitle: string;
  recipientName: string;
  bodyText: string;
  courseOrAchievement: string;
  issueDate: string;
  signatoryLeftTitle: string;
  signatoryRightTitle: string;
  accentColor: string;
}

export async function generateCertificatePdf(
  input: CertificateInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_LANDSCAPE;
  const { canvas, ctx } = createCanvas(width, height, '#FFFDF7');
  const accent = input.accentColor || '#1D4ED8';

  // Ornamental Double Frame + Gold Accent
  ctx.strokeStyle = accent;
  ctx.lineWidth = 24;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 6;
  ctx.strokeRect(82, 82, width - 164, height - 164);

  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.strokeRect(98, 98, width - 196, height - 196);

  // Corner ornaments
  const corners = [
    [98, 98],
    [width - 98, 98],
    [98, height - 98],
    [width - 98, height - 98],
  ];
  ctx.fillStyle = '#D97706';
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Institute Heading
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = `800 36px ${UI_FONT_STACK}`;
  ctx.fillText((input.instituteName || 'GEAR95 INSTITUTE').toUpperCase(), width / 2, 215, width - 340);

  // Certificate Main Title
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 84px ${SERIF_FONT_STACK}`;
  ctx.fillText((input.certificateTitle || 'CERTIFICATE OF COMPLETION').toUpperCase(), width / 2, 345, width - 300);

  ctx.fillStyle = '#B45309';
  ctx.font = `700 30px ${UI_FONT_STACK}`;
  ctx.fillText((input.subtitle || 'THIS CERTIFICATE IS PROUDLY PRESENTED TO').toUpperCase(), width / 2, 430);

  // Recipient Name
  ctx.fillStyle = accent;
  ctx.font = `italic 800 94px ${SERIF_FONT_STACK}`;
  ctx.fillText(input.recipientName || 'Recipient Name', width / 2, 595, width - 360);

  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 420, 635);
  ctx.lineTo(width / 2 + 420, 635);
  ctx.stroke();

  // Body + Course
  ctx.fillStyle = '#334155';
  ctx.font = `500 34px ${UI_FONT_STACK}`;
  const afterBody = drawWrappedText(
    ctx,
    input.bodyText || 'has successfully completed the training & assessment in',
    width / 2 - 680,
    725,
    1360,
    48
  );
  // Centered redraw for cleaner certificate body symmetry
  ctx.fillStyle = '#FFFDF7';
  ctx.fillRect(260, 680, width - 520, afterBody - 665);
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'center';
  const bodyLines = (input.bodyText || 'has successfully completed the training & evaluation for').split('\n');
  let by = 735;
  for (const bl of bodyLines.slice(0, 3)) {
    ctx.fillText(bl, width / 2, by, width - 440);
    by += 50;
  }

  ctx.fillStyle = '#0F172A';
  ctx.font = `800 44px ${UI_FONT_STACK}`;
  ctx.fillText(input.courseOrAchievement || 'Diploma in Computer Applications', width / 2, by + 36, width - 380);

  // Center Gold Award Seal
  const sealX = width / 2;
  const sealY = height - 290;
  ctx.strokeStyle = '#D97706';
  ctx.fillStyle = '#FEF3C7';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 88, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#B45309';
  ctx.font = `900 26px ${UI_FONT_STACK}`;
  ctx.fillText('VERIFIED', sealX, sealY - 6);
  ctx.font = `700 20px ${UI_FONT_STACK}`;
  ctx.fillText('MERIT SEAL', sealX, sealY + 26);

  // Signature Lines + Date
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(280, height - 245);
  ctx.lineTo(680, height - 245);
  ctx.moveTo(width - 680, height - 245);
  ctx.lineTo(width - 280, height - 245);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 28px ${UI_FONT_STACK}`;
  ctx.fillText(input.signatoryLeftTitle || 'Program Coordinator', 480, height - 200);
  ctx.fillText(input.signatoryRightTitle || 'Director / Principal', width - 480, height - 200);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 24px ${UI_FONT_STACK}`;
  ctx.fillText(`Issued on: ${input.issueDate || new Date().toLocaleDateString('en-IN')}`, sealX, height - 155);

  return await canvasesToPdfOutput([canvas], 'landscape');
}

/* -------------------------------------------------------------------------- */
/*  4. SMART BOOKLET, INDEX (TOC) & HEADER/FOOTER MAKER                       */
/* -------------------------------------------------------------------------- */
export interface BookletChapterItem {
  id: string;
  title: string;
  fileName: string;
  kind: 'pdf' | 'image';
  bytes: Uint8Array;
}

export async function generateBookletWithIndex(opts: {
  bookletTitle: string;
  subtitle: string;
  headerText: string;
  items: BookletChapterItem[];
  includeIndexPage: boolean;
  cleanScannedPages: boolean;
}): Promise<GeneratedDocOutput> {
  if (opts.items.length === 0) {
    throw new Error('Add at least one PDF or Image to build your booklet.');
  }

  const outDoc = await PDFDocument.create();
  const helvetica = await outDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await outDoc.embedFont(StandardFonts.HelveticaBold);

  // Measure chapter page counts first so the Table of Contents lists exact starting page numbers
  const measured: Array<{
    item: BookletChapterItem;
    pageCount: number;
    startPage: number;
  }> = [];

  let runningPage = opts.includeIndexPage ? 2 : 1;
  for (const item of opts.items) {
    let count = 1;
    if (item.kind === 'pdf') {
      const pdfDoc = await PDFDocument.load(item.bytes, { ignoreEncryption: true });
      count = pdfDoc.getPageCount();
    }
    measured.push({ item, pageCount: count, startPage: runningPage });
    runningPage += count;
  }

  if (opts.includeIndexPage) {
    const indexPage = outDoc.addPage(PageSizes.A4);
    const { width, height } = indexPage.getSize();
    indexPage.drawRectangle({ x: 0, y: height - 110, width, height: 110, color: rgb(0.145, 0.388, 0.922) });
    indexPage.drawText((opts.bookletTitle || 'GEAR95 STUDY BOOKLET').slice(0, 56), {
      x: 48,
      y: height - 56,
      size: 20,
      font: helveticaBold,
      color: rgb(1, 1, 1),
    });
    if (opts.subtitle.trim()) {
      indexPage.drawText(opts.subtitle.trim().slice(0, 72), {
        x: 48,
        y: height - 84,
        size: 11,
        font: helvetica,
        color: rgb(0.86, 0.92, 1),
      });
    }

    indexPage.drawText('TABLE OF CONTENTS (INDEX)', {
      x: 48,
      y: height - 155,
      size: 13,
      font: helveticaBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    indexPage.drawLine({
      start: { x: 48, y: height - 165 },
      end: { x: width - 48, y: height - 165 },
      thickness: 1.5,
      color: rgb(0.145, 0.388, 0.922),
    });

    let y = height - 198;
    for (let i = 0; i < measured.length; i++) {
      if (y < 75) break;
      const entry = measured[i];
      const safeTitle = `${i + 1}. ${entry.item.title || entry.item.fileName}`.replace(/[^\x20-\x7E]/g, '?');
      const pgLabel =
        entry.pageCount > 1
          ? `Pages ${entry.startPage}-${entry.startPage + entry.pageCount - 1}`
          : `Page ${entry.startPage}`;

      indexPage.drawText(safeTitle.slice(0, 56), {
        x: 52,
        y,
        size: 11.5,
        font: helveticaBold,
        color: rgb(0.12, 0.16, 0.23),
      });
      indexPage.drawText(pgLabel, {
        x: width - 125,
        y,
        size: 11,
        font: helvetica,
        color: rgb(0.145, 0.388, 0.922),
      });
      indexPage.drawLine({
        start: { x: 52, y: y - 8 },
        end: { x: width - 52, y: y - 8 },
        thickness: 0.5,
        color: rgb(0.88, 0.9, 0.94),
      });
      y -= 30;
    }
  }

  for (const entry of measured) {
    if (entry.item.kind === 'image') {
      const page = outDoc.addPage(PageSizes.A4);
      const { width, height } = page.getSize();
      const copyBlob = new Blob([entry.item.bytes.slice().buffer]);
      const dataUrl = await new Promise<string>((res) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result || ''));
        fr.readAsDataURL(copyBlob);
      });
      const img = await loadImageElement(dataUrl);
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx?.drawImage(img, 0, 0);
      if (opts.cleanScannedPages) cleanScanCanvas(c, 'clean-color');
      const jpgBlob = await canvasToBlob(c, 'image/jpeg', 0.92);
      const emb = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
      const availW = width - 72;
      const availH = height - 110;
      const s = Math.min(availW / emb.width, availH / emb.height);
      const dw = emb.width * s;
      const dh = emb.height * s;
      page.drawImage(emb, {
        x: (width - dw) / 2,
        y: (height - dh) / 2,
        width: dw,
        height: dh,
      });
    } else {
      const src = await PDFDocument.load(entry.item.bytes, { ignoreEncryption: true });
      const copied = await outDoc.copyPages(src, src.getPageIndices());
      copied.forEach((p) => outDoc.addPage(p));
    }
  }

  // Stamp consistent Header + "Page X of Y" Footer across all pages
  const allPages = outDoc.getPages();
  const total = allPages.length;
  const safeHeader = (opts.headerText || opts.bookletTitle || 'Gear95 Booklet')
    .replace(/[^\x20-\x7E]/g, '?')
    .slice(0, 68);

  allPages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const isCoverIndex = opts.includeIndexPage && idx === 0;
    if (!isCoverIndex && safeHeader) {
      page.drawText(safeHeader, {
        x: 36,
        y: height - 24,
        size: 9,
        font: helvetica,
        color: rgb(0.38, 0.45, 0.54),
      });
    }
    const footer = `Page ${idx + 1} of ${total}`;
    const footerW = helveticaBold.widthOfTextAtSize(footer, 9.5);
    page.drawText(footer, {
      x: (width - footerW) / 2,
      y: 18,
      size: 9.5,
      font: helveticaBold,
      color: rgb(0.2, 0.25, 0.33),
    });
  });

  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  const copy = new Uint8Array(pdfBytes.length);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });

  // Render first 3 pages as preview images
  const pdfJs = await loadPdfJsDocument(pdfBytes);
  const previewDataUrls: string[] = [];
  let firstCanvas: HTMLCanvasElement | null = null;
  for (let p = 1; p <= Math.min(3, pdfJs.numPages); p++) {
    const page = await pdfJs.getPage(p);
    const canvas = document.createElement('canvas');
    await renderPdfPageToCanvas(page, canvas, 1.4);
    previewDataUrls.push(canvas.toDataURL('image/jpeg', 0.9));
    if (!firstCanvas) firstCanvas = canvas;
  }
  const jpgBlob = firstCanvas ? await canvasToBlob(firstCanvas, 'image/jpeg', 0.92) : blob;

  return { pdfBytes, blob, previewDataUrls, jpgBlob };
}
