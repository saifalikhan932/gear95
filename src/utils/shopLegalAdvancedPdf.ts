import { PDFDocument } from 'pdf-lib';
import { cleanScanCanvas, type NormalizedCrop } from './indianPdfTools';
import {
  A4_CANVAS_300DPI,
  A4_CANVAS_PORTRAIT,
  UI_FONT_STACK,
  amountInWords,
  canvasToBlob,
  canvasesToPdfOutput,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  formatInr,
  loadImageElement,
  releaseCanvasMemory,
  type GeneratedDocOutput,
} from './pdfCanvasCore';
import { loadPdfJsDocument, renderPdfPageToCanvas } from './pdfWorker';

const LEGAL_DRAFT_DISCLAIMER =
  'Legal Draft Disclaimer: Provided for informational and typing convenience only; not legal advice. Verify stamp duty, notarization & local authority rules before submission.';

/* -------------------------------------------------------------------------- */
/*  1. THERMAL (58MM / 80MM) STRIP & SINGLE-SIDE DUPLEX PRINT ASSISTANT       */
/* -------------------------------------------------------------------------- */
export async function convertPdfToThermalStrip(
  pdfBytes: Uint8Array,
  rollWidthMm: 58 | 80
): Promise<{
  pdfBytes: Uint8Array;
  blob: Blob;
  previewUrls: string[];
}> {
  const srcPdf = await loadPdfJsDocument(pdfBytes);
  const outDoc = await PDFDocument.create();
  const widthPt = rollWidthMm === 58 ? 164.4 : 226.8; // 58mm / 80mm in points
  const previewUrls: string[] = [];

  for (let p = 1; p <= srcPdf.numPages; p++) {
    const page = await srcPdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const renderCanvas = document.createElement('canvas');
    await renderPdfPageToCanvas(page, renderCanvas, 2.2);
    cleanScanCanvas(renderCanvas, 'crisp-bw');

    const previewUrl = renderCanvas.toDataURL('image/jpeg', 0.9);
    if (previewUrls.length < 4) previewUrls.push(previewUrl);

    const jpgBlob = await canvasToBlob(renderCanvas, 'image/jpeg', 0.92);
    releaseCanvasMemory(renderCanvas);
    const emb = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
    const heightPt = Math.max(120, Math.round((widthPt * vp.height) / Math.max(1, vp.width)));
    const outPg = outDoc.addPage([widthPt, heightPt]);
    outPg.drawImage(emb, { x: 4, y: 4, width: widthPt - 8, height: heightPt - 8 });
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  const copy = new Uint8Array(outBytes.length);
  copy.set(outBytes);
  return {
    pdfBytes: outBytes,
    blob: new Blob([copy.buffer], { type: 'application/pdf' }),
    previewUrls,
  };
}

export async function splitPdfForManualDuplex(
  pdfBytes: Uint8Array,
  padBlankEvenPage = true
): Promise<{
  totalPages: number;
  oddBytes: Uint8Array;
  evenReversedBytes: Uint8Array;
  oddPreviewUrl: string;
  evenPreviewUrl: string;
}> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();
  const oddDoc = await PDFDocument.create();
  const evenDoc = await PDFDocument.create();

  const oddIndices: number[] = [];
  const evenIndices: number[] = [];
  for (let i = 0; i < totalPages; i++) {
    if (i % 2 === 0) oddIndices.push(i); // Page 1, 3, 5...
    else evenIndices.push(i); // Page 2, 4, 6...
  }

  if (oddIndices.length > 0) {
    const copiedOdd = await oddDoc.copyPages(srcDoc, oddIndices);
    copiedOdd.forEach((pg) => oddDoc.addPage(pg));
  }

  // If totalPages is odd and user enabled blank parity sheet, add blank page BEFORE reversed evens
  // so flipping the paper stack prints backside #2 on sheet 1 cleanly!
  if (padBlankEvenPage && totalPages % 2 === 1 && oddIndices.length > 0) {
    const refPage = srcDoc.getPage(0);
    evenDoc.addPage([refPage.getWidth(), refPage.getHeight()]);
  }

  if (evenIndices.length > 0) {
    const reversedEven = [...evenIndices].reverse();
    const copiedEven = await evenDoc.copyPages(srcDoc, reversedEven);
    copiedEven.forEach((pg) => evenDoc.addPage(pg));
  }

  const oddBytes = await oddDoc.save({ useObjectStreams: true });
  const evenReversedBytes = await evenDoc.save({ useObjectStreams: true });

  const renderFirst = async (bytes: Uint8Array) => {
    const d = await loadPdfJsDocument(bytes);
    if (d.numPages < 1) return '';
    const pg = await d.getPage(1);
    const c = document.createElement('canvas');
    await renderPdfPageToCanvas(pg, c, 1.2);
    const outUrl = c.toDataURL('image/jpeg', 0.88);
    releaseCanvasMemory(c);
    return outUrl;
  };

  return {
    totalPages,
    oddBytes,
    evenReversedBytes,
    oddPreviewUrl: await renderFirst(oddBytes),
    evenPreviewUrl: evenIndices.length > 0 ? await renderFirst(evenReversedBytes) : '',
  };
}

