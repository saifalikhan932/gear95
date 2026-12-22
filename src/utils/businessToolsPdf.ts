import JSZip from 'jszip';
import { PDFDocument, PageSizes, StandardFonts, degrees, rgb } from 'pdf-lib';
import { cleanScanCanvas, type NormalizedCrop } from './indianPdfTools';
import {
  A4_CANVAS_300DPI,
  A4_CANVAS_PORTRAIT,
  UI_FONT_STACK,
  amountInWords,
  buildUpiUri,
  canvasToBlob,
  canvasesToPdfOutput,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  formatInr,
  generateQrDataUrl,
  loadImageElement,
  releaseCanvasMemory,
  type GeneratedDocOutput,
} from './pdfCanvasCore';
import { createStampPngDataUrl, type StampShape } from './stampRenderer';
import { loadPdfJsDocument, renderPdfPageToCanvas } from './pdfWorker';

/* -------------------------------------------------------------------------- */
/*  5. 1-CLICK SHOP INVOICE / BILL & DIGITAL STAMP MAKER                      */
/* -------------------------------------------------------------------------- */
export interface InvoiceLineItem {
  id: string;
  description: string;
  qty: number;
  rate: number;
  gstPercent: number;
}

export interface ShopInvoiceInput {
  shopName: string;
  shopTagline: string;
  shopAddress: string;
  shopPhone: string;
  shopGstin: string;
  isGstBill: boolean;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: InvoiceLineItem[];
  discountAmount: number;
  upiId: string;
  notes: string;
  includeStamp: boolean;
  stampText: string;
  stampSubText: string;
  stampShape: StampShape;
  stampColor: string;
}

