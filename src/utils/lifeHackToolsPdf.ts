import { PDFDocument, PageSizes, StandardFonts, rgb } from 'pdf-lib';
import {
  A4_CANVAS_300DPI,
  UI_FONT_STACK,
  canvasToBlob,
  canvasesToPdfOutput,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  loadImageElement,
  releaseCanvasMemory,
  type GeneratedDocOutput,
} from './pdfCanvasCore';

function isWinAnsiSafe(text: string): boolean {
  return !/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/.test(text);
}

/* -------------------------------------------------------------------------- */
/*  1. EASY-READ TRAIN JOURNEY TICKET CARD (SENIOR-FRIENDLY + IRCTC PARSER)    */
/* -------------------------------------------------------------------------- */
export interface TrainJourneyInput {
  passengerNames: string;
  pnrNumber: string;
  trainNoName: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  fromStation: string;
  toStation: string;
  coach: string;
  seatBerth: string;
  platform: string;
  boardingPoint: string;
  screenshotDataUrl?: string | null;
}

export function parseTrainSmsText(raw: string): Partial<TrainJourneyInput> {
  const txt = raw.replace(/\s+/g, ' ').trim();
  if (!txt) return {};
  const res: Partial<TrainJourneyInput> = {};

  const pnrMatch = txt.match(/PNR[:\s-]*(\d{10})/i) || txt.match(/\b(\d{10})\b/);
  if (pnrMatch) res.pnrNumber = pnrMatch[1];

  const trainMatch =
    txt.match(/Train(?:\s*No\.?)?[:\s-]*(\d{5}(?:\s*[-/]?\s*[A-Za-z\s]{3,28})?)/i) ||
    txt.match(/\b(\d{5})\b/);
  if (trainMatch) res.trainNoName = trainMatch[1].trim();

  const dateMatch = txt.match(
    /(?:DOJ|Date|On)[:\s-]*(\d{1,2}[-/][A-Za-z0-9]{2,3}[-/]\d{2,4}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/i
  );
  if (dateMatch) res.journeyDate = dateMatch[1];

  const timeMatch = txt.match(/(?:Dep|Time|Sch\s*Dep)[:\s-]*(\d{1,2}:\d{2}(?:\s*[AP]M)?)/i);
  if (timeMatch) res.departureTime = timeMatch[1];

  const coachBerthMatch = txt.match(/\b([A-Z]{1,2}\d{1,2}|S\d{1,2}|B\d{1,2}|A\d{1,2}|HA1)\s*[,/\s-]\s*(\d{1,3})\b/);
  if (coachBerthMatch) {
    res.coach = coachBerthMatch[1].toUpperCase();
    res.seatBerth = coachBerthMatch[2];
  } else {
    const coachOnly = txt.match(/Coach[:\s-]*([A-Z0-9]{1,4})/i);
    if (coachOnly) res.coach = coachOnly[1].toUpperCase();
    const seatOnly = txt.match(/(?:Seat|Berth)[:\s-]*([A-Z0-9/\s-]{1,12})/i);
    if (seatOnly) res.seatBerth = seatOnly[1].trim();
  }

  const routeMatch = txt.match(/\b([A-Z]{2,5})\s*(?:to|->|-)\s*([A-Z]{2,5})\b/);
  if (routeMatch) {
    res.fromStation = routeMatch[1];
    res.toStation = routeMatch[2];
  }

  const pfMatch = txt.match(/(?:Platform|PF)[:\s#-]*(\d{1,2})/i);
  if (pfMatch) res.platform = pfMatch[1];

  return res;
}

export async function generateTrainJourneyCardPdf(
  input: TrainJourneyInput
): Promise<GeneratedDocOutput> {
  // 300 DPI A4 canvas (2480 x 3508)
  const { width, height } = A4_CANVAS_300DPI;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 110;
  const cw = width - margin * 2;

  // Bold Navy/Royal Header
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, 360);
  ctx.fillStyle = '#2563EB';
  ctx.fillRect(0, 344, width, 16);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#93C5FD';
  ctx.font = `800 32px ${UI_FONT_STACK}`;
  ctx.fillText('EASY-READ TRAIN JOURNEY TICKET CARD', margin, 115);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 64px ${UI_FONT_STACK}`;
  ctx.fillText(input.trainNoName || 'TRAIN EXPRESS', margin, 212, cw - 420);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `700 34px ${UI_FONT_STACK}`;
  ctx.fillText(
    `PNR: ${input.pnrNumber || '—'}   •   Date: ${input.journeyDate || '—'}`,
    margin,
    290,
    cw
  );

  // Huge Coach / Seat / Platform Highlight Cards
  const cardTop = 430;
  const cardH = 380;
  const gap = 36;
  const boxW = (cw - gap * 2) / 3;
  const highlights = [
    { label: 'COACH / BOGIE', val: input.coach || '—', bg: '#EFF6FF', border: '#2563EB', fg: '#1D4ED8' },
    { label: 'SEAT / BERTH', val: input.seatBerth || '—', bg: '#ECFDF5', border: '#059669', fg: '#047857' },
    { label: 'PLATFORM NO.', val: input.platform ? `PF ${input.platform}` : 'Check Board', bg: '#FFFBEB', border: '#D97706', fg: '#B45309' },
  ];

  highlights.forEach((h, i) => {
    const x = margin + i * (boxW + gap);
    ctx.fillStyle = h.bg;
    drawRoundedRectPath(ctx, x, cardTop, boxW, cardH, 32);
    ctx.fill();
    ctx.strokeStyle = h.border;
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = `800 30px ${UI_FONT_STACK}`;
    ctx.fillText(h.label, x + boxW / 2, cardTop + 92);

    ctx.fillStyle = h.fg;
    ctx.font = `900 94px ${UI_FONT_STACK}`;
    ctx.fillText(h.val, x + boxW / 2, cardTop + 265, boxW - 40);
  });

  // Route & Timing Block
  const routeY = 875;
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, margin, routeY, cw, 390, 32);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `800 28px ${UI_FONT_STACK}`;
  ctx.fillText('FROM STATION & DEPARTURE', margin + 52, routeY + 78);
  ctx.textAlign = 'right';
  ctx.fillText('TO STATION & ARRIVAL', margin + cw - 52, routeY + 78);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 58px ${UI_FONT_STACK}`;
  ctx.fillText(input.fromStation || 'ORIGIN', margin + 52, routeY + 170, cw / 2 - 80);

  ctx.fillStyle = '#2563EB';
  ctx.font = `900 54px ${UI_FONT_STACK}`;
  ctx.fillText(input.departureTime || '—', margin + 52, routeY + 262);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#2563EB';
  ctx.font = `900 68px ${UI_FONT_STACK}`;
  ctx.fillText('→', width / 2, routeY + 205);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 58px ${UI_FONT_STACK}`;
  ctx.fillText(input.toStation || 'DESTINATION', margin + cw - 52, routeY + 170, cw / 2 - 80);

  ctx.fillStyle = '#059669';
  ctx.font = `900 54px ${UI_FONT_STACK}`;
  ctx.fillText(input.arrivalTime || '—', margin + cw - 52, routeY + 262);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = `700 32px ${UI_FONT_STACK}`;
  ctx.fillText(
    `Boarding: ${input.boardingPoint || input.fromStation || '—'}   •   Passenger(s): ${input.passengerNames || '—'}`,
    margin + 52,
    routeY + 344,
    cw - 104
  );

  // Optional screenshot or large emergency note below
  if (input.screenshotDataUrl) {
    try {
      const shotImg = await loadImageElement(input.screenshotDataUrl);
      const boxY = 1330;
      const boxH = height - boxY - 170;
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRectPath(ctx, margin, boxY, cw, boxH, 28);
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.stroke();

      const scale = Math.min((cw - 40) / shotImg.naturalWidth, (boxH - 40) / shotImg.naturalHeight);
      const dw = shotImg.naturalWidth * scale;
      const dh = shotImg.naturalHeight * scale;
      ctx.drawImage(shotImg, margin + (cw - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);
    } catch {
      // ignore screenshot draw failure
    }
  } else {
    ctx.fillStyle = '#EFF6FF';
    drawRoundedRectPath(ctx, margin, 1340, cw, 280, 28);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1E3A8A';
    ctx.font = `800 38px ${UI_FONT_STACK}`;
    ctx.fillText('TRAVEL CHECKLIST FOR EASY BOARDING:', margin + 48, 1425);
    ctx.fillStyle = '#1E293B';
    ctx.font = `600 32px ${UI_FONT_STACK}`;
    ctx.fillText(
      '• Reach station 30 mins early   • Keep original Aadhaar / Photo ID ready   • Confirm Platform on station display',
      margin + 48,
      1505,
      cw - 96
    );
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 26px ${UI_FONT_STACK}`;
  ctx.fillText('Safe Travels! Large-Print Ticket Card generated offline by Gear95', width / 2, height - 70);

  // If no screenshot and all strings are WinAnsi-safe, also produce a pure pdf-lib Vector PDF alongside crisp 300-DPI previews!
  const previewUrl = canvas.toDataURL('image/png');
  const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.96);

  if (
    !input.screenshotDataUrl &&
    isWinAnsiSafe(
      `${input.trainNoName}${input.pnrNumber}${input.fromStation}${input.toStation}${input.passengerNames}${input.coach}${input.seatBerth}`
    )
  ) {
    releaseCanvasMemory(canvas);
    const pdfDoc = await PDFDocument.create();
    const helv = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const helvBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pg = pdfDoc.addPage(PageSizes.A4);
    const pw = pg.getWidth();
    const ph = pg.getHeight();
    const m = 28;

    pg.drawRectangle({ x: 0, y: ph - 96, width: pw, height: 96, color: rgb(0.06, 0.09, 0.16) });
    pg.drawRectangle({ x: 0, y: ph - 100, width: pw, height: 4, color: rgb(0.145, 0.388, 0.922) });
    pg.drawText('EASY-READ TRAIN JOURNEY TICKET CARD', {
      x: m,
      y: ph - 28,
      size: 9.5,
      font: helvBold,
      color: rgb(0.58, 0.77, 0.99),
    });
    pg.drawText((input.trainNoName || 'TRAIN EXPRESS').slice(0, 44), {
      x: m,
      y: ph - 55,
      size: 18,
      font: helvBold,
      color: rgb(1, 1, 1),
    });
    pg.drawText(`PNR: ${input.pnrNumber || '-'}   |   Date: ${input.journeyDate || '-'}`, {
      x: m,
      y: ph - 80,
      size: 11,
      font: helvBold,
      color: rgb(0.8, 0.85, 0.92),
    });

    const boxWidth = (pw - m * 2 - 20) / 3;
    const cards = [
      { l: 'COACH / BOGIE', v: input.coach || '-', border: rgb(0.145, 0.388, 0.922), bg: rgb(0.94, 0.96, 1) },
      { l: 'SEAT / BERTH', v: input.seatBerth || '-', border: rgb(0.02, 0.59, 0.41), bg: rgb(0.93, 0.99, 0.96) },
      { l: 'PLATFORM', v: input.platform ? `PF ${input.platform}` : 'Check', border: rgb(0.85, 0.47, 0.02), bg: rgb(1, 0.98, 0.92) },
    ];
    cards.forEach((c, idx) => {
      const x = m + idx * (boxWidth + 10);
      const y = ph - 220;
      pg.drawRectangle({ x, y, width: boxWidth, height: 96, color: c.bg, borderColor: c.border, borderWidth: 2 });
      pg.drawText(c.l, { x: x + 14, y: y + 72, size: 8.5, font: helvBold, color: rgb(0.28, 0.33, 0.41) });
      pg.drawText(c.v.slice(0, 12), { x: x + 14, y: y + 26, size: 24, font: helvBold, color: c.border });
    });

    pg.drawRectangle({
      x: m,
      y: ph - 348,
      width: pw - m * 2,
      height: 108,
      color: rgb(0.97, 0.98, 0.99),
      borderColor: rgb(0.8, 0.84, 0.88),
      borderWidth: 1,
    });
    pg.drawText(`FROM: ${input.fromStation || '-'}   (${input.departureTime || '-'})`, {
      x: m + 16,
      y: ph - 275,
      size: 14,
      font: helvBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    pg.drawText(`TO: ${input.toStation || '-'}   (${input.arrivalTime || '-'})`, {
      x: m + 16,
      y: ph - 302,
      size: 14,
      font: helvBold,
      color: rgb(0.02, 0.59, 0.41),
    });
    pg.drawText(
      `Boarding: ${input.boardingPoint || input.fromStation || '-'}   |   Passenger(s): ${input.passengerNames || '-'}`,
      { x: m + 16, y: ph - 330, size: 10, font: helv, color: rgb(0.2, 0.25, 0.33) }
    );

    pg.drawText('Large-Print Vector Ticket Card • Gear95 Offline', {
      x: m,
      y: 28,
      size: 8.5,
      font: helv,
      color: rgb(0.4, 0.45, 0.55),
    });

    const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
    const copy = new Uint8Array(pdfBytes.length);
    copy.set(pdfBytes);
    return {
      pdfBytes,
      blob: new Blob([copy.buffer], { type: 'application/pdf' }),
      previewDataUrls: [previewUrl],
      jpgBlob,
    };
  }

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  2. 1-CLICK WHATSAPP FULL-DP FIT (NO-CROP SQUARE 1080x1080)                */
/* -------------------------------------------------------------------------- */
export type DpFrameMode = 'blur' | 'white' | 'royal' | 'gold' | 'midnight' | 'custom';

export async function generateWhatsappDpFit(opts: {
  sourceDataUrl: string;
  frameMode: DpFrameMode;
  customBgHex?: string;
  paddingPct: number; // 0..18
  roundedCorners: boolean;
}): Promise<{
  previewDataUrl: string;
  pngBlob: Blob;
  jpgBlob: Blob;
  pdfBytes: Uint8Array;
}> {
  const size = 1080;
  const img = await loadImageElement(opts.sourceDataUrl);
  const { canvas, ctx } = createCanvas(size, size, '#FFFFFF');

  if (opts.frameMode === 'blur') {
    const coverScale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const bw = img.naturalWidth * coverScale;
    const bh = img.naturalHeight * coverScale;
    ctx.save();
    if ('filter' in ctx) {
      ctx.filter = 'blur(26px) brightness(0.9)';
    }
    ctx.drawImage(img, (size - bw) / 2, (size - bh) / 2, bw, bh);
    ctx.restore();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.fillRect(0, 0, size, size);
  } else if (opts.frameMode === 'royal') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#1E3A8A');
    grad.addColorStop(0.5, '#2563EB');
    grad.addColorStop(1, '#4F46E5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else if (opts.frameMode === 'gold') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#FFFBEB');
    grad.addColorStop(1, '#FDE68A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else if (opts.frameMode === 'midnight') {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, size, size);
  } else {
    ctx.fillStyle = opts.frameMode === 'custom' && opts.customBgHex ? opts.customBgHex : '#FFFFFF';
    ctx.fillRect(0, 0, size, size);
  }

  const pad = Math.round((Math.max(0, Math.min(20, opts.paddingPct)) / 100) * size);
  const avail = size - pad * 2;
  const containScale = Math.min(avail / img.naturalWidth, avail / img.naturalHeight);
  const dw = img.naturalWidth * containScale;
  const dh = img.naturalHeight * containScale;
  const dx = (size - dw) / 2;
  const dy = (size - dh) / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;
  if (opts.roundedCorners) {
    drawRoundedRectPath(ctx, dx, dy, dw, dh, 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  const previewDataUrl = canvas.toDataURL('image/jpeg', 0.95);
  const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
  const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.96);
  releaseCanvasMemory(canvas);

  const pdfDoc = await PDFDocument.create();
  const emb = await pdfDoc.embedPng(await pngBlob.arrayBuffer());
  const pg = pdfDoc.addPage([540, 540]);
  pg.drawImage(emb, { x: 0, y: 0, width: 540, height: 540 });
  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });

  return { previewDataUrl, pngBlob, jpgBlob, pdfBytes };
}

/* -------------------------------------------------------------------------- */
/*  3. VISUAL DAILY MEDICINE CHART FOR SENIORS (SUN / NOON / MOON PDF)        */
/* -------------------------------------------------------------------------- */
export interface MedicineScheduleEntry {
  id: string;
  name: string;
  dosage: string;
  morning: boolean;
  afternoon: boolean;
  night: boolean;
  mealTiming: 'After Meal' | 'Before Meal' | 'Empty Stomach' | 'Bedtime';
  notes: string;
}

function drawSunIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, r * 0.16);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r * 0.65, cy + Math.sin(ang) * r * 0.65);
    ctx.lineTo(cx + Math.cos(ang) * r * 0.95, cy + Math.sin(ang) * r * 0.95);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMoonIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx + r * 0.34, cy - r * 0.18, r * 0.58, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export async function generateSeniorMedicineChartPdf(opts: {
  patientName: string;
  doctorClinic: string;
  dateText: string;
  language: 'en' | 'hi';
  medicines: MedicineScheduleEntry[];
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_300DPI;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 100;
  const cw = width - margin * 2;
  const isHi = opts.language === 'hi';

  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 0, width, 300);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#CCFBF1';
  ctx.font = `800 30px ${UI_FONT_STACK}`;
  ctx.fillText(
    isHi ? 'दैनिक दवाई चार्ट (वरिष्ठ नागरिकों के लिए सरल चार्ट)' : 'DAILY MEDICINE SCHEDULE CHART (LARGE PRINT)',
    margin,
    98
  );
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 58px ${UI_FONT_STACK}`;
  ctx.fillText(opts.patientName || 'Patient Name', margin, 185, cw - 300);
  ctx.font = `600 30px ${UI_FONT_STACK}`;
  ctx.fillText(
    `${opts.doctorClinic || 'Doctor / Clinic'}   •   Date: ${opts.dateText || '-'}`,
    margin,
    248,
    cw
  );

  // Table header
  const topY = 350;
  const medColW = 860;
  const slotColW = 310;
  const mealColW = cw - medColW - slotColW * 3;

  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(margin, topY, cw, 145);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 3;
  ctx.strokeRect(margin, topY, cw, 145);

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'left';
  ctx.font = `800 32px ${UI_FONT_STACK}`;
  ctx.fillText(isHi ? 'दवाई का नाम व मात्रा' : 'MEDICINE & DOSE', margin + 28, topY + 86);

  const slotTitles = [
    { label: isHi ? 'सुबह' : 'MORNING', type: 'sun', color: '#D97706' },
    { label: isHi ? 'दोपहर' : 'AFTERNOON', type: 'noon', color: '#EA580C' },
    { label: isHi ? 'रात' : 'NIGHT', type: 'moon', color: '#4338CA' },
  ];
  slotTitles.forEach((s, idx) => {
    const cx = margin + medColW + idx * slotColW + slotColW / 2;
    if (s.type === 'moon') {
      drawMoonIcon(ctx, cx, topY + 48, 30, s.color);
    } else {
      drawSunIcon(ctx, cx, topY + 48, s.type === 'sun' ? 28 : 32, s.color);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 26px ${UI_FONT_STACK}`;
    ctx.fillText(s.label, cx, topY + 118);
  });

  ctx.fillText(isHi ? 'कब लें' : 'MEAL TIMING', margin + cw - mealColW / 2, topY + 86);

  // Medicine rows
  let y = topY + 145;
  const rows = opts.medicines.slice(0, 10);
  const rowH = Math.min(260, Math.floor((height - y - 160) / Math.max(1, rows.length)));

  rows.forEach((m, rIdx) => {
    ctx.fillStyle = rIdx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(margin, y, cw, rowH);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(margin, y, cw, rowH);

    // Vertical grid dividers
    [
      margin + medColW,
      margin + medColW + slotColW,
      margin + medColW + slotColW * 2,
      margin + medColW + slotColW * 3,
    ].forEach((vx) => {
      ctx.beginPath();
      ctx.moveTo(vx, y);
      ctx.lineTo(vx, y + rowH);
      ctx.stroke();
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = `900 38px ${UI_FONT_STACK}`;
    ctx.fillText(m.name || `Medicine #${rIdx + 1}`, margin + 28, y + rowH * 0.42, medColW - 56);

    ctx.fillStyle = '#0F766E';
    ctx.font = `700 29px ${UI_FONT_STACK}`;
    ctx.fillText(
      `Dose: ${m.dosage || '1 Tablet'}${m.notes ? `  •  ${m.notes}` : ''}`,
      margin + 28,
      y + rowH * 0.72,
      medColW - 56
    );

    const flags = [m.morning, m.afternoon, m.night];
    flags.forEach((active, fIdx) => {
      const cx = margin + medColW + fIdx * slotColW + slotColW / 2;
      const cy = y + rowH / 2;
      if (active) {
        ctx.fillStyle = fIdx === 2 ? '#EEF2FF' : '#FEF3C7';
        ctx.beginPath();
        ctx.arc(cx, cy, 52, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = fIdx === 2 ? '#4338CA' : '#D97706';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = fIdx === 2 ? '#3730A3' : '#B45309';
        ctx.font = `900 50px ${UI_FONT_STACK}`;
        ctx.fillText('✓', cx, cy + 18);
      } else {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#CBD5E1';
        ctx.font = `700 44px ${UI_FONT_STACK}`;
        ctx.fillText('—', cx, cy + 14);
      }
    });

    const mealBg =
      m.mealTiming === 'Before Meal' || m.mealTiming === 'Empty Stomach' ? '#FEF2F2' : '#ECFDF5';
    const mealFg =
      m.mealTiming === 'Before Meal' || m.mealTiming === 'Empty Stomach' ? '#B91C1C' : '#047857';
    const pillX = margin + cw - mealColW + 24;
    const pillW = mealColW - 48;
    const pillY = y + rowH / 2 - 42;
    ctx.fillStyle = mealBg;
    drawRoundedRectPath(ctx, pillX, pillY, pillW, 84, 18);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = mealFg;
    ctx.font = `800 28px ${UI_FONT_STACK}`;
    const labelMap: Record<MedicineScheduleEntry['mealTiming'], string> = isHi
      ? {
          'After Meal': 'खाने के बाद',
          'Before Meal': 'खाने से पहले',
          'Empty Stomach': 'खाली पेट',
          Bedtime: 'सोते समय',
        }
      : {
          'After Meal': 'After Meal',
          'Before Meal': 'Before Meal',
          'Empty Stomach': 'Empty Stomach',
          Bedtime: 'At Bedtime',
        };
    ctx.fillText(labelMap[m.mealTiming], pillX + pillW / 2, pillY + 52, pillW - 16);

    y += rowH;
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 26px ${UI_FONT_STACK}`;
  drawWrappedText(
    ctx,
    'Always verify dosage with your doctor or prescription slip. Generated offline by Gear95.',
    margin,
    height - 84,
    cw,
    36
  );

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  4. 1-CLICK TRANSPARENT INK SIGNATURE & LOGO MAKER (ALPHA PNG)             */
/* -------------------------------------------------------------------------- */
export type TransparentInkColor = 'original' | 'pure-black' | 'royal-blue' | 'crimson-stamp';

export async function generateTransparentInkPng(opts: {
  sourceDataUrl: string;
  inkColor: TransparentInkColor;
  thresholdPct: number; // 10..90 (paper sensitivity)
  contrastBoost: number; // 10..90
}): Promise<{
  pngDataUrl: string;
  pngBlob: Blob;
  width: number;
  height: number;
}> {
  const img = await loadImageElement(opts.sourceDataUrl);
  const maxDim = 2200;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(16, Math.round(img.naturalWidth * scale));
  const h = Math.max(16, Math.round(img.naturalHeight * scale));

  const { canvas, ctx } = createCanvas(w, h, '');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Estimate dominant bright paper luminance (90th percentile of bright samples)
  const samples: number[] = [];
  const step = Math.max(4, Math.floor((w * h) / 4000) * 4);
  for (let i = 0; i < d.length; i += step) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    samples.push(lum);
  }
  samples.sort((a, b) => a - b);
  const paperLum = samples[Math.floor(samples.length * 0.85)] || 235;

  const sensRatio = Math.max(0.15, Math.min(0.85, opts.thresholdPct / 100));
  const paperCutoff = Math.max(95, Math.min(242, paperLum - (1 - sensRatio) * 85));
  const softFeather = 28;
  const contrastFactor = 1 + (opts.contrastBoost / 100) * 1.1;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) {
      d[i + 3] = 0;
      continue;
    }
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);

    // Keep colored ink strokes even if relatively light (e.g. blue ballpoint / red stamp)
    const effectiveLum = lum - chroma * 0.45;
    if (effectiveLum >= paperCutoff) {
      d[i + 3] = 0;
      continue;
    }

    const alphaRatio = Math.min(
      1,
      Math.max(0, ((paperCutoff - effectiveLum) / softFeather) * contrastFactor)
    );
    d[i + 3] = Math.round(Math.min(255, d[i + 3] * alphaRatio));

    if (opts.inkColor === 'pure-black') {
      d[i] = 12;
      d[i + 1] = 18;
      d[i + 2] = 32;
    } else if (opts.inkColor === 'royal-blue') {
      d[i] = 24;
      d[i + 1] = 68;
      d[i + 2] = 198;
    } else if (opts.inkColor === 'crimson-stamp') {
      d[i] = 185;
      d[i + 1] = 28;
      d[i + 2] = 28;
    } else {
      // Gently deepen original ink color
      d[i] = Math.max(0, Math.min(255, Math.round(r * 0.88)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(g * 0.88)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(b * 0.88)));
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const pngDataUrl = canvas.toDataURL('image/png');
  const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
  releaseCanvasMemory(canvas);

  return { pngDataUrl, pngBlob, width: w, height: h };
}