/* -------------------------------------------------------------------------- */
/*  2. E-COMMERCE SHIPPING LABEL & MANIFEST CROPPER (4x6 MEESHO/AMZ/FK)       */
/* -------------------------------------------------------------------------- */
export type EcommercePlatform = 'meesho' | 'flipkart' | 'amazon' | 'custom';

export function getEcommerceCropPreset(platform: EcommercePlatform): NormalizedCrop {
  switch (platform) {
    case 'meesho':
      return { left: 0.03, top: 0.02, right: 0.03, bottom: 0.52 };
    case 'flipkart':
      return { left: 0.25, top: 0.02, right: 0.25, bottom: 0.5 };
    case 'amazon':
      return { left: 0.04, top: 0.02, right: 0.04, bottom: 0.44 };
    default:
      return { left: 0.03, top: 0.03, right: 0.03, bottom: 0.5 };
  }
}

export async function cropEcommerceLabelsPdf(
  files: File[],
  crop: NormalizedCrop
): Promise<GeneratedDocOutput> {
  if (files.length === 0) {
    throw new Error('Upload one or more Meesho, Amazon, or Flipkart label PDFs.');
  }

  const labelCanvases: HTMLCanvasElement[] = [];

  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await loadPdfJsDocument(bytes);
    for (let p = 1; p <= pdf.numPages; p++) {
      const pg = await pdf.getPage(p);
      const fullCanvas = document.createElement('canvas');
      await renderPdfPageToCanvas(pg, fullCanvas, 2.2);

      const left = Math.max(0, Math.min(0.8, crop.left));
      const top = Math.max(0, Math.min(0.8, crop.top));
      const right = Math.max(0, Math.min(0.8 - left, crop.right));
      const bottom = Math.max(0, Math.min(0.8 - top, crop.bottom));

      const sx = Math.round(left * fullCanvas.width);
      const sy = Math.round(top * fullCanvas.height);
      const sw = Math.max(40, Math.round((1 - left - right) * fullCanvas.width));
      const sh = Math.max(40, Math.round((1 - top - bottom) * fullCanvas.height));

      // Standard 4x6 portrait label (1200 x 1800 px @ 300 DPI)
      const { canvas: outCanvas, ctx } = createCanvas(1200, 1800, '#FFFFFF');
      const s = Math.min(1160 / sw, 1760 / sh);
      const dw = sw * s;
      const dh = sh * s;
      ctx.drawImage(fullCanvas, sx, sy, sw, sh, (1200 - dw) / 2, (1800 - dh) / 2, dw, dh);
      releaseCanvasMemory(fullCanvas);
      labelCanvases.push(outCanvas);
    }
  }

  return await canvasesToPdfOutput(labelCanvases, '4x6-portrait');
}

/* -------------------------------------------------------------------------- */
/*  3. CTS-2010 CHEQUE & DEMAND DRAFT (DD) PRINT ALIGNER                      */
/* -------------------------------------------------------------------------- */
export type BankChequePreset = 'SBI' | 'HDFC' | 'BOB' | 'PNB';

const CHEQUE_OFFSETS: Record<
  BankChequePreset,
  { payeeY: number; words1Y: number; words2Y: number; amountX: number; amountY: number; dateStartX: number; dateY: number }
