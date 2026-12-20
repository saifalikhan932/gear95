import { PDFDocument, PageSizes } from 'pdf-lib';
import { cleanScanCanvas, resizeImageToExactKb } from './indianPdfTools';
import {
  A4_CANVAS_300DPI,
  A4_CANVAS_PORTRAIT,
  UI_FONT_STACK,
  canvasToBlob,
  canvasesToPdfOutput,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  generateQrDataUrl,
  loadImageElement,
  type GeneratedDocOutput,
} from './pdfCanvasCore';
import { compressPdf } from './pdfTools';
import { loadPdfJsDocument, renderPdfPageToCanvas } from './pdfWorker';

/* -------------------------------------------------------------------------- */
/*  1. MPESB (VYAPAM) 3-IN-1 PROFILE TEMPLATE GENERATOR                       */
/* -------------------------------------------------------------------------- */
export interface MpesbTemplateInput {
  photoDataUrl: string | null;
  signatureDataUrl: string | null;
  candidateName: string;
  declarationText: string;
  whitenInputs: boolean;
  includeDateOnPhoto: boolean;
  dateText: string;
}

export async function generateMpesbVyapamTemplate(
  input: MpesbTemplateInput
): Promise<GeneratedDocOutput> {
  // MPESB / Vyapam PEB standard 700 x 900 composite template canvas (scaled 2x = 1400 x 1800)
  const w = 1400;
  const h = 1800;
  const { canvas, ctx } = createCanvas(w, h, '#FFFFFF');

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  // Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 32px ${UI_FONT_STACK}`;
  ctx.fillText('MPESB / VYAPAM PROFILE REGISTRATION TEMPLATE', w / 2, 84);

  // Top Photo Box (Centered)
  const photoBoxW = 540;
  const photoBoxH = 650;
  const photoX = (w - photoBoxW) / 2;
  const photoY = 122;
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4;
  ctx.strokeRect(photoX, photoY, photoBoxW, photoBoxH);

  if (input.photoDataUrl) {
    const pImg = await loadImageElement(input.photoDataUrl);
    const imgAreaH = input.includeDateOnPhoto ? photoBoxH - 96 : photoBoxH;
    const s = Math.max(photoBoxW / pImg.naturalWidth, imgAreaH / pImg.naturalHeight);
    const dw = pImg.naturalWidth * s;
    const dh = pImg.naturalHeight * s;
    ctx.save();
    ctx.beginPath();
    ctx.rect(photoX, photoY, photoBoxW, imgAreaH);
    ctx.clip();
    ctx.drawImage(pImg, photoX + (photoBoxW - dw) / 2, photoY + (imgAreaH - dh) / 2, dw, dh);
    ctx.restore();

    if (input.includeDateOnPhoto) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(photoX + 2, photoY + photoBoxH - 96, photoBoxW - 4, 94);
      ctx.fillStyle = '#000000';
      ctx.font = `800 30px ${UI_FONT_STACK}`;
      ctx.fillText(
        (input.candidateName || 'CANDIDATE NAME').toUpperCase(),
        w / 2,
        photoY + photoBoxH - 58,
        photoBoxW - 24
      );
      ctx.font = `700 26px ${UI_FONT_STACK}`;
      ctx.fillText(`DOP: ${input.dateText || ''}`, w / 2, photoY + photoBoxH - 22, photoBoxW - 24);
    }
  } else {
    ctx.fillStyle = '#64748B';
    ctx.font = `700 28px ${UI_FONT_STACK}`;
    ctx.fillText('AFFIX RECENT PASSPORT PHOTO', w / 2, photoY + photoBoxH / 2);
  }

  // Middle Signature Box
  const sigBoxX = 110;
  const sigBoxY = 816;
  const sigBoxW = w - 220;
  const sigBoxH = 260;
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4;
  ctx.strokeRect(sigBoxX, sigBoxY, sigBoxW, sigBoxH);
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'left';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText('हस्ताक्षर / SIGNATURE:', sigBoxX + 18, sigBoxY + 34);

  if (input.signatureDataUrl) {
    const sImg = await loadImageElement(input.signatureDataUrl);
    const { canvas: sc, ctx: sCtx } = createCanvas(sigBoxW - 40, sigBoxH - 60, '#FFFFFF');
    const scRatio = Math.min(sc.width / sImg.naturalWidth, sc.height / sImg.naturalHeight);
    const sw = sImg.naturalWidth * scRatio;
    const sh = sImg.naturalHeight * scRatio;
    sCtx.drawImage(sImg, (sc.width - sw) / 2, (sc.height - sh) / 2, sw, sh);
    if (input.whitenInputs) cleanScanCanvas(sc, 'crisp-bw');
    ctx.drawImage(sc, sigBoxX + 20, sigBoxY + 46);
  }

  // Bottom Handwritten Declaration Box
  const decX = 110;
  const decY = 1126;
  const decW = w - 220;
  const decH = 580;
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4;
  ctx.strokeRect(decX, decY, decW, decH);
  ctx.fillStyle = '#475569';
  ctx.font = `800 24px ${UI_FONT_STACK}`;
  ctx.fillText('स्व-हस्तलिखित घोषणा / SELF DECLARATION:', decX + 24, decY + 44);

  ctx.fillStyle = '#0F172A';
  ctx.font = `600 32px ${UI_FONT_STACK}`;
  drawWrappedText(
    ctx,
    input.declarationText ||
      'मैं घोषणा करता/करती हूँ कि मेरे द्वारा आवेदन पत्र में दी गई सभी जानकारी मेरी जानकारी एवं विश्वास के अनुसार पूर्णतः सत्य है।',
    decX + 32,
    decY + 125,
    decW - 64,
    54
  );

  // Compress final template cleanly into 700x900 (<200KB MPESB ready JPG)
  const exactRes = await resizeImageToExactKb(
    canvas.toDataURL('image/jpeg', 0.94),
    700,
    900,
    40,
    190,
    { fitMode: 'contain', sharpen: true }
  );

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage(PageSizes.A4);
  const jpgEmb = await pdfDoc.embedJpg(await exactRes.blob.arrayBuffer());
  const pw = page.getWidth();
  const ph = page.getHeight();
  const drawW = 420;
  const drawH = (drawW * 900) / 700;
  page.drawImage(jpgEmb, {
    x: (pw - drawW) / 2,
    y: (ph - drawH) / 2,
    width: drawW,
    height: drawH,
  });
  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  const copy = new Uint8Array(pdfBytes.length);
  copy.set(pdfBytes);

  return {
    pdfBytes,
    blob: new Blob([copy.buffer], { type: 'application/pdf' }),
    previewDataUrls: [exactRes.dataUrl],
    jpgBlob: exactRes.blob,
  };
}