export async function generateShopInvoicePdf(
  input: ShopInvoiceInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 80;
  const contentW = width - margin * 2;

  // Top Shop Header Banner
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, 240);
  ctx.fillStyle = '#2563EB';
  ctx.fillRect(0, 232, width, 12);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 46px ${UI_FONT_STACK}`;
  ctx.fillText((input.shopName || 'SHARMA ELECTRONICS & CSC').toUpperCase(), margin, 86, contentW - 360);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `500 22px ${UI_FONT_STACK}`;
  if (input.shopTagline.trim()) {
    ctx.fillText(input.shopTagline.trim(), margin, 122, contentW - 360);
  }
  ctx.fillText(
    [input.shopAddress.trim(), input.shopPhone ? `Ph: ${input.shopPhone.trim()}` : '']
      .filter(Boolean)
      .join(' • '),
    margin,
    160,
    contentW - 360
  );
  if (input.isGstBill && input.shopGstin.trim()) {
    ctx.fillStyle = '#93C5FD';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText(`GSTIN: ${input.shopGstin.trim().toUpperCase()}`, margin, 200);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 38px ${UI_FONT_STACK}`;
  ctx.fillText(input.isGstBill ? 'TAX INVOICE' : 'RETAIL BILL / RECEIPT', width - margin, 90);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `700 24px ${UI_FONT_STACK}`;
  ctx.fillText(`Bill No: ${input.invoiceNumber || 'INV-001'}`, width - margin, 140);
  ctx.fillText(`Date: ${input.invoiceDate || new Date().toLocaleDateString('en-IN')}`, width - margin, 180);

  // Customer Details Card
  let y = 285;
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, margin, y, contentW, 130, 14);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `800 19px ${UI_FONT_STACK}`;
  ctx.fillText('BILL TO / CUSTOMER DETAILS', margin + 24, y + 36);

  ctx.fillStyle = '#0F172A';
  ctx.font = `800 28px ${UI_FONT_STACK}`;
  ctx.fillText(input.customerName || 'Walk-in Customer', margin + 24, y + 74, contentW - 48);

  ctx.fillStyle = '#475569';
  ctx.font = `500 22px ${UI_FONT_STACK}`;
  ctx.fillText(
    [
      input.customerPhone ? `Mob: ${input.customerPhone}` : '',
      input.customerAddress.trim(),
    ]
      .filter(Boolean)
      .join(' • ') || 'Cash / UPI Counter Sale',
    margin + 24,
    y + 108,
    contentW - 48
  );

  // Line Items Table Header
  y += 170;
  ctx.fillStyle = '#2563EB';
  drawRoundedRectPath(ctx, margin, y, contentW, 56, 10);
  ctx.fill();

  const colNoX = margin + 18;
  const colDescX = margin + 80;
  const colQtyX = margin + 840;
  const colRateX = margin + 1030;
  const colTaxX = margin + 1220;
  const colAmtX = width - margin - 20;

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 21px ${UI_FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillText('#', colNoX, y + 36);
  ctx.fillText('ITEM DESCRIPTION', colDescX, y + 36);
  ctx.textAlign = 'right';
  ctx.fillText('QTY', colQtyX, y + 36);
  ctx.fillText('RATE', colRateX, y + 36);
  ctx.fillText(input.isGstBill ? 'GST %' : 'TAX', colTaxX, y + 36);
  ctx.fillText('TOTAL', colAmtX, y + 36);

  y += 58;
  let subTotal = 0;
  let totalTax = 0;

  const validItems = input.items.filter((it) => it.description.trim());
  const rowsToDraw = validItems.length > 0 ? validItems : input.items.slice(0, 1);

  rowsToDraw.forEach((item, idx) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const rate = Math.max(0, Number(item.rate) || 0);
    const taxPct = input.isGstBill ? Math.max(0, Number(item.gstPercent) || 0) : 0;
    const base = qty * rate;
    const taxAmt = (base * taxPct) / 100;
    const lineTotal = base + taxAmt;
    subTotal += base;
    totalTax += taxAmt;

    const rowH = 62;
    if (idx % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(margin, y, contentW, rowH);
    }
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(margin, y + rowH);
    ctx.lineTo(width - margin, y + rowH);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = `600 22px ${UI_FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(String(idx + 1), colNoX, y + 39);
    ctx.fillText(item.description || 'Item', colDescX, y + 39, 710);

    ctx.textAlign = 'right';
    ctx.fillText(String(qty), colQtyX, y + 39);
    ctx.fillText(formatInr(rate), colRateX, y + 39);
    ctx.fillText(input.isGstBill ? `${taxPct}%` : '-', colTaxX, y + 39);
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText(formatInr(lineTotal), colAmtX, y + 39);

    y += rowH;
  });

  const discount = Math.max(0, Number(input.discountAmount) || 0);
  const grandTotal = Math.max(0, subTotal + totalTax - discount);

  // Totals + UPI QR + Stamp Footer Block
  y = Math.max(y + 42, 1180);
  if (y > height - 700) y = height - 700;

  // Left box: UPI QR Code & Terms
  if (input.upiId.trim()) {
    const upiUri = buildUpiUri(
      input.upiId,
      input.shopName || 'Merchant',
      grandTotal,
      `Bill ${input.invoiceNumber || ''}`
    );
    const qrDataUrl = await generateQrDataUrl(upiUri, '#0F172A', 300);
    if (qrDataUrl) {
      const qrImg = await loadImageElement(qrDataUrl);
      ctx.fillStyle = '#F8FAFC';
      drawRoundedRectPath(ctx, margin, y, 520, 290, 16);
      ctx.fill();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.drawImage(qrImg, margin + 22, y + 26, 220, 220);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 23px ${UI_FONT_STACK}`;
      ctx.fillText('SCAN & PAY VIA UPI', margin + 264, y + 66);
      ctx.fillStyle = '#2563EB';
      ctx.font = `700 20px ${UI_FONT_STACK}`;
      ctx.fillText(input.upiId.trim(), margin + 264, y + 104, 236);
      ctx.fillStyle = '#475569';
      ctx.font = `500 19px ${UI_FONT_STACK}`;
      drawWrappedText(
        ctx,
        `Amount locked: ${formatInr(grandTotal)}\nPay using PhonePe, GPay, Paytm or BHIM.`,
        margin + 264,
        y + 144,
        234,
        28
      );
    }
  }

  // Right box: Summary Calculations
  const sumX = width - margin - 620;
  const sumW = 620;
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, sumX, y, sumW, 290, 16);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  let sy = y + 48;
  const drawSumRow = (label: string, val: string, bold = false) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = bold ? '#0F172A' : '#475569';
    ctx.font = `${bold ? '800 26px' : '600 23px'} ${UI_FONT_STACK}`;
    ctx.fillText(label, sumX + 28, sy);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(val, sumX + sumW - 28, sy);
    sy += 44;
  };

  drawSumRow('Taxable Subtotal', formatInr(subTotal));
  if (input.isGstBill) {
    drawSumRow('CGST (50%)', formatInr(totalTax / 2));
    drawSumRow('SGST (50%)', formatInr(totalTax / 2));
  }
  if (discount > 0) {
    drawSumRow('Discount (-)', formatInr(discount));
  }

  ctx.fillStyle = '#2563EB';
  drawRoundedRectPath(ctx, sumX + 14, y + 208, sumW - 28, 66, 12);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 28px ${UI_FONT_STACK}`;
  ctx.fillText('GRAND TOTAL', sumX + 34, y + 250);
  ctx.textAlign = 'right';
  ctx.fillText(formatInr(grandTotal), sumX + sumW - 34, y + 250);

  // Amount in words + Digital Stamp + Signature
  const wordsY = y + 336;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = `700 21px ${UI_FONT_STACK}`;
  ctx.fillText(`In Words: ${amountInWords(grandTotal)}`, margin, wordsY, contentW);

  if (input.notes.trim()) {
    ctx.font = `500 20px ${UI_FONT_STACK}`;
    drawWrappedText(ctx, `Terms & Note: ${input.notes.trim()}`, margin, wordsY + 42, contentW - 420, 28);
  }

  if (input.includeStamp) {
    const stampUrl = createStampPngDataUrl({
      shape: input.stampShape,
      primaryText: input.stampText || 'PAID',
      secondaryText: input.stampSubText || input.shopName || 'AUTHORIZED',
      includeDate: true,
      color: input.stampColor || '#16A34A',
    });
    const stampImg = await loadImageElement(stampUrl);
    const sw = input.stampShape === 'circle' ? 230 : 320;
    const sh = Math.round((sw * stampImg.naturalHeight) / Math.max(1, stampImg.naturalWidth));
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.translate(width - margin - 260, height - 250);
    ctx.rotate(-0.1);
    ctx.drawImage(stampImg, -sw / 2, -sh / 2, sw, sh);
    ctx.restore();
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText(`For ${(input.shopName || 'Authorized Signatory').slice(0, 36)}`, width - margin, height - 105);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `500 19px ${UI_FONT_STACK}`;
  ctx.fillText('Generated offline by Gear95 • Valid Computer/Digital Invoice', margin, height - 60);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  6. VISITING CARD (10/PAGE A4) & SHOP UPI QR POSTER MAKER                  */
/* -------------------------------------------------------------------------- */
export interface VisitingCardInput {
  businessName: string;
  ownerName: string;
  roleTitle: string;
  phone: string;
  emailOrWeb: string;
  address: string;
  services: string;
  themeColor: string;
  includeQr: boolean;
  logoDataUrl?: string | null;
}

export async function generateVisitingCardSheetPdf(
  input: VisitingCardInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_300DPI;
  const { canvas: sheet, ctx } = createCanvas(width, height, '#FFFFFF');
  // Standard Indian visiting card ~90mm x 50mm -> 1063 x 591 px at 300 DPI (2 cols x 5 rows = 10/page)
  const cardW = 1063;
  const cardH = 591;
  const gapX = 114;
  const gapY = 72;
  const startX = Math.round((width - (cardW * 2 + gapX)) / 2);
  const startY = Math.round((height - (cardH * 5 + gapY * 4)) / 2);

  // Render 1 crisp master card
  const { canvas: card, ctx: cCtx } = createCanvas(cardW, cardH, '#FFFFFF');
  const accent = input.themeColor || '#2563EB';

  // Left Accent Spine & Clean White Card
  cCtx.fillStyle = accent;
  cCtx.fillRect(0, 0, 34, cardH);
  cCtx.fillStyle = '#0F172A';
  cCtx.fillRect(34, 0, 10, cardH);

  // Soft corner accent
  cCtx.fillStyle = accent;
  cCtx.globalAlpha = 0.08;
  cCtx.beginPath();
  cCtx.arc(cardW - 80, 80, 220, 0, Math.PI * 2);
  cCtx.fill();
  cCtx.globalAlpha = 1;

  cCtx.textAlign = 'left';
  cCtx.fillStyle = accent;
  cCtx.font = `900 44px ${UI_FONT_STACK}`;
  cCtx.fillText((input.businessName || 'YOUR BUSINESS NAME').toUpperCase(), 76, 98, cardW - 340);

  if (input.services.trim()) {
    cCtx.fillStyle = '#475569';
    cCtx.font = `600 22px ${UI_FONT_STACK}`;
    cCtx.fillText(input.services.trim(), 76, 138, cardW - 340);
  }

  cCtx.strokeStyle = '#E2E8F0';
  cCtx.lineWidth = 2;
  cCtx.beginPath();
  cCtx.moveTo(76, 168);
  cCtx.lineTo(cardW - 290, 168);
  cCtx.stroke();

  cCtx.fillStyle = '#0F172A';
  cCtx.font = `800 34px ${UI_FONT_STACK}`;
  cCtx.fillText(input.ownerName || 'Owner Name', 76, 232, cardW - 360);

  cCtx.fillStyle = accent;
  cCtx.font = `700 23px ${UI_FONT_STACK}`;
  cCtx.fillText(input.roleTitle || 'Proprietor', 76, 268, cardW - 360);

  cCtx.fillStyle = '#1E293B';
  cCtx.font = `600 24px ${UI_FONT_STACK}`;
  cCtx.fillText(`Ph: ${input.phone || '+91 98XXXXXXXX'}`, 76, 355, cardW - 350);
  if (input.emailOrWeb.trim()) {
    cCtx.fillText(input.emailOrWeb.trim(), 76, 398, cardW - 350);
  }
  cCtx.fillStyle = '#475569';
  cCtx.font = `500 21px ${UI_FONT_STACK}`;
  drawWrappedText(cCtx, input.address || 'Main Market Road, India', 76, 448, cardW - 350, 30);

  if (input.logoDataUrl) {
    const logoImg = await loadImageElement(input.logoDataUrl);
    cCtx.save();
    drawRoundedRectPath(cCtx, cardW - 245, 58, 180, 180, 20);
    cCtx.clip();
    cCtx.drawImage(logoImg, cardW - 245, 58, 180, 180);
    cCtx.restore();
  }

  if (input.includeQr && (input.phone.trim() || input.businessName.trim())) {
    const qrPayload = `MECARD:N:${input.ownerName || input.businessName};ORG:${input.businessName};TEL:${input.phone};ADR:${input.address};;`;
    const qrUrl = await generateQrDataUrl(qrPayload, '#0F172A', 220);
    if (qrUrl) {
      const qImg = await loadImageElement(qrUrl);
      cCtx.drawImage(qImg, cardW - 235, cardH - 238, 185, 185);
    }
  }

  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 2; col++) {
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      ctx.drawImage(card, x, y, cardW, cardH);

      ctx.save();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(x, y, cardW, cardH);
      ctx.restore();
    }
  }

  return await canvasesToPdfOutput([sheet], 'portrait');
}

export interface ShopUpiPosterInput {
  shopName: string;
  upiId: string;
  tagline: string;
  fixedAmount?: number;
  themeColor: string;
}

export async function generateShopUpiPosterPdf(
  input: ShopUpiPosterInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const accent = input.themeColor || '#2563EB';

  // Full Bold Header Band
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 420);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 32px ${UI_FONT_STACK}`;
  ctx.fillText('ACCEPTED HERE • INSTANT PAYMENT', width / 2, 108);

  ctx.font = `900 74px ${UI_FONT_STACK}`;
  ctx.fillText((input.shopName || 'MY SHOP').toUpperCase(), width / 2, 224, width - 160);

  ctx.fillStyle = '#DBEAFE';
  ctx.font = `700 30px ${UI_FONT_STACK}`;
  ctx.fillText(input.tagline || 'Scan & Pay with any UPI App', width / 2, 305, width - 180);

  // Payment Apps Pill Bar
  const apps = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI'];
  const pillW = 260;
  const pillGap = 32;
  const pillsStart = (width - (apps.length * pillW + (apps.length - 1) * pillGap)) / 2;
  apps.forEach((appName, idx) => {
    const px = pillsStart + idx * (pillW + pillGap);
    ctx.fillStyle = '#F8FAFC';
    drawRoundedRectPath(ctx, px, 470, pillW, 74, 18);
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = `800 28px ${UI_FONT_STACK}`;
    ctx.fillText(appName, px + pillW / 2, 517);
  });

  // Main QR Frame
  const qrBoxSize = 980;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = 620;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 36);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.stroke();

  const upiUri = buildUpiUri(
    input.upiId || 'merchant@upi',
    input.shopName || 'Merchant',
    input.fixedAmount
  );
  const qrUrl = await generateQrDataUrl(upiUri, '#0F172A', 840);
  if (qrUrl) {
    const qImg = await loadImageElement(qrUrl);
    ctx.drawImage(qImg, qrBoxX + 70, qrBoxY + 70, 840, 840);
  }

  // UPI ID Pill Badge
  ctx.fillStyle = '#EFF6FF';
  drawRoundedRectPath(ctx, 210, 1690, width - 420, 130, 24);
  ctx.fill();
  ctx.strokeStyle = '#93C5FD';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `700 26px ${UI_FONT_STACK}`;
  ctx.fillText('UPI ID', width / 2, 1738);
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 44px ${UI_FONT_STACK}`;
  ctx.fillText(input.upiId.trim() || 'yourupi@okaxis', width / 2, 1794, width - 480);

  if (input.fixedAmount && input.fixedAmount > 0) {
    ctx.fillStyle = '#16A34A';
    ctx.font = `800 38px ${UI_FONT_STACK}`;
    ctx.fillText(`Amount: ${formatInr(input.fixedAmount)}`, width / 2, 1890);
  }

  // Footer Band
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, height - 180, width, 180);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 34px ${UI_FONT_STACK}`;
  ctx.fillText('BHIM UPI  •  ZERO EXTRA CHARGES  •  THANK YOU!', width / 2, height - 80);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  7. E-SHRAM / AYUSHMAN / VOTER / RATION CARD A4 PRINT SAVER (1 TO 5 CARDS) */