> = {
  SBI: { dateStartX: 1515, dateY: 96, payeeY: 222, words1Y: 298, words2Y: 364, amountX: 1560, amountY: 344 },
  HDFC: { dateStartX: 1502, dateY: 90, payeeY: 215, words1Y: 290, words2Y: 356, amountX: 1550, amountY: 336 },
  BOB: { dateStartX: 1524, dateY: 100, payeeY: 226, words1Y: 304, words2Y: 370, amountX: 1565, amountY: 350 },
  PNB: { dateStartX: 1510, dateY: 94, payeeY: 220, words1Y: 295, words2Y: 360, amountX: 1555, amountY: 342 },
};

export interface ChequePrintInput {
  bank: BankChequePreset;
  instrumentType: 'Cheque' | 'Demand Draft Application / Slip';
  payeeName: string;
  amount: number;
  dateDigits: string; // DDMMYYYY
  acPayeeOnly: boolean;
  showGuideGrid: boolean;
  nudgeXMm: number;
  nudgeYMm: number;
}

export async function generateChequeDdPrintPdf(
  input: ChequePrintInput
): Promise<GeneratedDocOutput> {
  // Exact CTS-2010 leaf size scaled cleanly onto A4 Portrait print position
  // 203.2mm x 95mm mapped cleanly inside 1654x2339 canvas (factor ~9.84 px/mm on a 2000px leaf width -> wait fit cleanly inside 200 DPI A4 width 1654 or centered landscape!):
  // Using Landscape A4 canvas (2339 x 1654 = 297mm x 210mm @ 200DPI -> 7.874 px/mm):
  // Exact CTS leaf = 203.2mm * 7.874 = 1600px wide x 95mm * 7.874 = 748px tall!
  const pxPerMm = 7.874;
  const { width, height } = { width: 2339, height: 1654 };
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');

  const leafW = Math.round(203.2 * pxPerMm); // 1600px
  const leafH = Math.round(95 * pxPerMm); // 748px
  const ox = Math.round((width - leafW) / 2 + input.nudgeXMm * pxPerMm);
  const oy = Math.round(120 + input.nudgeYMm * pxPerMm);

  const pos = CHEQUE_OFFSETS[input.bank];

  if (input.showGuideGrid) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(ox, oy, leafW, leafH);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(ox, oy, leafW, leafH);
    ctx.setLineDash([]);

    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'left';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText(
      `${input.bank} CTS-2010 ${input.instrumentType.toUpperCase()} ALIGNMENT GUIDE (203.2 × 95 mm)`,
      ox + 28,
      oy + 46
    );
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ox + 45, oy + pos.payeeY - 40, leafW - 120, 46);
    ctx.strokeRect(ox + 45, oy + pos.words1Y - 38, leafW - 520, 44);
    ctx.strokeRect(ox + 45, oy + pos.words2Y - 38, leafW - 520, 44);
    ctx.strokeRect(ox + pos.amountX - 310, oy + pos.amountY - 46, 330, 62);
  }

  // A/C PAYEE stamp
  if (input.acPayeeOnly) {
    ctx.save();
    ctx.translate(ox + 165, oy + 76);
    ctx.rotate(-0.35);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-95, -20);
    ctx.lineTo(95, -20);
    ctx.moveTo(-95, 20);
    ctx.lineTo(95, 20);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0F172A';
    ctx.font = `900 22px ${UI_FONT_STACK}`;
    ctx.fillText('A/C PAYEE ONLY', 0, 7);
    ctx.restore();
  }

  // Date boxes DDMMYYYY
  const cleanDigits = input.dateDigits.replace(/\D/g, '').padEnd(8, ' ').slice(0, 8);
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.font = `800 32px monospace`;
  cleanDigits.split('').forEach((ch, idx) => {
    const gapExtra = idx >= 2 ? 12 : 0;
    const gapYear = idx >= 4 ? 12 : 0;
    const dx = ox + (pos.dateStartX - 300) + idx * 42 + gapExtra + gapYear;
    if (input.showGuideGrid) {
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(dx - 18, oy + pos.dateY - 30, 36, 42);
    }
    ctx.fillText(ch, dx, oy + pos.dateY + 2);
  });

  // Payee
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 30px ${UI_FONT_STACK}`;
  ctx.fillText(`** ${input.payeeName || 'PAYEE NAME'} **`, ox + 115, oy + pos.payeeY, 1280);

  // Rupees in words wrapped across line 1 & line 2
  const wordsStr = `** ${amountInWords(input.amount)} **`;
  ctx.font = `700 26px ${UI_FONT_STACK}`;
  if (wordsStr.length > 48) {
    const splitIdx = wordsStr.lastIndexOf(' ', 48);
    const l1 = wordsStr.slice(0, splitIdx > 10 ? splitIdx : 48);
    const l2 = wordsStr.slice(l1.length).trim();
    ctx.fillText(l1, ox + 140, oy + pos.words1Y, 1020);
    ctx.fillText(l2, ox + 65, oy + pos.words2Y, 1060);
  } else {
    ctx.fillText(wordsStr, ox + 140, oy + pos.words1Y, 1020);
  }

  // Amount figures box
  ctx.textAlign = 'right';
  ctx.font = `900 36px ${UI_FONT_STACK}`;
  ctx.fillText(`${formatInr(input.amount)}/-`, ox + pos.amountX, oy + pos.amountY, 310);

  return await canvasesToPdfOutput([canvas], 'landscape');
}

/* -------------------------------------------------------------------------- */
/*  4. BULK PHOTO-TO-A4 GRID PRINT SAVER (2, 4, OR 6 DOCS ON 1 A4 PAGE)       */
/* -------------------------------------------------------------------------- */
export async function generateBulkPhotoA4GridPdf(
  files: File[],
  slotsPerPage: 2 | 4 | 6,
  cleanScans: boolean,
  showCutBorders: boolean
): Promise<GeneratedDocOutput> {
  if (files.length === 0) {
    throw new Error('Select 1 or more document photos.');
  }

  const { width, height } = A4_CANVAS_300DPI;
  const cols = slotsPerPage === 2 ? 1 : 2;
  const rows = slotsPerPage / cols;
  const margin = 90;
  const gap = 54;
  const cellW = Math.round((width - margin * 2 - gap * (cols - 1)) / cols);
  const cellH = Math.round((height - margin * 2 - gap * (rows - 1)) / rows);

  const pageCanvases: HTMLCanvasElement[] = [];

  for (let start = 0; start < files.length; start += slotsPerPage) {
    const { canvas: sheet, ctx } = createCanvas(width, height, '#FFFFFF');
    const chunk = files.slice(start, start + slotsPerPage);

    for (let i = 0; i < chunk.length; i++) {
      const f = chunk[i];
      const url = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result || ''));
        fr.onerror = () => rej(new Error('Failed to load photo.'));
        fr.readAsDataURL(f);
      });
      const img = await loadImageElement(url);
      const { canvas: itemCanvas, ctx: iCtx } = createCanvas(
        img.naturalWidth,
        img.naturalHeight,
        '#FFFFFF'
      );
      iCtx.drawImage(img, 0, 0);
      if (cleanScans) cleanScanCanvas(itemCanvas, 'clean-color');

      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = margin + c * (cellW + gap);
      const y = margin + r * (cellH + gap);

      const s = Math.min((cellW - 16) / itemCanvas.width, (cellH - 16) / itemCanvas.height);
      const dw = itemCanvas.width * s;
      const dh = itemCanvas.height * s;
      ctx.drawImage(itemCanvas, x + (cellW - dw) / 2, y + (cellH - dh) / 2, dw, dh);
      releaseCanvasMemory(itemCanvas);

      if (showCutBorders) {
        ctx.save();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(x, y, cellW, cellH);
        ctx.restore();
      }
    }
    pageCanvases.push(sheet);
  }

  return await canvasesToPdfOutput(pageCanvases, 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  5. LEGAL & MUNICIPAL DRAFT PACKS (WITH MANDATORY POLICY DISCLAIMER)       */
/* -------------------------------------------------------------------------- */
export async function generateNameMismatchAffidavitPdf(opts: {
  language: 'en' | 'hi';
  deponentName: string;
  guardianName: string;
  age: string;
  address: string;
  correctName: string;
  wrongName: string;
  doc1Name: string;
  doc2Name: string;
  place: string;
  dateText: string;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 110;
  const cw = width - margin * 2;
  const isHi = opts.language === 'hi';

  // Stamp paper top margin buffer + clean border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(56, 56, width - 112, height - 112);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 42px ${UI_FONT_STACK}`;
  ctx.fillText(
    isHi ? 'शपथ पत्र / नाम सुधार एवं एक ही व्यक्ति प्रमाणन' : 'AFFIDAVIT FOR NAME MISMATCH / ONE & SAME PERSON',
    width / 2,
    170,
    cw
  );

  const body = isHi
    ? `मैं ${opts.deponentName || '________'}, पिता/पति श्री ${opts.guardianName || '________'}, आयु लगभग ${opts.age || '__'} वर्ष, निवासी ${opts.address || '________________'} एतद् द्वारा सत्यनिष्ठा से शपथपूर्वक बयान करता/करती हूँ कि:\n\n` +
      `1. यह कि मेरा सही एवं वास्तविक नाम "${opts.correctName}" है जो मेरे ${opts.doc1Name || 'आधार कार्ड'} में सही दर्ज है।\n` +
      `2. यह कि त्रुटिवश मेरे ${opts.doc2Name || 'अंकसूची / वोटर आईडी'} में मेरा नाम "${opts.wrongName}" अंकित हो गया है।\n` +
      `3. यह कि "${opts.correctName}" एवं "${opts.wrongName}" दोनों एक ही व्यक्ति के नाम हैं जो कि मैं स्वयं हूँ और दोनों में मेरी ही पहचान प्रमाणित है।\n` +
      `4. यह कि भविष्य में समस्त सरकारी व बैंक कार्यों में मेरा सही नाम "${opts.correctName}" ही मान्य किया जाए।\n\n` +
      `सत्यापन: आज दिनांक ${opts.dateText} को स्थान ${opts.place || '-'} पर सत्यापित किया जाता है कि उपरोक्त कंडिका 1 से 4 मेरे ज्ञान में पूर्णतः सत्य हैं।`
    : `I, ${opts.deponentName || '________'}, S/o D/o W/o ${opts.guardianName || '________'}, aged about ${opts.age || '__'} years, residing at ${opts.address || '________________'}, do hereby solemnly affirm and declare on oath as under:\n\n` +
      `1. That my true and correct name is "${opts.correctName}" as duly recorded in my ${opts.doc1Name || 'Aadhaar Card'}.\n` +
      `2. That due to clerical error, my name has been spelled/mentioned as "${opts.wrongName}" in my ${opts.doc2Name || 'Marksheet / Voter ID'}.\n` +
      `3. That both names "${opts.correctName}" and "${opts.wrongName}" belong to one and the same person, i.e., myself (the deponent herein).\n` +
      `4. That I am executing this affidavit to clarify the name variance for all official, educational, and banking records.\n\n` +
      `VERIFICATION: Verified at ${opts.place || '-'} on ${opts.dateText} that paragraphs 1 to 4 above are true and correct to the best of my knowledge.`;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1E293B';
  ctx.font = `500 27px ${UI_FONT_STACK}`;
  drawWrappedText(ctx, body, margin, 290, cw, 46);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 25px ${UI_FONT_STACK}`;
  ctx.fillText(isHi ? 'शपथकर्ता (DEPONENT)' : 'DEPONENT', width - margin, height - 220);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 18px ${UI_FONT_STACK}`;
  ctx.fillText(LEGAL_DRAFT_DISCLAIMER, width / 2, height - 86, cw);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export async function generateLandlordNocPackPdf(opts: {
  landlordName: string;
  landlordGuardian: string;
  tenantName: string;
  propertyAddress: string;
  purpose: 'Aadhaar Address Update' | 'Gas / Electricity Connection' | 'Bank / GST Registration' | 'All Official Purposes';
  sinceDate: string;
  landlordPhone: string;
  issueDate: string;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 110;
  const cw = width - margin * 2;

  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 3;
  ctx.strokeRect(56, 56, width - 112, height - 112);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 42px ${UI_FONT_STACK}`;
  ctx.fillText('NO OBJECTION CERTIFICATE (NOC) FOR ADDRESS PROOF', width / 2, 165, cw);
  ctx.fillStyle = '#2563EB';
  ctx.font = `700 24px ${UI_FONT_STACK}`;
  ctx.fillText(`Issued by House / Property Owner • Purpose: ${opts.purpose}`, width / 2, 215, cw);

  const body =
    `Date: ${opts.issueDate}\nTO WHOMSOEVER IT MAY CONCERN\n\n` +
    `I, ${opts.landlordName || '________'}, S/o D/o ${opts.landlordGuardian || '________'}, ` +
    `being the lawful owner and landlord of the residential property situated at:\n` +
    `"${opts.propertyAddress || '________________'}"\n\n` +
    `do hereby state that Mr./Ms. ${opts.tenantName || '________'} has been residing in the above-mentioned premises cleanly as a tenant / lawful occupant since ${opts.sinceDate || '________'}.\n\n` +
    `I have NO OBJECTION if Mr./Ms. ${opts.tenantName || '________'} uses the above residential address as their current correspondence / permanent address for ${opts.purpose}, subject to applicable rules.\n\n` +
    `A self-attested copy of my property proof / electricity bill & ID is attached herewith for verification.`;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1E293B';
  ctx.font = `500 27px ${UI_FONT_STACK}`;
  drawWrappedText(ctx, body, margin, 310, cw, 45);

  ctx.fillStyle = '#0F172A';
  ctx.font = `800 25px ${UI_FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText('Landlord / Owner Signature', width - margin, height - 245);
  ctx.font = `600 22px ${UI_FONT_STACK}`;
  ctx.fillText(
    `${opts.landlordName} (Ph: ${opts.landlordPhone || '-'})`,
    width - margin,
    height - 205
  );

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 18px ${UI_FONT_STACK}`;
  ctx.fillText(LEGAL_DRAFT_DISCLAIMER, width / 2, height - 86, cw);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export async function generateMunicipalVitalPackPdf(opts: {
  recordType: 'Birth Certificate Registration' | 'Death Certificate Registration' | 'Marriage Registration Pack';
  language: 'en' | 'hi';
  authorityName: string;
  applicantName: string;
  subjectPersonName: string;
  eventDate: string;
  eventPlace: string;
  guardianOrSpouseName: string;
  address: string;
  witness1: string;
  witness2: string;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 100;
  const cw = width - margin * 2;
  const isHi = opts.language === 'hi';

  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 3;
  ctx.strokeRect(54, 54, width - 108, height - 108);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 38px ${UI_FONT_STACK}`;
  ctx.fillText(`${opts.recordType.toUpperCase()} & WITNESS DECLARATION`, width / 2, 145, cw);

  ctx.textAlign = 'left';
  ctx.font = `700 25px ${UI_FONT_STACK}`;
  let y = drawWrappedText(
    ctx,
    isHi
      ? `सेवा में,\nरजिस्ट्रार (जन्म-मृत्यु / विवाह पंजीकरण),\n${opts.authorityName || 'नगर निगम / ग्राम पंचायत'}\nविषय: ${opts.recordType} प्रमाण-पत्र जारी करने एवं गवाह सत्यापन हेतु आवेदन।`
      : `To,\nThe Registrar (Birth, Death & Marriage Registration),\n${opts.authorityName || 'Municipal Corporation / Gram Panchayat'}\nSubject: Application for ${opts.recordType} along with 2-Witness Verification.`,
    margin,
    225,
    cw,
    38
  );

  y += 28;
  const textBody = isHi
    ? `महोदय,\nनिवेदन है कि आवेदक ${opts.applicantName} निवासी ${opts.address} द्वारा सूचित किया जाता है कि ${opts.subjectPersonName} (${opts.guardianOrSpouseName}) से संबंधित घटना दिनांक ${opts.eventDate} को स्थान ${opts.eventPlace} पर घटित हुई। कृपया नियमानुसार पंजीकरण कर प्रमाण-पत्र जारी करने की कृपा करें।\n\nदो स्थानीय गवाहों का प्रमाणन (2-WITNESS VERIFICATION):\nहम दोनों निम्नलिखित गवाह प्रमाणित करते हैं कि उपरोक्त वर्णित तथ्य, तिथि एवं स्थान हमारे व्यक्तिगत ज्ञान में पूर्णतः सत्य हैं:`
    : `Respected Sir/Madam,\nI, ${opts.applicantName}, resident of ${opts.address}, respectfully request registration and issuance of ${opts.recordType} in respect of ${opts.subjectPersonName} (C/o / Spouse: ${opts.guardianOrSpouseName}), where the event took place on ${opts.eventDate} at ${opts.eventPlace}.\n\n2-WITNESS DECLARATION PACK:\nWe, the undersigned two local witnesses, hereby solemnly verify that the above details, date, and place of the event are true to our personal knowledge:`;

  ctx.fillStyle = '#1E293B';
  ctx.font = `500 25px ${UI_FONT_STACK}`;
  y = drawWrappedText(ctx, textBody, margin, y, cw, 40) + 60;

  // 2 Witness signature blocks + Applicant
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, margin, y, cw, 220, 14);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText(`Witness 1: ${opts.witness1 || 'Name, Aadhaar & Mobile'}`, margin + 28, y + 54, cw - 340);
  ctx.fillText('Sign: _______________', width - margin - 290, y + 54);
  ctx.fillText(`Witness 2: ${opts.witness2 || 'Name, Aadhaar & Mobile'}`, margin + 28, y + 148, cw - 340);
  ctx.fillText('Sign: _______________', width - margin - 290, y + 148);

  ctx.textAlign = 'right';
  ctx.font = `800 24px ${UI_FONT_STACK}`;
  ctx.fillText(`Applicant Signature: ${opts.applicantName}`, width - margin, height - 165);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 18px ${UI_FONT_STACK}`;
  ctx.fillText(LEGAL_DRAFT_DISCLAIMER, width / 2, height - 84, cw);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export interface FamilyMemberEntry {
  id: string;
  name: string;
  relation: string;
  dob: string;
  idLabel: string; // e.g. Aadhaar last 4 / PAN / Blood Group
  photoDataUrl: string | null;
}

export async function generateFamilyDocCardPdf(opts: {
  familyTitle: string;
  familyIdOrRation: string;
  address: string;
  emergencyPhone: string;
  members: FamilyMemberEntry[];
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 80;
  const cw = width - margin * 2;

  ctx.fillStyle = '#2563EB';
  ctx.fillRect(0, 0, width, 200);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.font = `900 44px ${UI_FONT_STACK}`;
  ctx.fillText((opts.familyTitle || 'FAMILY DOCUMENT & ID DIRECTORY').toUpperCase(), margin, 90, cw);
  ctx.fillStyle = '#DBEAFE';
  ctx.font = `700 23px ${UI_FONT_STACK}`;
  ctx.fillText(
    `Family / Samagra / Ration ID: ${opts.familyIdOrRation || '-'}   •   Emergency Ph: ${opts.emergencyPhone || '-'}`,
    margin,
    136,
    cw
  );
  ctx.font = `500 21px ${UI_FONT_STACK}`;
  ctx.fillText(`Address: ${opts.address || '-'}`, margin, 174, cw);

  const list = opts.members.slice(0, 6);
  const cols = 2;
  const gap = 36;
  const boxW = Math.round((cw - gap) / cols);
  const boxH = 560;

  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = margin + c * (boxW + gap);
    const y = 245 + r * (boxH + 34);

    ctx.fillStyle = '#F8FAFC';
    drawRoundedRectPath(ctx, x, y, boxW, boxH, 20);
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#2563EB';
    ctx.fillRect(x, y + 48, boxW, 4);

    if (m.photoDataUrl) {
      const pImg = await loadImageElement(m.photoDataUrl);
      ctx.save();
      drawRoundedRectPath(ctx, x + 28, y + 84, 170, 210, 14);
      ctx.clip();
      const s = Math.max(170 / pImg.naturalWidth, 210 / pImg.naturalHeight);
      ctx.drawImage(
        pImg,
        x + 28 + (170 - pImg.naturalWidth * s) / 2,
        y + 84 + (210 - pImg.naturalHeight * s) / 2,
        pImg.naturalWidth * s,
        pImg.naturalHeight * s
      );
      ctx.restore();
    }

    const tx = m.photoDataUrl ? x + 224 : x + 28;
    const tw = boxW - (tx - x) - 24;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2563EB';
    ctx.font = `800 22px ${UI_FONT_STACK}`;
    ctx.fillText(`MEMBER #${i + 1} • ${(m.relation || 'Family').toUpperCase()}`, x + 28, y + 34, boxW - 56);

    ctx.fillStyle = '#0F172A';
    ctx.font = `900 30px ${UI_FONT_STACK}`;
    ctx.fillText(m.name || 'Member Name', tx, y + 124, tw);

    ctx.fillStyle = '#475569';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText(`DOB: ${m.dob || '-'}`, tx, y + 174, tw);

    ctx.fillStyle = '#0F172A';
    ctx.font = `600 22px ${UI_FONT_STACK}`;
    drawWrappedText(ctx, `IDs / Blood Group:\n${m.idLabel || '-'}`, x + 28, y + 340, boxW - 56, 34);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 18px ${UI_FONT_STACK}`;
  ctx.fillText('Personal Family Reference Card • Generated Offline by Gear95', width / 2, height - 48);

  return await canvasesToPdfOutput([canvas], 'portrait');
}