/* -------------------------------------------------------------------------- */
/*  2. E-DISTRICT / LOK SEVA KENDRA DOCUMENT BUNDLE (200KB - 500KB)           */
/* -------------------------------------------------------------------------- */
export async function generateEdistrictBundlePdf(
  files: File[],
  options: { targetMaxKb: number; cleanScans: boolean }
): Promise<{
  pdfBytes: Uint8Array;
  blob: Blob;
  kb: number;
  previewDataUrls: string[];
}> {
  if (files.length === 0) {
    throw new Error('Select one or more documents (Images or PDFs) for your e-District bundle.');
  }

  const rawDoc = await PDFDocument.create();

  for (const file of files) {
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (options.cleanScans) {
        const pdf = await loadPdfJsDocument(bytes);
        for (let p = 1; p <= pdf.numPages; p++) {
          const pg = await pdf.getPage(p);
          const c = document.createElement('canvas');
          await renderPdfPageToCanvas(pg, c, 1.5);
          cleanScanCanvas(c, 'clean-color');
          const b = await canvasToBlob(c, 'image/jpeg', 0.85);
          const emb = await rawDoc.embedJpg(await b.arrayBuffer());
          const outPg = rawDoc.addPage(PageSizes.A4);
          const s = Math.min(PageSizes.A4[0] / emb.width, PageSizes.A4[1] / emb.height);
          const dw = emb.width * s;
          const dh = emb.height * s;
          outPg.drawImage(emb, {
            x: (PageSizes.A4[0] - dw) / 2,
            y: (PageSizes.A4[1] - dh) / 2,
            width: dw,
            height: dh,
          });
        }
      } else {
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const copied = await rawDoc.copyPages(src, src.getPageIndices());
        copied.forEach((p) => rawDoc.addPage(p));
      }
    } else {
      const dataUrl = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result || ''));
        fr.onerror = () => rej(new Error('Could not read file.'));
        fr.readAsDataURL(file);
      });
      const img = await loadImageElement(dataUrl);
      const { canvas: c, ctx } = createCanvas(img.naturalWidth, img.naturalHeight, '#FFFFFF');
      ctx.drawImage(img, 0, 0);
      if (options.cleanScans) cleanScanCanvas(c, 'clean-color');
      const b = await canvasToBlob(c, 'image/jpeg', 0.86);
      const emb = await rawDoc.embedJpg(await b.arrayBuffer());
      const outPg = rawDoc.addPage(PageSizes.A4);
      const s = Math.min((PageSizes.A4[0] - 40) / emb.width, (PageSizes.A4[1] - 40) / emb.height);
      const dw = emb.width * s;
      const dh = emb.height * s;
      outPg.drawImage(emb, {
        x: (PageSizes.A4[0] - dw) / 2,
        y: (PageSizes.A4[1] - dh) / 2,
        width: dw,
        height: dh,
      });
    }
  }

  const rawBytes = await rawDoc.save({ useObjectStreams: true });
  const compressed = await compressPdf(rawBytes, 'custom-kb', options.targetMaxKb);

  const pdfJs = await loadPdfJsDocument(compressed);
  const previewDataUrls: string[] = [];
  for (let p = 1; p <= Math.min(4, pdfJs.numPages); p++) {
    const pg = await pdfJs.getPage(p);
    const c = document.createElement('canvas');
    await renderPdfPageToCanvas(pg, c, 1.3);
    previewDataUrls.push(c.toDataURL('image/jpeg', 0.88));
  }

  const copy = new Uint8Array(compressed.length);
  copy.set(compressed);
  return {
    pdfBytes: compressed,
    blob: new Blob([copy.buffer], { type: 'application/pdf' }),
    kb: Number((compressed.length / 1024).toFixed(1)),
    previewDataUrls,
  };
}