/* -------------------------------------------------------------------------- */
export type GovCardType = 'eshram' | 'ayushman' | 'voter' | 'ration' | 'generic';

export interface GovCardPairInput {
  id: string;
  label: string;
  cardType: GovCardType;
  frontDataUrl: string;
  backDataUrl: string | null;
  frontCrop: NormalizedCrop;
  backCrop: NormalizedCrop;
  cleanBackground: boolean;
}

export function getDefaultGovCardCrops(cardType: GovCardType): {
  frontCrop: NormalizedCrop;
  backCrop: NormalizedCrop;
} {
  switch (cardType) {
    case 'eshram':
      return {
        frontCrop: { left: 0.06, top: 0.14, right: 0.51, bottom: 0.53 },
        backCrop: { left: 0.51, top: 0.14, right: 0.06, bottom: 0.53 },
      };
    case 'ayushman':
      return {
        frontCrop: { left: 0.07, top: 0.15, right: 0.51, bottom: 0.54 },
        backCrop: { left: 0.51, top: 0.15, right: 0.07, bottom: 0.54 },
      };
    case 'voter':
      return {
        frontCrop: { left: 0.08, top: 0.16, right: 0.51, bottom: 0.52 },
        backCrop: { left: 0.51, top: 0.16, right: 0.08, bottom: 0.52 },
      };
    case 'ration':
      return {
        frontCrop: { left: 0.04, top: 0.08, right: 0.04, bottom: 0.52 },
        backCrop: { left: 0.04, top: 0.5, right: 0.04, bottom: 0.08 },
      };
    default:
      return {
        frontCrop: { left: 0, top: 0, right: 0, bottom: 0 },
        backCrop: { left: 0, top: 0, right: 0, bottom: 0 },
      };
  }
}

export async function extractGovCardFileAsImages(
  file?: File | null,
  password?: string
): Promise<{
  frontDataUrl: string;
  backDataUrl: string | null;
}> {
  if (!file) {
    throw new Error('No card file selected. Please pick a PDF or image file.');
  }
  const safeType = (file?.type || '').toLowerCase();
  const safeName = (file?.name || '').toLowerCase();
  const isPdf = safeType === 'application/pdf' || safeName.endsWith('.pdf');
  if (!isPdf) {
    const dataUrl = await new Promise<string>((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result || ''));
      fr.onerror = () => rej(new Error('Could not read card image.'));
      fr.readAsDataURL(file);
    });
    return { frontDataUrl: dataUrl, backDataUrl: dataUrl };
  }

  const buf = new Uint8Array(await file.arrayBuffer());
  const pdf = await loadPdfJsDocument(buf, password);
  const c1 = document.createElement('canvas');
  const c2 = document.createElement('canvas');
  try {
    const p1 = await pdf.getPage(1);
    await renderPdfPageToCanvas(p1, c1, 2.8, 0, 1);
    const frontDataUrl = c1.toDataURL('image/png');

    let backDataUrl: string | null = frontDataUrl;
    if (pdf.numPages >= 2) {
      const p2 = await pdf.getPage(2);
      await renderPdfPageToCanvas(p2, c2, 2.8, 0, 1);
      backDataUrl = c2.toDataURL('image/png');
    }
    return { frontDataUrl, backDataUrl };
  } finally {
    releaseCanvasMemory(c1);
    releaseCanvasMemory(c2);
    await pdf.cleanup?.();
    await pdf.destroy?.();
  }
}