/* -------------------------------------------------------------------------- */
/*  3. SAMAGRA ID / RATION CARD POCKET CARD + HINDI SWAGHOSHNA PATRA          */
/* -------------------------------------------------------------------------- */
export interface SamagraCardInput {
  cardKind: 'समग्र परिवार आईडी (Samagra ID)' | 'राशन कार्ड (Ration Card)';
  familyId: string;
  headName: string;
  guardianName: string;
  category: string;
  districtWard: string;
  membersText: string; // one per line: Name - Relation - MemberID/Age
  photoDataUrl?: string | null;
}

export async function generateSamagraPocketCardPdf(
  input: SamagraCardInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_300DPI;
  const { canvas: sheet, ctx: sCtx } = createCanvas(width, height, '#FFFFFF');
  const cw = 1040;
  const ch = 660;

  const { canvas: front, ctx: fCtx } = createCanvas(cw, ch, '#FFFFFF');
  fCtx.fillStyle = '#2563EB';
  fCtx.fillRect(0, 0, cw, 120);
  fCtx.textAlign = 'center';
  fCtx.fillStyle = '#FFFFFF';
  fCtx.font = `900 32px ${UI_FONT_STACK}`;
  fCtx.fillText(input.cardKind, cw / 2, 54);
  fCtx.fillStyle = '#DBEAFE';
  fCtx.font = `700 24px ${UI_FONT_STACK}`;
  fCtx.fillText(`परिवार ID / कार्ड संख्या: ${input.familyId || 'XXXXXXXX'}`, cw / 2, 98);

  if (input.photoDataUrl) {
    const img = await loadImageElement(input.photoDataUrl);
    fCtx.save();
    drawRoundedRectPath(fCtx, 36, 152, 195, 240, 14);
    fCtx.clip();
    const s = Math.max(195 / img.naturalWidth, 240 / img.naturalHeight);
    fCtx.drawImage(
      img,
      36 + (195 - img.naturalWidth * s) / 2,
      152 + (240 - img.naturalHeight * s) / 2,
      img.naturalWidth * s,
      img.naturalHeight * s
    );
    fCtx.restore();
  }

  const textX = input.photoDataUrl ? 260 : 44;
  fCtx.textAlign = 'left';
  fCtx.fillStyle = '#0F172A';
  fCtx.font = `800 30px ${UI_FONT_STACK}`;
  fCtx.fillText(`मुखिया (Head): ${input.headName || '-'}`, textX, 196, cw - textX - 180);
  fCtx.fillStyle = '#334155';
  fCtx.font = `600 24px ${UI_FONT_STACK}`;
  fCtx.fillText(`पिता / पति: ${input.guardianName || '-'}`, textX, 248, cw - textX - 180);
  fCtx.fillText(`श्रेणी (Category): ${input.category || 'सामान्य / OBC / SC / ST'}`, textX, 296, cw - textX - 180);
  fCtx.fillText(`जिला / ग्राम / वार्ड: ${input.districtWard || '-'}`, textX, 344, cw - textX - 40);

  const qrUrl = await generateQrDataUrl(`SAMAGRA:${input.familyId}|HEAD:${input.headName}`, '#0F172A', 180);
  if (qrUrl) {
    const qImg = await loadImageElement(qrUrl);
    fCtx.drawImage(qImg, cw - 190, 430, 155, 155);
  }

  fCtx.fillStyle = '#F8FAFC';
  fCtx.fillRect(0, ch - 68, cw, 68);
  fCtx.fillStyle = '#475569';
  fCtx.font = `700 20px ${UI_FONT_STACK}`;
  fCtx.fillText('समग्र पोर्टल / डिजिटल जेब-प्रिंट कार्ड', 36, ch - 26);

  // Back card: Member list
  const { canvas: back, ctx: bCtx } = createCanvas(cw, ch, '#FFFFFF');
  bCtx.fillStyle = '#0F172A';
  bCtx.fillRect(0, 0, cw, 92);
  bCtx.fillStyle = '#FFFFFF';
  bCtx.textAlign = 'center';
  bCtx.font = `800 28px ${UI_FONT_STACK}`;
  bCtx.fillText('परिवार के सदस्यों का विवरण / FAMILY MEMBERS', cw / 2, 58);

  const members = input.membersText
    .split('\n')
    .map((m) => m.trim())
    .filter(Boolean);
  let my = 148;
  bCtx.textAlign = 'left';
  bCtx.font = `600 23px ${UI_FONT_STACK}`;
  members.slice(0, 9).forEach((m, idx) => {
    bCtx.fillStyle = idx % 2 === 0 ? '#0F172A' : '#334155';
    bCtx.fillText(`${idx + 1}. ${m}`, 44, my, cw - 88);
    my += 48;
  });

  // Draw Front & Back neatly side-by-side at top of A4
  const startX = Math.round((width - (cw * 2 + 120)) / 2);
  sCtx.drawImage(front, startX, 260);
  sCtx.drawImage(back, startX + cw + 120, 260);
  sCtx.save();
  sCtx.strokeStyle = '#64748B';
  sCtx.lineWidth = 2;
  sCtx.setLineDash([12, 8]);
  sCtx.strokeRect(startX, 260, cw, ch);
  sCtx.strokeRect(startX + cw + 120, 260, cw, ch);
  sCtx.restore();

  return await canvasesToPdfOutput([sheet], 'portrait');
}

export interface SwaghoshnaInput {
  purposeTitle: string;
  applicantName: string;
  guardianName: string;
  age: string;
  samagraOrAadhaar: string;
  address: string;
  annualIncomeOrFact: string;
  place: string;
  dateText: string;
}

export async function generateSwaghoshnaPatraPdf(
  input: SwaghoshnaInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 110;
  const cw = width - margin * 2;

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 3;
  ctx.strokeRect(56, 56, width - 112, height - 112);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 44px ${UI_FONT_STACK}`;
  ctx.fillText('स्व-घोषणा पत्र (SELF-DECLARATION)', width / 2, 165);
  ctx.fillStyle = '#2563EB';
  ctx.font = `800 30px ${UI_FONT_STACK}`;
  ctx.fillText(input.purposeTitle || 'आय / निवास / समग्र सदस्य सत्यापन हेतु', width / 2, 224, cw);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, 255);
  ctx.lineTo(width - margin, 255);
  ctx.stroke();

  const body =
    `मैं ${input.applicantName || '________'}, पिता/पति श्री ${input.guardianName || '________'}, ` +
    `आयु लगभग ${input.age || '__'} वर्ष, निवासी ${input.address || '________________'}, ` +
    `समग्र आईडी / आधार क्रमांक ${input.samagraOrAadhaar || '____________'} एतद् द्वारा सत्यनिष्ठा से घोषणा करता/करती हूँ कि:\n\n` +
    `1. मेरे द्वारा आवेदन पत्र के साथ प्रस्तुत समस्त व्यक्तिगत विवरण एवं दस्तावेज मेरी जानकारी में पूर्णतः सत्य एवं सही हैं।\n` +
    `2. ${input.annualIncomeOrFact || 'मेरे परिवार की समस्त स्रोतों से वार्षिक कुल आय एवं निवास संबंधी विवरण पूर्णतः प्रमाणित है।'}\n` +
    `3. यदि भविष्य में मेरे द्वारा दी गई कोई भी जानकारी असत्य या त्रुटिपूर्ण पाई जाती है, तो इसके लिए मैं स्वयं उत्तरदायी रहूँगा/रहूँगी एवं शासन/विभाग मेरा आवेदन निरस्त करने व विधिक कार्यवाही करने हेतु स्वतंत्र होगा।`;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1E293B';
  ctx.font = `500 28px ${UI_FONT_STACK}`;
  drawWrappedText(ctx, body, margin, 340, cw, 48);

  const yFoot = height - 340;
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 26px ${UI_FONT_STACK}`;
  ctx.fillText(`स्थान: ${input.place || '________'}`, margin, yFoot);
  ctx.fillText(`दिनांक: ${input.dateText || new Date().toLocaleDateString('en-IN')}`, margin, yFoot + 50);

  ctx.textAlign = 'right';
  ctx.fillText('घोषणाकर्ता के हस्ताक्षर', width - margin, yFoot);
  ctx.fillText(`(${input.applicantName || 'नाम एवं मोबाइल नंबर'})`, width - margin, yFoot + 50);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `500 18px ${UI_FONT_STACK}`;
  ctx.fillText(
    'Draft Disclaimer: Provided for typing convenience only. Verify local MP Online / Lok Seva / department format before submission.',
    width / 2,
    height - 86,
    cw
  );

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  4. MASKED AADHAAR / PAN SAFE PRINT & BIOMETRIC PHOTO FIXER                */
/* -------------------------------------------------------------------------- */
export async function generateMaskedAadhaarPrintPdf(opts: {
  sourceDataUrl: string;
  maskBoxLeftPct: number;
  maskBoxTopPct: number;
  maskBoxWidthPct: number;
  maskBoxHeightPct: number;
  lastFourDigits: string;
  cleanBg: boolean;
  backDataUrl?: string | null;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_300DPI;
  const { canvas: sheet, ctx: sCtx } = createCanvas(width, height, '#FFFFFF');
  const cardW = 1011;
  const cardH = 638;

  const frontImg = await loadImageElement(opts.sourceDataUrl);
  const { canvas: frontCard, ctx: fCtx } = createCanvas(cardW, cardH, '#FFFFFF');
  fCtx.drawImage(frontImg, 0, 0, cardW, cardH);
  if (opts.cleanBg) cleanScanCanvas(frontCard, 'clean-color');

  // Privacy mask rectangle covering first 8 Aadhaar digits (XXXX-XXXX-)
  const mx = (opts.maskBoxLeftPct / 100) * cardW;
  const my = (opts.maskBoxTopPct / 100) * cardH;
  const mw = Math.max(40, (opts.maskBoxWidthPct / 100) * cardW);
  const mh = Math.max(20, (opts.maskBoxHeightPct / 100) * cardH);

  fCtx.fillStyle = '#FFFFFF';
  fCtx.fillRect(mx, my, mw, mh);
  fCtx.strokeStyle = '#E2E8F0';
  fCtx.lineWidth = 1.5;
  fCtx.strokeRect(mx, my, mw, mh);

  fCtx.fillStyle = '#0F172A';
  fCtx.textAlign = 'center';
  fCtx.textBaseline = 'middle';
  fCtx.font = `900 ${Math.round(mh * 0.65)}px ${UI_FONT_STACK}`;
  fCtx.fillText(`XXXX XXXX ${opts.lastFourDigits.slice(-4) || '1234'}`, mx + mw / 2, my + mh / 2, mw - 8);

  const fx = opts.backDataUrl ? Math.round((width - (cardW * 2 + 120)) / 2) : Math.round((width - cardW) / 2);
  sCtx.drawImage(frontCard, fx, 320);

  if (opts.backDataUrl) {
    const bImg = await loadImageElement(opts.backDataUrl);
    const { canvas: bCard, ctx: bCtx } = createCanvas(cardW, cardH, '#FFFFFF');
    bCtx.drawImage(bImg, 0, 0, cardW, cardH);
    if (opts.cleanBg) cleanScanCanvas(bCard, 'clean-color');
    sCtx.drawImage(bCard, fx + cardW + 120, 320);
  }

  return await canvasesToPdfOutput([sheet], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  5. BANK MOBILE CHANGE, AADHAAR DBT LINK & RE-KYC FORM MAKER               */
/* -------------------------------------------------------------------------- */
export interface BankFormInput {
  formType: 'mobile-change' | 'aadhaar-dbt' | 're-kyc';
  bankName: string;
  branchName: string;
  accountHolder: string;
  accountNumber: string;
  oldMobile: string;
  newMobile: string;
  aadhaarLast4: string;
  panNumber: string;
  dateText: string;
  language: 'en' | 'hi';
}

export async function generateBankDbtKycPdf(
  input: BankFormInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 100;
  const cw = width - margin * 2;
  const isHi = input.language === 'hi';

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(54, 54, width - 108, height - 108);

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.font = `900 38px ${UI_FONT_STACK}`;
  const headingMap = {
    'mobile-change': isHi
      ? 'बैंक खाते में मोबाइल नंबर परिवर्तन / पंजीकरण आवेदन'
      : 'APPLICATION FOR BANK MOBILE NUMBER UPDATE / LINK',
    'aadhaar-dbt': isHi
      ? 'आधार सीडिंग एवं DBT / NPCI मैपिंग आवेदन पत्र'
      : 'AADHAAR SEEDING & DBT / NPCI LINKAGE REQUEST FORM',
    're-kyc': isHi
      ? 'बैंक खाता Re-KYC अद्यतन एवं चालू करने हेतु आवेदन'
      : 'BANK ACCOUNT RE-KYC UPDATION & REACTIVATION REQUEST',
  };
  ctx.fillText(headingMap[input.formType], width / 2, 130, cw);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `700 23px ${UI_FONT_STACK}`;
  ctx.fillText(`${isHi ? 'दिनांक' : 'Date'}: ${input.dateText}`, width - margin, 185);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 25px ${UI_FONT_STACK}`;
  let y = drawWrappedText(
    ctx,
    isHi
      ? `सेवा में,\nश्रीमान शाखा प्रबंधक महोदय,\n${input.bankName || 'बैंक का नाम'}\n${input.branchName || 'शाखा का नाम'}`
      : `To,\nThe Branch Manager,\n${input.bankName || 'State Bank of India'}\n${input.branchName || 'Main Branch'}`,
    margin,
    220,
    cw,
    38
  );

  y += 30;
  ctx.fillStyle = '#EFF6FF';
  drawRoundedRectPath(ctx, margin, y, cw, 220, 14);
  ctx.fill();
  ctx.strokeStyle = '#93C5FD';
  ctx.lineWidth = 2;
  ctx.stroke();

  const rows = [
    [isHi ? 'खाताधारक का नाम' : 'Account Holder Name', input.accountHolder || '-'],
    [isHi ? 'खाता क्रमांक (A/c No)' : 'Account Number', input.accountNumber || '-'],
    [isHi ? 'आधार (अंतिम 4 अंक) / PAN' : 'Aadhaar (Last 4) / PAN', `XXXX-XXXX-${input.aadhaarLast4 || '1234'}  |  ${(input.panNumber || '-').toUpperCase()}`],
    [
      isHi ? 'मोबाइल नंबर (पुराना → नया)' : 'Mobile (Old → New)',
      `${input.oldMobile || '-'}  →  ${input.newMobile || '-'}`,
    ],
  ];
  let ry = y + 48;
  rows.forEach(([k, v]) => {
    ctx.fillStyle = '#475569';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText(`${k}:`, margin + 26, ry);
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 23px ${UI_FONT_STACK}`;
    ctx.fillText(v, margin + 430, ry, cw - 456);
    ry += 46;
  });

  y += 265;
  const bodyByType = {
    'mobile-change': isHi
      ? `महोदय,\nसविनय निवेदन है कि मेरा बचत/चालू खाता क्रमांक ${input.accountNumber} आपकी शाखा में संचालित है। कृपया मेरे खाते में पूर्व मोबाइल नंबर ${input.oldMobile || '____'} के स्थान पर नया मोबाइल नंबर ${input.newMobile} पंजीकृत / अपडेट करने की कृपा करें जिससे मुझे SMS अलर्ट एवं UPI सेवाएं प्राप्त हो सकें।`
      : `Respected Sir/Madam,\nI maintain account no. ${input.accountNumber} at your branch. Kindly update my registered mobile number to ${input.newMobile} in CBS records so I can receive SMS alerts and digital banking services smoothly.`,
    'aadhaar-dbt': isHi
      ? `महोदय,\nमेरा उपरोक्त खाता क्रमांक ${input.accountNumber} आपकी शाखा में संचालित है। कृपया मेरे आधार क्रमांक (XXXX-XXXX-${input.aadhaarLast4}) को मेरे खाते से सीड (Link) कर NPCI मैपर में DBT (Direct Benefit Transfer) हेतु सक्रिय करने की कृपा करें ताकि सरकारी योजनाओं की राशि प्राप्त हो सके। मैं एक से अधिक बैंकों में DBT लाभ नहीं ले रहा/रही हूँ।`
      : `Respected Sir/Madam,\nI request you to link and seed my Aadhaar number (XXXX-XXXX-${input.aadhaarLast4}) with my above account no. ${input.accountNumber} on the NPCI mapper to receive Direct Benefit Transfers (DBT) and government subsidies directly.`,
    're-kyc': isHi
      ? `महोदय,\nमेरा खाता क्रमांक ${input.accountNumber} आपकी शाखा में संचालित है। वर्तमान में मेरे पते एवं पहचान संबंधी विवरण में कोई परिवर्तन नहीं है / नवीनतम दस्तावेज संलग्न हैं। कृपया मेरे खाते की Re-KYC अद्यतन कर खाते को पूर्णतः सक्रिय रखने की कृपा करें।`
      : `Respected Sir/Madam,\nI am submitting this Re-KYC request for my account no. ${input.accountNumber} along with self-attested copies of my Aadhaar & PAN card. Kindly update KYC records and keep my account fully active.`,
  };

  ctx.fillStyle = '#1E293B';
  ctx.font = `500 26px ${UI_FONT_STACK}`;
  drawWrappedText(ctx, bodyByType[input.formType], margin, y, cw, 44);

  const sigY = height - 290;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(margin, sigY - 90, 220, 120);
  ctx.fillStyle = '#64748B';
  ctx.textAlign = 'center';
  ctx.font = `700 18px ${UI_FONT_STACK}`;
  ctx.fillText('अंगूठा / Thumb Box', margin + 110, sigY - 24);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 24px ${UI_FONT_STACK}`;
  ctx.fillText(isHi ? 'खाताधारक के हस्ताक्षर / Customer Sign' : 'Customer Signature', width - margin, sigY);
  ctx.font = `600 21px ${UI_FONT_STACK}`;
  ctx.fillText(`(${input.accountHolder || 'Applicant'} • ${input.newMobile || input.oldMobile})`, width - margin, sigY + 42);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `500 17px ${UI_FONT_STACK}`;
  ctx.fillText(
    'Draft Disclaimer: Convenience format only. Attach self-attested Aadhaar/PAN copy; bank branch format rules apply.',
    width / 2,
    height - 82,
    cw
  );

  return await canvasesToPdfOutput([canvas], 'portrait');
}