async function renderNormalizedCardCanvas(
  dataUrl: string,
  crop: NormalizedCrop,
  cleanBg: boolean
): Promise<HTMLCanvasElement> {
  const img = await loadImageElement(dataUrl);
  const left = Math.max(0, Math.min(0.85, crop.left));
  const top = Math.max(0, Math.min(0.85, crop.top));
  const right = Math.max(0, Math.min(0.85 - left, crop.right));
  const bottom = Math.max(0, Math.min(0.85 - top, crop.bottom));

  const sx = Math.round(left * img.naturalWidth);
  const sy = Math.round(top * img.naturalHeight);
  const sw = Math.max(20, Math.round((1 - left - right) * img.naturalWidth));
  const sh = Math.max(20, Math.round((1 - top - bottom) * img.naturalHeight));

  const { canvas, ctx } = createCanvas(1011, 638, '#FFFFFF');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  if (cleanBg) {
    cleanScanCanvas(canvas, 'clean-color');
  }
  return canvas;
}

export async function generateGovCardsA4PrintSheet(
  cards: GovCardPairInput[],
  showCutLines = true
): Promise<GeneratedDocOutput> {
  const list = cards.slice(0, 5);
  if (list.length === 0) {
    throw new Error('Add at least 1 card to generate an A4 print sheet.');
  }

  const { width, height } = A4_CANVAS_300DPI;
  const { canvas: sheet, ctx } = createCanvas(width, height, '#FFFFFF');
  const cardW = 1011; // Exact 85.6mm @ 300DPI
  const cardH = 638; // Exact 54mm @ 300DPI
  const colGap = 136;
  const leftX = Math.round((width - (cardW * 2 + colGap)) / 2);
  const rightX = leftX + cardW + colGap;
  const centerX = Math.round((width - cardW) / 2);

  // For up to 5 rows on 3508px: exact 638px x 5 = 3190px; spacing fits cleanly at 100% ISO scale!
  const rowGap = list.length >= 5 ? 46 : list.length === 4 ? 120 : 150;
  const totalGridH = list.length * cardH + (list.length - 1) * rowGap;
  const startY = Math.round((height - totalGridH) / 2);

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const y = startY + i * (cardH + rowGap);
    const frontCanvas = await renderNormalizedCardCanvas(
      item.frontDataUrl,
      item.frontCrop,
      item.cleanBackground
    );
    const backCanvas = item.backDataUrl
      ? await renderNormalizedCardCanvas(item.backDataUrl, item.backCrop, item.cleanBackground)
      : null;

    const fx = backCanvas ? leftX : centerX;
    ctx.drawImage(frontCanvas, fx, y, cardW, cardH);
    if (showCutLines) {
      ctx.save();
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(fx, y, cardW, cardH);
      ctx.restore();
    }

    if (backCanvas) {
      ctx.drawImage(backCanvas, rightX, y, cardW, cardH);
      if (showCutLines) {
        ctx.save();
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(rightX, y, cardW, cardH);
        ctx.restore();
      }
    }
  }

  return await canvasesToPdfOutput([sheet], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  8. VILLAGE BYAJ (सैकड़ा ब्याज), BANK EMI & EMPLOYEE SALARY SLIP           */
/* -------------------------------------------------------------------------- */
export interface VillageByajInput {
  borrowerName: string;
  lenderName: string;
  principal: number;
  monthlyRatePer100: number; // e.g. 2 means Rs 2 per 100 per month (2% monthly)
  months: number;
  extraDays: number;
  interestType: 'simple' | 'compound-yearly';
  startDate: string;
  notes: string;
}

export interface VillageByajSummary {
  principal: number;
  monthlyInterest: number;
  totalInterest: number;
  totalPayable: number;
  effectiveMonths: number;
}

export function calculateVillageByaj(input: VillageByajInput): VillageByajSummary {
  const P = Math.max(0, Number(input.principal) || 0);
  const rMonth = Math.max(0, Number(input.monthlyRatePer100) || 0) / 100;
  const effectiveMonths = Math.max(0, Number(input.months) || 0) + Math.max(0, Number(input.extraDays) || 0) / 30;
  const monthlyInterest = P * rMonth;

  let totalAmount = P;
  if (input.interestType === 'compound-yearly') {
    const fullYears = Math.floor(effectiveMonths / 12);
    const remMonths = effectiveMonths - fullYears * 12;
    for (let y = 0; y < fullYears; y++) {
      totalAmount += totalAmount * rMonth * 12;
    }
    totalAmount += totalAmount * rMonth * remMonths;
  } else {
    totalAmount = P + P * rMonth * effectiveMonths;
  }

  return {
    principal: P,
    monthlyInterest,
    totalInterest: Math.max(0, totalAmount - P),
    totalPayable: totalAmount,
    effectiveMonths,
  };
}

export async function generateVillageByajPdf(
  input: VillageByajInput
): Promise<GeneratedDocOutput> {
  const calc = calculateVillageByaj(input);
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 90;
  const cw = width - margin * 2;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, 210);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = `900 44px ${UI_FONT_STACK}`;
  ctx.fillText('ब्याज हिसाब रसीद / INTEREST STATEMENT', width / 2, 95);
  ctx.fillStyle = '#93C5FD';
  ctx.font = `600 24px ${UI_FONT_STACK}`;
  ctx.fillText(
    `Village Rate: ₹${input.monthlyRatePer100} प्रति सैकड़ा मासिक (${input.interestType === 'compound-yearly' ? 'वार्षिक चक्रवृद्धि / Compound' : 'साधारण ब्याज / Simple'})`,
    width / 2,
    152
  );

  let y = 270;
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, margin, y, cw, 160, 16);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 25px ${UI_FONT_STACK}`;
  ctx.fillText(`Borrower (लेनदार / ग्राहक): ${input.borrowerName || 'Customer Name'}`, margin + 28, y + 52);
  ctx.fillText(`Lender (देनदार / साहूकार): ${input.lenderName || 'Account Holder'}`, margin + 28, y + 96);
  ctx.fillStyle = '#475569';
  ctx.font = `600 22px ${UI_FONT_STACK}`;
  ctx.fillText(
    `Start Date: ${input.startDate || '-'}   •   Duration: ${input.months} Months ${input.extraDays} Days`,
    margin + 28,
    y + 136
  );

  y += 220;
  const rows: Array<[string, string, boolean?]> = [
    ['मूलधन / Principal Amount', formatInr(calc.principal)],
    ['मासिक ब्याज दर / Rate per ₹100 / Month', `₹${input.monthlyRatePer100} (${(input.monthlyRatePer100 * 12).toFixed(1)}% p.a.)`],
    ['अवधि / Time Period', `${input.months} Months, ${input.extraDays} Days`],
    ['मासिक ब्याज / Monthly Interest (1st Month)', formatInr(calc.monthlyInterest)],
    ['कुल ब्याज / Total Interest Earned', formatInr(calc.totalInterest), true],
    ['कुल देय राशि / TOTAL PAYABLE AMOUNT', formatInr(calc.totalPayable), true],
  ];

  rows.forEach(([label, value, highlight], idx) => {
    ctx.fillStyle = highlight ? '#EFF6FF' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    drawRoundedRectPath(ctx, margin, y, cw, 74, 12);
    ctx.fill();
    ctx.strokeStyle = highlight ? '#93C5FD' : '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1E293B';
    ctx.font = `${highlight ? '800 26px' : '600 24px'} ${UI_FONT_STACK}`;
    ctx.fillText(label, margin + 28, y + 46);

    ctx.textAlign = 'right';
    ctx.fillStyle = highlight ? '#1D4ED8' : '#0F172A';
    ctx.fillText(value, width - margin - 28, y + 46);
    y += 90;
  });

  y += 30;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = `700 24px ${UI_FONT_STACK}`;
  ctx.fillText(`Amount in Words: ${amountInWords(calc.totalPayable)}`, margin, y, cw);

  if (input.notes.trim()) {
    y += 52;
    ctx.fillStyle = '#475569';
    ctx.font = `500 22px ${UI_FONT_STACK}`;
    drawWrappedText(ctx, `Note / विवरण: ${input.notes}`, margin, y, cw, 34);
  }

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, height - 180);
  ctx.lineTo(margin + 360, height - 180);
  ctx.moveTo(width - margin - 360, height - 180);
  ctx.lineTo(width - margin, height - 180);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 23px ${UI_FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillText('Borrower Signature / हस्ताक्षर', margin + 20, height - 140);
  ctx.textAlign = 'right';
  ctx.fillText('Lender Signature / हस्ताक्षर', width - margin - 20, height - 140);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export interface EmiScheduleRow {
  month: number;
  emi: number;
  principalPart: number;
  interestPart: number;
  balance: number;
}

export function calculateBankEmi(
  principal: number,
  annualRatePct: number,
  tenureMonths: number
): {
  emi: number;
  totalInterest: number;
  totalPayment: number;
  schedule: EmiScheduleRow[];
} {
  const P = Math.max(0, principal);
  const n = Math.max(1, Math.round(tenureMonths));
  const r = Math.max(0, annualRatePct) / 12 / 100;

  const emi =
    r === 0 ? P / n : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);

  let bal = P;
  const schedule: EmiScheduleRow[] = [];
  for (let m = 1; m <= n; m++) {
    const interestPart = bal * r;
    const principalPart = Math.min(bal, emi - interestPart);
    bal = Math.max(0, bal - principalPart);
    schedule.push({
      month: m,
      emi,
      principalPart,
      interestPart,
      balance: bal,
    });
  }

  const totalPayment = emi * n;
  return {
    emi,
    totalInterest: Math.max(0, totalPayment - P),
    totalPayment,
    schedule,
  };
}

export async function generateEmiSchedulePdf(opts: {
  applicantName: string;
  loanTitle: string;
  principal: number;
  annualRatePct: number;
  tenureMonths: number;
}): Promise<GeneratedDocOutput> {
  const calc = calculateBankEmi(opts.principal, opts.annualRatePct, opts.tenureMonths);
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 84;
  const cw = width - margin * 2;

  ctx.fillStyle = '#1D4ED8';
  ctx.fillRect(0, 0, width, 185);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.font = `900 42px ${UI_FONT_STACK}`;
  ctx.fillText('BANK LOAN EMI & REPAYMENT SCHEDULE', margin, 85);
  ctx.fillStyle = '#DBEAFE';
  ctx.font = `600 24px ${UI_FONT_STACK}`;
  ctx.fillText(
    `${opts.loanTitle || 'Loan Account'} • ${opts.applicantName || 'Applicant'} • ${opts.annualRatePct}% p.a. • ${opts.tenureMonths} Months`,
    margin,
    136
  );

  // 3 Summary Cards
  const cardW = (cw - 40) / 3;
  const cards = [
    ['MONTHLY EMI', formatInr(calc.emi), '#EFF6FF', '#1D4ED8'],
    ['TOTAL INTEREST', formatInr(calc.totalInterest), '#FEF3C7', '#B45309'],
    ['TOTAL PAYMENT', formatInr(calc.totalPayment), '#ECFDF5', '#047857'],
  ] as const;

  cards.forEach(([title, val, bg, fg], idx) => {
    const cx = margin + idx * (cardW + 20);
    ctx.fillStyle = bg;
    drawRoundedRectPath(ctx, cx, 225, cardW, 130, 14);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = `800 19px ${UI_FONT_STACK}`;
    ctx.fillText(title, cx + cardW / 2, 268);
    ctx.fillStyle = fg;
    ctx.font = `900 34px ${UI_FONT_STACK}`;
    ctx.fillText(val, cx + cardW / 2, 320, cardW - 24);
  });

  // Table header
  let y = 395;
  ctx.fillStyle = '#0F172A';
  drawRoundedRectPath(ctx, margin, y, cw, 54, 10);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 21px ${UI_FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillText('MONTH', margin + 24, y + 34);
  ctx.textAlign = 'right';
  ctx.fillText('EMI', margin + 450, y + 34);
  ctx.fillText('PRINCIPAL', margin + 780, y + 34);
  ctx.fillText('INTEREST', margin + 1110, y + 34);
  ctx.fillText('BALANCE', width - margin - 24, y + 34);

  y += 58;
  const maxRows = Math.min(30, calc.schedule.length);
  for (let i = 0; i < maxRows; i++) {
    const row = calc.schedule[i];
    if (i % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(margin, y, cw, 48);
    }
    ctx.fillStyle = '#0F172A';
    ctx.font = `600 21px ${UI_FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(`Month ${row.month}`, margin + 24, y + 32);
    ctx.textAlign = 'right';
    ctx.fillText(formatInr(row.emi), margin + 450, y + 32);
    ctx.fillText(formatInr(row.principalPart), margin + 780, y + 32);
    ctx.fillText(formatInr(row.interestPart), margin + 1110, y + 32);
    ctx.fillText(formatInr(row.balance), width - margin - 24, y + 32);
    y += 48;
  }

  if (calc.schedule.length > maxRows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 20px ${UI_FONT_STACK}`;
    ctx.fillText(
      `Showing first ${maxRows} of ${calc.schedule.length} months • Final balance reaches ₹0 at Month ${calc.schedule.length}.`,
      margin,
      y + 34
    );
  }

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export interface SalarySlipInput {
  companyName: string;
  companyAddress: string;
  payMonth: string;
  employeeName: string;
  employeeId: string;
  designation: string;
  department: string;
  panOrUan: string;
  bankAccount: string;
  paidDays: number;
  basicPay: number;
  hra: number;
  conveyance: number;
  otherAllowances: number;
  pfDeduction: number;
  professionalTax: number;
  tdsOrAdvance: number;
}

export async function generateSalarySlipPdf(
  input: SalarySlipInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 84;
  const cw = width - margin * 2;

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.font = `900 44px ${UI_FONT_STACK}`;
  ctx.fillText((input.companyName || 'ACME TECHNOLOGIES PVT LTD').toUpperCase(), width / 2, 128, cw);
  ctx.fillStyle = '#475569';
  ctx.font = `500 23px ${UI_FONT_STACK}`;
  ctx.fillText(input.companyAddress || 'Business Park, India', width / 2, 170, cw);

  ctx.fillStyle = '#2563EB';
  drawRoundedRectPath(ctx, margin, 210, cw, 64, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 28px ${UI_FONT_STACK}`;
  ctx.fillText(`SALARY SLIP FOR ${(input.payMonth || 'MONTH 2026').toUpperCase()}`, width / 2, 252);

  // Employee Details Grid
  let y = 310;
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, margin, y, cw, 210, 14);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  const leftPairs = [
    ['Employee Name', input.employeeName || 'Employee'],
    ['Employee ID', input.employeeId || 'EMP-001'],
    ['Designation', input.designation || 'Executive'],
    ['Department', input.department || 'Operations'],
  ];
  const rightPairs = [
    ['PAN / UAN', input.panOrUan || 'ABCDE1234F'],
    ['Bank A/c No', input.bankAccount || 'XXXX-XXXX-1234'],
    ['Paid Days', String(input.paidDays || 30)],
    ['Pay Period', input.payMonth || 'Current Month'],
  ];

  leftPairs.forEach(([k, v], i) => {
    const ry = y + 48 + i * 44;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `700 21px ${UI_FONT_STACK}`;
    ctx.fillText(`${k}:`, margin + 26, ry);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText(v, margin + 230, ry, 460);
  });
  rightPairs.forEach(([k, v], i) => {
    const ry = y + 48 + i * 44;
    const rx = width / 2 + 30;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `700 21px ${UI_FONT_STACK}`;
    ctx.fillText(`${k}:`, rx, ry);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText(v, rx + 190, ry, 460);
  });

  // Two-column Earnings & Deductions Table
  y += 250;
  const colW = (cw - 24) / 2;
  const rightColX = margin + colW + 24;

  const drawSideHeader = (x: number, title: string, color: string) => {
    ctx.fillStyle = color;
    drawRoundedRectPath(ctx, x, y, colW, 56, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 23px ${UI_FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 22, y + 36);
    ctx.textAlign = 'right';
    ctx.fillText('AMOUNT', x + colW - 22, y + 36);
  };
  drawSideHeader(margin, 'EARNINGS', '#1D4ED8');
  drawSideHeader(rightColX, 'DEDUCTIONS', '#0F172A');

  const earnings = [
    ['Basic Salary', input.basicPay],
    ['House Rent Allowance (HRA)', input.hra],
    ['Conveyance & Medical', input.conveyance],
    ['Special / Other Allowance', input.otherAllowances],
  ];
  const deductions = [
    ['Provident Fund (EPF)', input.pfDeduction],
    ['Professional Tax', input.professionalTax],
    ['TDS / Salary Advance', input.tdsOrAdvance],
    ['Other Deductions', 0],
  ];

  const gross = earnings.reduce((s, [, v]) => s + (Number(v) || 0), 0);
  const totalDed = deductions.reduce((s, [, v]) => s + (Number(v) || 0), 0);
  const netPay = Math.max(0, gross - totalDed);

  let ry = y + 60;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(margin, ry, colW, 58);
    ctx.fillRect(rightColX, ry, colW, 58);

    ctx.fillStyle = '#0F172A';
    ctx.font = `600 22px ${UI_FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(String(earnings[i][0]), margin + 22, ry + 37);
    ctx.fillText(String(deductions[i][0]), rightColX + 22, ry + 37);
    ctx.textAlign = 'right';
    ctx.fillText(formatInr(Number(earnings[i][1]) || 0), margin + colW - 22, ry + 37);
    ctx.fillText(formatInr(Number(deductions[i][1]) || 0), rightColX + colW - 22, ry + 37);
    ry += 58;
  }

  // Gross & Total Deduction Footer Row
  ctx.fillStyle = '#EFF6FF';
  ctx.fillRect(margin, ry, colW, 60);
  ctx.fillStyle = '#FEF2F2';
  ctx.fillRect(rightColX, ry, colW, 60);

  ctx.font = `800 23px ${UI_FONT_STACK}`;
  ctx.fillStyle = '#1D4ED8';
  ctx.textAlign = 'left';
  ctx.fillText('Gross Earnings', margin + 22, ry + 38);
  ctx.textAlign = 'right';
  ctx.fillText(formatInr(gross), margin + colW - 22, ry + 38);

  ctx.fillStyle = '#B91C1C';
  ctx.textAlign = 'left';
  ctx.fillText('Total Deductions', rightColX + 22, ry + 38);
  ctx.textAlign = 'right';
  ctx.fillText(formatInr(totalDed), rightColX + colW - 22, ry + 38);

  // Net Salary Box
  const netY = ry + 100;
  ctx.fillStyle = '#ECFDF5';
  drawRoundedRectPath(ctx, margin, netY, cw, 150, 16);
  ctx.fill();
  ctx.strokeStyle = '#6EE7B7';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#065F46';
  ctx.font = `800 24px ${UI_FONT_STACK}`;
  ctx.fillText('NET SALARY PAYABLE', margin + 32, netY + 52);
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText(`In Words: ${amountInWords(netPay)}`, margin + 32, netY + 104, cw - 360);

  ctx.textAlign = 'right';
  ctx.font = `900 48px ${UI_FONT_STACK}`;
  ctx.fillText(formatInr(netPay), width - margin - 32, netY + 84);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#334155';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText('Authorized HR / Employer Signatory', width - margin, height - 110);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `500 20px ${UI_FONT_STACK}`;
  ctx.fillText('This is a computer-generated payslip from Gear95.', margin, height - 110);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  9. SCHOOL / TUITION FEE RECEIPT & STUDENT / GYM ID CARD GENERATOR         */
/* -------------------------------------------------------------------------- */
export interface FeeReceiptInput {
  instituteName: string;
  instituteSub: string;
  receiptNo: string;
  receiptDate: string;
  studentName: string;
  fatherName: string;
  classOrBatch: string;
  rollNo: string;
  tuitionFee: number;
  examOrLabFee: number;
  transportOrOtherFee: number;
  discount: number;
  paymentMode: 'UPI' | 'Cash' | 'Card' | 'Bank Transfer';
  feePeriod: string;
}

export async function generateFeeReceiptPdf(
  input: FeeReceiptInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 84;
  const cw = width - margin * 2;

  const drawReceiptCopy = (offsetY: number, copyLabel: string) => {
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3;
    ctx.strokeRect(margin, offsetY, cw, 980);

    ctx.fillStyle = '#2563EB';
    ctx.fillRect(margin, offsetY, cw, 130);

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.font = `900 36px ${UI_FONT_STACK}`;
    ctx.fillText((input.instituteName || 'SUNRISE PUBLIC SCHOOL & COACHING').toUpperCase(), margin + 28, offsetY + 58, cw - 340);
    ctx.fillStyle = '#DBEAFE';
    ctx.font = `600 21px ${UI_FONT_STACK}`;
    ctx.fillText(input.instituteSub || 'Main Campus • Fee Receipt', margin + 28, offsetY + 98, cw - 340);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 24px ${UI_FONT_STACK}`;
    ctx.fillText(copyLabel, margin + cw - 28, offsetY + 52);
    ctx.font = `700 21px ${UI_FONT_STACK}`;
    ctx.fillText(`No: ${input.receiptNo || 'FEE-101'} • ${input.receiptDate}`, margin + cw - 28, offsetY + 96);

    let y = offsetY + 180;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 23px ${UI_FONT_STACK}`;
    ctx.fillText(`Student: ${input.studentName || 'Student Name'}`, margin + 28, y);
    ctx.fillText(`S/o D/o: ${input.fatherName || 'Parent Name'}`, margin + 740, y);
    y += 44;
    ctx.fillText(`Class / Batch: ${input.classOrBatch || '10th / Foundation'}`, margin + 28, y);
    ctx.fillText(`Roll / Reg No: ${input.rollNo || '2026-01'}`, margin + 740, y);
    y += 44;
    ctx.fillText(`Fee Period: ${input.feePeriod || 'Monthly / Term Fee'}`, margin + 28, y);
    ctx.fillText(`Payment Mode: ${input.paymentMode}`, margin + 740, y);

    y += 48;
    ctx.fillStyle = '#EFF6FF';
    ctx.fillRect(margin + 28, y, cw - 56, 48);
    ctx.fillStyle = '#1D4ED8';
    ctx.font = `800 21px ${UI_FONT_STACK}`;
    ctx.fillText('FEE PARTICULARS', margin + 46, y + 32);
    ctx.textAlign = 'right';
    ctx.fillText('AMOUNT', margin + cw - 46, y + 32);

    const rows = [
      ['Tuition / Coaching Fee', input.tuitionFee],
      ['Exam / Lab / Library Fee', input.examOrLabFee],
      ['Transport / Hostel / Registration Fee', input.transportOrOtherFee],
      ...(input.discount > 0 ? [['Scholarship / Discount (-)', -input.discount]] : []),
    ];
    let fy = y + 52;
    rows.forEach(([lbl, amt]) => {
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 22px ${UI_FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(String(lbl), margin + 46, fy + 34);
      ctx.textAlign = 'right';
      ctx.fillText(formatInr(Number(amt) || 0), margin + cw - 46, fy + 34);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(margin + 28, fy + 50);
      ctx.lineTo(margin + cw - 28, fy + 50);
      ctx.stroke();
      fy += 52;
    });

    const net = Math.max(
      0,
      (Number(input.tuitionFee) || 0) +
        (Number(input.examOrLabFee) || 0) +
        (Number(input.transportOrOtherFee) || 0) -
        (Number(input.discount) || 0)
    );

    ctx.fillStyle = '#ECFDF5';
    ctx.fillRect(margin + 28, offsetY + 780, cw - 56, 66);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#065F46';
    ctx.font = `900 26px ${UI_FONT_STACK}`;
    ctx.fillText(`PAID TOTAL: ${formatInr(net)}`, margin + 46, offsetY + 822);
    ctx.textAlign = 'right';
    ctx.font = `700 20px ${UI_FONT_STACK}`;
    ctx.fillText(amountInWords(net), margin + cw - 46, offsetY + 820, 740);

    ctx.fillStyle = '#16A34A';
    ctx.font = `900 22px ${UI_FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText('STATUS: PAID / RECEIVED', margin + 28, offsetY + 920);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText('Accountant / Principal Signature', margin + cw - 28, offsetY + 920);
  };

  // Both Student Copy & Office Copy on 1 crisp A4 page!
  drawReceiptCopy(90, 'STUDENT COPY');
  ctx.save();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(60, 1168);
  ctx.lineTo(width - 60, 1168);
  ctx.stroke();
  ctx.restore();
  drawReceiptCopy(1250, 'OFFICE COPY');

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export interface StudentIdCardInput {
  organizationName: string;
  cardRoleLabel: string;
  fullName: string;
  idNumber: string;
  classOrPlan: string;
  phone: string;
  dobOrJoined: string;
  bloodGroup: string;
  address: string;
  validTill: string;
  themeColor: string;
  photoDataUrl: string | null;
}

export async function generateStudentIdCardPdf(
  input: StudentIdCardInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_300DPI;
  const { canvas: sheet, ctx: sCtx } = createCanvas(width, height, '#FFFFFF');
  // Standard CR80 / PVC ID card 85.6mm x 54mm @ 300 DPI = 1011 x 638
  const cardW = 1011;
  const cardH = 638;
  const { canvas: card, ctx } = createCanvas(cardW, cardH, '#FFFFFF');
  const accent = input.themeColor || '#2563EB';

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, cardW, 138);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 132, cardW, 8);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 38px ${UI_FONT_STACK}`;
  ctx.fillText((input.organizationName || 'NATIONAL ACADEMY & GYM').toUpperCase(), cardW / 2, 62, cardW - 60);
  ctx.fillStyle = '#DBEAFE';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText((input.cardRoleLabel || 'IDENTITY CARD').toUpperCase(), cardW / 2, 106);

  // Photo slot left
  ctx.fillStyle = '#F1F5F9';
  drawRoundedRectPath(ctx, 44, 178, 236, 290, 18);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();

  if (input.photoDataUrl) {
    const pImg = await loadImageElement(input.photoDataUrl);
    ctx.save();
    drawRoundedRectPath(ctx, 44, 178, 236, 290, 18);
    ctx.clip();
    const s = Math.max(236 / pImg.naturalWidth, 290 / pImg.naturalHeight);
    const dw = pImg.naturalWidth * s;
    const dh = pImg.naturalHeight * s;
    ctx.drawImage(pImg, 44 + (236 - dw) / 2, 178 + (290 - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText('PHOTO', 162, 330);
  }

  // Details right
  const rx = 315;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 38px ${UI_FONT_STACK}`;
  ctx.fillText(input.fullName || 'Student / Member Name', rx, 224, cardW - rx - 40);

  ctx.fillStyle = accent;
  ctx.font = `800 24px ${UI_FONT_STACK}`;
  ctx.fillText(`ID No: ${input.idNumber || 'ID-2026-01'}`, rx, 266);

  const details = [
    `Class / Plan: ${input.classOrPlan || 'Annual Member / Batch A'}`,
    `DOB / Joined: ${input.dobOrJoined || '-'}   •   Blood: ${input.bloodGroup || 'O+'}`,
    `Emergency Ph: ${input.phone || '+91 98XXXXXXXX'}`,
    `Address: ${input.address || 'City, State'}`,
  ];
  ctx.fillStyle = '#334155';
  ctx.font = `600 22px ${UI_FONT_STACK}`;
  let dy = 318;
  details.forEach((line) => {
    ctx.fillText(line, rx, dy, cardW - rx - 180);
    dy += 40;
  });

  // Verification QR code bottom-right
  const qrUrl = await generateQrDataUrl(
    `ID:${input.idNumber}|NAME:${input.fullName}|ORG:${input.organizationName}|VALID:${input.validTill}`,
    '#0F172A',
    180
  );
  if (qrUrl) {
    const qImg = await loadImageElement(qrUrl);
    ctx.drawImage(qImg, cardW - 165, 365, 130, 130);
  }

  // Bottom Validity Strip
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, cardH - 86, cardW, 86);
  ctx.fillStyle = accent;
  ctx.fillRect(0, cardH - 86, cardW, 3);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText(`Valid Till: ${input.validTill || 'Mar 2027'}`, 44, cardH - 36);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.fillText('Issuing Authority', cardW - 44, cardH - 36);

  // Arrange 4 copies cleanly on A4 (2x2 centered) ready for printing
  const gapX = 130;
  const gapY = 140;
  const sx = Math.round((width - (cardW * 2 + gapX)) / 2);
  const sy = Math.round((height - (cardH * 2 + gapY)) / 2);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      const px = sx + c * (cardW + gapX);
      const py = sy + r * (cardH + gapY);
      sCtx.drawImage(card, px, py);
      sCtx.save();
      sCtx.strokeStyle = '#94A3B8';
      sCtx.lineWidth = 2;
      sCtx.setLineDash([12, 8]);
      sCtx.strokeRect(px, py, cardW, cardH);
      sCtx.restore();
    }
  }

  const output = await canvasesToPdfOutput([sheet], 'portrait');
  const singleJpg = await canvasToBlob(card, 'image/jpeg', 0.95);
  return {
    ...output,
    jpgBlob: singleJpg,
    previewDataUrls: [card.toDataURL('image/jpeg', 0.94), ...output.previewDataUrls],
  };
}

/* -------------------------------------------------------------------------- */
/*  10. BATCH WATERMARK & STAMP (MULTI-PDF)                                   */
/* -------------------------------------------------------------------------- */
export interface BatchWatermarkConfig {
  mode: 'text' | 'stamp' | 'logo';
  text: string;
  opacity: number;
  rotationDeg: number;
  colorHex: string;
  position: 'center' | 'bottom-right' | 'top-right';
  stampPrimary: string;
  stampSecondary: string;
  stampShape: StampShape;
  logoDataUrl?: string | null;
}

export interface BatchWatermarkResult {
  files: Array<{ fileName: string; pdfBytes: Uint8Array; previewUrl: string }>;
  zipBlob: Blob;
}

function hexToPdfRgb(hex: string) {
  const clean = hex.replace('#', '').padEnd(6, '0').slice(0, 6);
  const n = parseInt(clean, 16) || 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export async function batchApplyWatermarkAndStamp(
  files: Array<{ name: string; bytes: Uint8Array }>,
  config: BatchWatermarkConfig
): Promise<BatchWatermarkResult> {
  if (files.length === 0) {
    throw new Error('Select one or more PDF files.');
  }

  let stampDataUrl = '';
  if (config.mode === 'stamp') {
    stampDataUrl = createStampPngDataUrl({
      shape: config.stampShape,
      primaryText: config.stampPrimary || 'PAID',
      secondaryText: config.stampSecondary || 'GEAR95 VERIFIED',
      includeDate: true,
      color: config.colorHex || '#16A34A',
    });
  } else if (config.mode === 'logo' && config.logoDataUrl) {
    stampDataUrl = config.logoDataUrl;
  }

  const zip = new JSZip();
  const outputs: Array<{ fileName: string; pdfBytes: Uint8Array; previewUrl: string }> = [];

  for (const f of files) {
    const doc = await PDFDocument.load(f.bytes, { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);

    let embeddedImg = null;
    if (stampDataUrl) {
      try {
        if (stampDataUrl.startsWith('data:image/png')) {
          embeddedImg = await doc.embedPng(await fetch(stampDataUrl).then((r) => r.arrayBuffer()));
        } else {
          embeddedImg = await doc.embedJpg(await fetch(stampDataUrl).then((r) => r.arrayBuffer()));
        }
      } catch {
        // fallback rasterize to png
        const imgEl = await loadImageElement(stampDataUrl);
        const { canvas: tmp, ctx: tCtx } = createCanvas(imgEl.naturalWidth || 300, imgEl.naturalHeight || 160, '');
        tCtx.clearRect(0, 0, tmp.width, tmp.height);
        tCtx.drawImage(imgEl, 0, 0);
        const pngUrl = tmp.toDataURL('image/png');
        embeddedImg = await doc.embedPng(await fetch(pngUrl).then((r) => r.arrayBuffer()));
      }
    }

    const pages = doc.getPages();
    const safeText = (config.text || 'CONFIDENTIAL').replace(/[^\x20-\x7E]/g, '?');
    const col = hexToPdfRgb(config.colorHex || '#2563EB');

    for (const pg of pages) {
      const box = pg.getCropBox() || pg.getMediaBox();
      if (config.mode === 'text') {
        const fontSize = Math.max(24, Math.min(64, box.width * 0.085));
        const textW = font.widthOfTextAtSize(safeText, fontSize);
        const tx =
          config.position === 'center'
            ? box.x + (box.width - textW * Math.cos((config.rotationDeg * Math.PI) / 180)) / 2
            : config.position === 'bottom-right'
              ? box.x + box.width - textW - 32
              : box.x + box.width - textW - 32;
        const ty =
          config.position === 'center'
            ? box.y + box.height / 2
            : config.position === 'bottom-right'
              ? box.y + 42
              : box.y + box.height - 56;

        pg.drawText(safeText, {
          x: tx,
          y: ty,
          size: fontSize,
          font,
          color: col,
          opacity: Math.max(0.1, Math.min(1, config.opacity)),
          rotate: config.position === 'center' ? degrees(config.rotationDeg) : degrees(0),
        });
      } else if (embeddedImg) {
        const targetW = Math.min(box.width * 0.34, 185);
        const targetH = (targetW * embeddedImg.height) / Math.max(1, embeddedImg.width);
        const ix =
          config.position === 'center'
            ? box.x + (box.width - targetW) / 2
            : box.x + box.width - targetW - 28;
        const iy =
          config.position === 'center'
            ? box.y + (box.height - targetH) / 2
            : config.position === 'bottom-right'
              ? box.y + 28
              : box.y + box.height - targetH - 28;

        pg.drawImage(embeddedImg, {
          x: ix,
          y: iy,
          width: targetW,
          height: targetH,
          opacity: Math.max(0.15, Math.min(1, config.opacity)),
          rotate: degrees(config.rotationDeg),
        });
      }
    }

    const pdfBytes = await doc.save({ useObjectStreams: true });
    const outName = f.name.replace(/\.pdf$/i, '') + '-stamped.pdf';
    zip.file(outName, pdfBytes);

    let previewUrl = '';
    try {
      const pdfJs = await loadPdfJsDocument(pdfBytes);
      const firstPage = await pdfJs.getPage(1);
      const pv = document.createElement('canvas');
      await renderPdfPageToCanvas(firstPage, pv, 1.3);
      previewUrl = pv.toDataURL('image/jpeg', 0.88);
    } catch {
      // optional preview
    }

    outputs.push({ fileName: outName, pdfBytes, previewUrl });
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return { files: outputs, zipBlob };
}
