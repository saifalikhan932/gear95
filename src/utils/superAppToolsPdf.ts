import {
  A4_CANVAS_LANDSCAPE,
  A4_CANVAS_PORTRAIT,
  UI_FONT_STACK,
  canvasesToPdfOutput,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  formatInr,
  generateQrDataUrl,
  releaseCanvasMemory,
  type GeneratedDocOutput,
} from './pdfCanvasCore';
import { yieldToUiThread } from './safeImageRuntime';

/* -------------------------------------------------------------------------- */
/*  1. 75% ATTENDANCE PREDICTOR STATUS CARD & REPORT PDF                      */
/* -------------------------------------------------------------------------- */
export interface AttendanceSubjectRow {
  subject: string;
  attended: number;
  total: number;
}

export interface AttendancePdfInput {
  studentName: string;
  collegeOrCourse: string;
  targetPct: number;
  overallAttended: number;
  overallTotal: number;
  subjects: AttendanceSubjectRow[];
}

export async function generateAttendanceStatusPdf(
  input: AttendancePdfInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#F8FAFC');

  // Top Banner Card
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, 240);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.font = `800 44px ${UI_FONT_STACK}`;
  ctx.fillText('ATTENDANCE TRACKER & BUNK PLANNER', 86, 108);
  ctx.fillStyle = '#93C5FD';
  ctx.font = `600 24px ${UI_FONT_STACK}`;
  ctx.fillText(
    `${input.studentName || 'Student'} • ${input.collegeOrCourse || 'Semester Overview'}`,
    86,
    158
  );
  ctx.fillStyle = '#CBD5E1';
  ctx.font = `600 20px ${UI_FONT_STACK}`;
  ctx.fillText(`Target Requirement: ${input.targetPct}% • Generated Offline by Gear95`, 86, 198);

  const curPct =
    input.overallTotal > 0 ? (input.overallAttended / input.overallTotal) * 100 : 0;
  const targetFrac = Math.max(0.01, Math.min(0.99, input.targetPct / 100));
  const safeBunks =
    curPct >= input.targetPct
      ? Math.max(0, Math.floor(input.overallAttended / targetFrac - input.overallTotal))
      : 0;
  const classesNeeded =
    curPct < input.targetPct
      ? Math.max(
          0,
          Math.ceil(
            (targetFrac * input.overallTotal - input.overallAttended) /
              Math.max(0.01, 1 - targetFrac)
          )
        )
      : 0;

  // Big Status KPI Card
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, 86, 280, width - 172, 360, 28);
  ctx.fill();
  ctx.strokeStyle = curPct >= input.targetPct ? '#10B981' : '#EF4444';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = curPct >= input.targetPct ? '#059669' : '#DC2626';
  ctx.font = `900 104px ${UI_FONT_STACK}`;
  ctx.fillText(`${curPct.toFixed(1)}%`, 132, 425);

  ctx.fillStyle = '#334155';
  ctx.font = `700 28px ${UI_FONT_STACK}`;
  ctx.fillText(`Attended: ${input.overallAttended} / ${input.overallTotal} classes`, 132, 482);

  ctx.fillStyle = curPct >= input.targetPct ? '#065F46' : '#991B1B';
  ctx.font = `800 32px ${UI_FONT_STACK}`;
  ctx.fillText(
    curPct >= input.targetPct
      ? `Safe Zone: You can bunk up to ${safeBunks} next class(es)!`
      : `Action Needed: Attend ${classesNeeded} consecutive class(es) for ${input.targetPct}%!`,
    132,
    562
  );

  // Subject Breakdown Table
  let y = 700;
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 28px ${UI_FONT_STACK}`;
  ctx.fillText('Subject-Wise Attendance Breakdown', 86, y);
  y += 30;

  ctx.fillStyle = '#2563EB';
  ctx.fillRect(86, y, width - 172, 58);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 21px ${UI_FONT_STACK}`;
  ctx.fillText('SUBJECT', 110, y + 37);
  ctx.fillText('ATTENDED / TOTAL', 780, y + 37);
  ctx.fillText('PERCENT', 1140, y + 37);
  ctx.fillText('STATUS', 1330, y + 37);
  y += 58;

  for (let i = 0; i < input.subjects.slice(0, 14).length; i++) {
    const s = input.subjects[i];
    const pct = s.total > 0 ? (s.attended / s.total) * 100 : 0;
    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F1F5F9';
    ctx.fillRect(86, y, width - 172, 62);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(86, y, width - 172, 62);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText((s.subject || `Subject ${i + 1}`).slice(0, 34), 110, y + 39);
    ctx.fillText(`${s.attended} / ${s.total}`, 815, y + 39);

    ctx.fillStyle = pct >= input.targetPct ? '#059669' : '#DC2626';
    ctx.font = `800 22px ${UI_FONT_STACK}`;
    ctx.fillText(`${pct.toFixed(1)}%`, 1145, y + 39);
    ctx.fillText(pct >= input.targetPct ? 'SAFE' : 'LOW', 1340, y + 39);
    y += 62;
  }

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  2. CGPA CONVERTER & STUDY TIMETABLE PDF                                   */
/* -------------------------------------------------------------------------- */
export interface CgpaPdfInput {
  studentName: string;
  formulaLabel: string;
  cgpa: number;
  percentage: number;
  semesters: Array<{ label: string; sgpa: number; credits: number }>;
}

export async function generateCgpaReportPdf(input: CgpaPdfInput): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');

  ctx.strokeStyle = '#2563EB';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  ctx.fillStyle = '#1E3A8A';
  ctx.fillRect(68, 68, width - 136, 175);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 42px ${UI_FONT_STACK}`;
  ctx.fillText('CGPA / SGPA TO PERCENTAGE REPORT', 105, 145);
  ctx.font = `600 22px ${UI_FONT_STACK}`;
  ctx.fillStyle = '#DBEAFE';
  ctx.fillText(
    `${input.studentName || 'Student'} • Rule: ${input.formulaLabel}`,
    105,
    198
  );

  ctx.fillStyle = '#EFF6FF';
  drawRoundedRectPath(ctx, 88, 285, width - 176, 230, 24);
  ctx.fill();
  ctx.strokeStyle = '#BFDBFE';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#1E40AF';
  ctx.font = `700 24px ${UI_FONT_STACK}`;
  ctx.fillText('FINAL AGGREGATE CGPA', 130, 345);
  ctx.fillText('EQUIVALENT PERCENTAGE', 880, 345);

  ctx.fillStyle = '#0F172A';
  ctx.font = `900 84px ${UI_FONT_STACK}`;
  ctx.fillText(input.cgpa.toFixed(2), 130, 445);
  ctx.fillStyle = '#059669';
  ctx.fillText(`${input.percentage.toFixed(2)}%`, 880, 445);

  let y = 580;
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 28px ${UI_FONT_STACK}`;
  ctx.fillText('Semester-Wise SGPA Summary', 88, y);
  y += 32;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(88, y, width - 176, 56);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 20px ${UI_FONT_STACK}`;
  ctx.fillText('SEMESTER', 118, y + 36);
  ctx.fillText('SGPA', 720, y + 36);
  ctx.fillText('CREDITS', 1020, y + 36);
  ctx.fillText('EST. %', 1290, y + 36);
  y += 56;

  for (let i = 0; i < input.semesters.slice(0, 12).length; i++) {
    const sem = input.semesters[i];
    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(88, y, width - 176, 58);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(88, y, width - 176, 58);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 22px ${UI_FONT_STACK}`;
    ctx.fillText(sem.label.slice(0, 30), 118, y + 37);
    ctx.fillText(sem.sgpa.toFixed(2), 725, y + 37);
    ctx.fillText(String(sem.credits), 1045, y + 37);
    ctx.fillText(`${Math.min(100, Math.max(0, sem.sgpa * 9.5)).toFixed(1)}%`, 1290, y + 37);
    y += 58;
  }

  ctx.fillStyle = '#64748B';
  ctx.font = `600 18px ${UI_FONT_STACK}`;
  ctx.fillText(
    'Note: Verify exact board/university conversion multiplier rules for official transcripts.',
    88,
    height - 95
  );

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export interface StudySlot {
  timeSlot: string;
  subject: string;
  goal: string;
}

export async function generateStudyTimetablePdf(opts: {
  title: string;
  examGoal: string;
  slots: StudySlot[];
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_LANDSCAPE;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');

  ctx.fillStyle = '#4F46E5';
  ctx.fillRect(0, 0, width, 195);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 44px ${UI_FONT_STACK}`;
  ctx.fillText((opts.title || 'DAILY STUDY TIMETABLE').toUpperCase(), 90, 96);
  ctx.fillStyle = '#E0E7FF';
  ctx.font = `700 24px ${UI_FONT_STACK}`;
  ctx.fillText(`Target Exam / Focus: ${opts.examGoal || '100% Consistency'}`, 90, 148);

  let y = 245;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(90, y, width - 180, 62);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 22px ${UI_FONT_STACK}`;
  ctx.fillText('TIME SLOT', 120, y + 39);
  ctx.fillText('SUBJECT / TOPIC', 540, y + 39);
  ctx.fillText('DAILY ACTION GOAL', 1250, y + 39);
  y += 62;

  const badgeColors = ['#DBEAFE', '#EDE9FE', '#DCFCE7', '#FEF3C7', '#FCE7F3'];
  for (let i = 0; i < opts.slots.slice(0, 12).length; i++) {
    const slot = opts.slots[i];
    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(90, y, width - 180, 88);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.strokeRect(90, y, width - 180, 88);

    ctx.fillStyle = badgeColors[i % badgeColors.length];
    drawRoundedRectPath(ctx, 112, y + 18, 360, 52, 12);
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.font = `800 22px ${UI_FONT_STACK}`;
    ctx.fillText(slot.timeSlot.slice(0, 26), 132, y + 52);

    ctx.font = `800 24px ${UI_FONT_STACK}`;
    ctx.fillText(slot.subject.slice(0, 32), 540, y + 52);

    ctx.fillStyle = '#475569';
    ctx.font = `600 21px ${UI_FONT_STACK}`;
    ctx.fillText(slot.goal.slice(0, 48), 1250, y + 52);
    y += 88;
  }

  return await canvasesToPdfOutput([canvas], 'landscape');
}

/* -------------------------------------------------------------------------- */
/*  3. CUSTOMER QUOTATION / ESTIMATE PDF                                      */
/* -------------------------------------------------------------------------- */
export interface QuotationLine {
  description: string;
  qty: number;
  unitPrice: number;
  gstPct: number;
}

export async function generateQuotationPdf(opts: {
  businessName: string;
  businessPhone: string;
  businessAddress: string;
  quotationNo: string;
  quoteDate: string;
  validTill: string;
  customerName: string;
  customerPhone: string;
  lines: QuotationLine[];
  notes: string;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');

  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 0, width, 240);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 44px ${UI_FONT_STACK}`;
  ctx.fillText(opts.businessName.toUpperCase() || 'YOUR BUSINESS', 88, 102);
  ctx.fillStyle = '#CCFBF1';
  ctx.font = `600 22px ${UI_FONT_STACK}`;
  ctx.fillText(`${opts.businessAddress} • ${opts.businessPhone}`, 88, 148);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'right';
  ctx.font = `900 36px ${UI_FONT_STACK}`;
  ctx.fillText('QUOTATION / ESTIMATE', width - 88, 102);
  ctx.font = `700 21px ${UI_FONT_STACK}`;
  ctx.fillText(`No: ${opts.quotationNo} • Date: ${opts.quoteDate}`, width - 88, 145);
  ctx.fillText(`Valid Till: ${opts.validTill}`, width - 88, 180);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, 88, 275, width - 176, 130, 18);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = `800 18px ${UI_FONT_STACK}`;
  ctx.fillText('PREPARED FOR CUSTOMER', 118, 315);
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 28px ${UI_FONT_STACK}`;
  ctx.fillText(opts.customerName || 'Valued Client', 118, 355);
  ctx.fillStyle = '#475569';
  ctx.font = `600 21px ${UI_FONT_STACK}`;
  ctx.fillText(opts.customerPhone || '', 118, 388);

  let y = 445;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(88, y, width - 176, 56);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 20px ${UI_FONT_STACK}`;
  ctx.fillText('ITEM / SERVICE', 112, y + 36);
  ctx.fillText('QTY', 800, y + 36);
  ctx.fillText('RATE', 940, y + 36);
  ctx.fillText('GST', 1135, y + 36);
  ctx.fillText('AMOUNT', 1290, y + 36);
  y += 56;

  let subTotal = 0;
  let totalTax = 0;
  for (let i = 0; i < opts.lines.slice(0, 15).length; i++) {
    const ln = opts.lines[i];
    const base = (Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0);
    const gst = (base * (Number(ln.gstPct) || 0)) / 100;
    subTotal += base;
    totalTax += gst;

    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(88, y, width - 176, 62);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(88, y, width - 176, 62);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 21px ${UI_FONT_STACK}`;
    ctx.fillText(ln.description.slice(0, 42), 112, y + 39);
    ctx.fillText(String(ln.qty), 808, y + 39);
    ctx.fillText(formatInr(ln.unitPrice), 940, y + 39);
    ctx.fillText(`${ln.gstPct}%`, 1135, y + 39);
    ctx.font = `800 21px ${UI_FONT_STACK}`;
    ctx.fillText(formatInr(base + gst), 1290, y + 39);
    y += 62;
  }

  y += 40;
  ctx.fillStyle = '#F0FDFA';
  drawRoundedRectPath(ctx, width - 640, y, 552, 190, 20);
  ctx.fill();
  ctx.strokeStyle = '#5EEAD4';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#334155';
  ctx.font = `700 23px ${UI_FONT_STACK}`;
  ctx.fillText(`Subtotal: ${formatInr(subTotal)}`, width - 605, y + 52);
  ctx.fillText(`Total GST: ${formatInr(totalTax)}`, width - 605, y + 95);
  ctx.fillStyle = '#0F766E';
  ctx.font = `900 32px ${UI_FONT_STACK}`;
  ctx.fillText(`Grand Estimate: ${formatInr(subTotal + totalTax)}`, width - 605, y + 150);

  if (opts.notes.trim()) {
    ctx.fillStyle = '#334155';
    ctx.font = `800 21px ${UI_FONT_STACK}`;
    ctx.fillText('Terms & Conditions:', 88, y + 40);
    ctx.font = `500 20px ${UI_FONT_STACK}`;
    drawWrappedText(ctx, opts.notes, 88, y + 76, 860, 30);
  }

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText('Authorized Signatory', width - 350, height - 120);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width - 420, height - 160);
  ctx.lineTo(width - 88, height - 160);
  ctx.stroke();

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  4. EXCEL / CSV DATA ANALYZER & AUTO-CHART REPORT PDF                      */
/* -------------------------------------------------------------------------- */
export async function generateChartReportPdf(opts: {
  reportTitle: string;
  chartType: 'bar' | 'pie' | 'line';
  labelColName: string;
  valueColName: string;
  items: Array<{ label: string; value: number }>;
  sum: number;
  avg: number;
  min: number;
  max: number;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, 210);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 42px ${UI_FONT_STACK}`;
  ctx.fillText(opts.reportTitle || 'EXCEL / CSV DATA ANALYSIS REPORT', 86, 100);
  ctx.fillStyle = '#93C5FD';
  ctx.font = `600 23px ${UI_FONT_STACK}`;
  ctx.fillText(
    `Column: ${opts.labelColName} vs ${opts.valueColName} • ${opts.items.length} Records`,
    86,
    152
  );

  // KPI Strip
  const kpis = [
    { label: 'TOTAL SUM', val: opts.sum.toLocaleString('en-IN', { maximumFractionDigits: 2 }) },
    { label: 'AVERAGE', val: opts.avg.toLocaleString('en-IN', { maximumFractionDigits: 2 }) },
    { label: 'MINIMUM', val: opts.min.toLocaleString('en-IN', { maximumFractionDigits: 2 }) },
    { label: 'MAXIMUM', val: opts.max.toLocaleString('en-IN', { maximumFractionDigits: 2 }) },
  ];
  const cardW = (width - 172 - 60) / 4;
  kpis.forEach((k, idx) => {
    const x = 86 + idx * (cardW + 20);
    ctx.fillStyle = '#F8FAFC';
    drawRoundedRectPath(ctx, x, 245, cardW, 130, 18);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = `800 17px ${UI_FONT_STACK}`;
    ctx.fillText(k.label, x + 22, 290);
    ctx.fillStyle = '#2563EB';
    ctx.font = `900 32px ${UI_FONT_STACK}`;
    ctx.fillText(k.val.slice(0, 12), x + 22, 342);
  });

  // Render Chart Region (86, 420, width - 172, 740)
  const chartX = 110;
  const chartY = 440;
  const chartW = width - 220;
  const chartH = 660;
  const sliced = opts.items.slice(0, 12);
  const palette = ['#2563EB', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#06B6D4', '#EF4444'];

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(86, 410, width - 172, 760);

  if (opts.chartType === 'pie') {
    const positive = sliced.filter((x) => x.value > 0);
    const totalPos = positive.reduce((s, x) => s + x.value, 0) || 1;
    const cx = chartX + 340;
    const cy = chartY + chartH / 2;
    const rad = 250;
    let angle = -Math.PI / 2;
    positive.forEach((item, idx) => {
      const sliceAngle = (item.value / totalPos) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, rad, angle, angle + sliceAngle);
      ctx.closePath();
      ctx.fillStyle = palette[idx % palette.length];
      ctx.fill();
      angle += sliceAngle;
    });
    // Legend
    let ly = chartY + 60;
    positive.forEach((item, idx) => {
      ctx.fillStyle = palette[idx % palette.length];
      ctx.fillRect(cx + 330, ly, 24, 24);
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 21px ${UI_FONT_STACK}`;
      ctx.fillText(
        `${item.label.slice(0, 22)} (${((item.value / totalPos) * 100).toFixed(1)}%)`,
        cx + 368,
        ly + 20
      );
      ly += 48;
    });
  } else {
    const maxV = Math.max(1, ...sliced.map((i) => Math.abs(i.value)));
    ctx.strokeStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(chartX + 50, chartY + 20);
    ctx.lineTo(chartX + 50, chartY + chartH - 70);
    ctx.lineTo(chartX + chartW - 20, chartY + chartH - 70);
    ctx.stroke();

    const slotW = (chartW - 90) / Math.max(1, sliced.length);
    let prevPt: { x: number; y: number } | null = null;
    sliced.forEach((item, idx) => {
      const ratio = Math.max(0, item.value) / maxV;
      const barH = ratio * (chartH - 130);
      const bx = chartX + 65 + idx * slotW + slotW * 0.15;
      const bw = Math.max(18, slotW * 0.7);
      const by = chartY + chartH - 70 - barH;

      if (opts.chartType === 'bar') {
        ctx.fillStyle = palette[idx % palette.length];
        drawRoundedRectPath(ctx, bx, by, bw, barH, 8);
        ctx.fill();
      } else {
        const px = bx + bw / 2;
        const py = by;
        if (prevPt) {
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(prevPt.x, prevPt.y);
          ctx.lineTo(px, py);
          ctx.stroke();
        }
        ctx.fillStyle = '#1D4ED8';
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        ctx.fill();
        prevPt = { x: px, y: py };
      }

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 17px ${UI_FONT_STACK}`;
      ctx.fillText(item.label.slice(0, 9), bx, chartY + chartH - 36);
      ctx.fillStyle = '#334155';
      ctx.font = `800 17px ${UI_FONT_STACK}`;
      ctx.fillText(String(Math.round(item.value * 10) / 10), bx, Math.max(chartY + 35, by - 12));
    });
  }

  // Table rows below chart
  let ty = 1230;
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 26px ${UI_FONT_STACK}`;
  ctx.fillText('Top Data Rows', 86, ty);
  ty += 24;
  for (let i = 0; i < Math.min(12, opts.items.length); i++) {
    await yieldToUiThread();
    const row = opts.items[i];
    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(86, ty, width - 172, 62);
    ctx.strokeStyle = '#E2E8F0';
    ctx.strokeRect(86, ty, width - 172, 62);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 21px ${UI_FONT_STACK}`;
    ctx.fillText(`${i + 1}. ${row.label.slice(0, 48)}`, 112, ty + 39);
    ctx.textAlign = 'right';
    ctx.fillText(row.value.toLocaleString('en-IN', { maximumFractionDigits: 2 }), width - 112, ty + 39);
    ctx.textAlign = 'left';
    ty += 62;
  }

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  5. CODE-128B BARCODE ENCODER + QR STUDIO / STICKER SHEET PDF              */
/* -------------------------------------------------------------------------- */
const CODE128_PATTERNS = [
  '11011001100','11001101100','11001100110','10010011000','10010001100','10001001100','10011001000','10011000100',
  '10001100100','11001001000','11001000100','11000100100','10110011100','10011011100','10011001110','10111001100',
  '10011101100','10011100110','11001110010','11001011100','11001001110','11011100100','11001110100','11101101110',
  '11101001100','11100101100','11100100110','11101100100','11100110100','11100110010','11011011000','11011000110',
  '11000110110','10100011000','10001011000','10001000110','10110001000','10001101000','10001100010','11010001000',
  '11000101000','11000100010','10110111000','10110001110','10001101110','10111011000','10111000110','10001110110',
  '11101110110','11010001110','11000101110','11011101000','11011100010','11011101110','11101011000','11101000110',
  '11100010110','11101101000','11101100010','11100011010','11101111010','11001000010','11110001010','10100110000',
  '10100001100','10010110000','10010000110','10000101100','10000100110','10110010000','10110000100','10011010000',
  '10011000010','10000110100','10000110010','11000010010','11001010000','11110111010','11000010100','10001111010',
  '10100111100','10010111100','10010011110','10111100100','10011110100','10011110010','11110100100','11110010100',
  '11110010010','11011011110','11011110110','11110110110','10101111000','10100011110','10001011110','10111101000',
  '10111100010','11110101000','11110100010','10111011110','10111101110','11101011110','11110101110','11010000100',
  '11010010000','11010011100','1100011101011',
];

export function encodeCode128Bits(inputText: string): string {
  const safe = (inputText || 'GEAR95-001').replace(/[^\x20-\x7E]/g, '-').slice(0, 28);
  const startCodeB = 104;
  let checksum = startCodeB;
  const parts: string[] = [CODE128_PATTERNS[startCodeB]];
  for (let i = 0; i < safe.length; i++) {
    const val = Math.max(0, Math.min(95, safe.charCodeAt(i) - 32));
    checksum += val * (i + 1);
    parts.push(CODE128_PATTERNS[val]);
  }
  parts.push(CODE128_PATTERNS[checksum % 103]);
  parts.push(CODE128_PATTERNS[106]); // STOP
  return parts.join('');
}

export function drawBarcodeToCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const bits = encodeCode128Bits(text);
  const moduleW = w / Math.max(1, bits.length);
  ctx.fillStyle = '#0F172A';
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') {
      ctx.fillRect(x + i * moduleW, y, Math.ceil(moduleW), h);
    }
  }
}

export async function generateQrCardPdf(opts: {
  title: string;
  subtitle: string;
  payload: string;
  accentColor: string;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const qrUrl = await generateQrDataUrl(opts.payload, opts.accentColor, 760);

  ctx.fillStyle = opts.accentColor || '#2563EB';
  ctx.fillRect(0, 0, width, 300);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = `900 54px ${UI_FONT_STACK}`;
  ctx.fillText((opts.title || 'SCAN QR CODE').toUpperCase().slice(0, 28), width / 2, 140);
  ctx.font = `600 28px ${UI_FONT_STACK}`;
  ctx.fillText((opts.subtitle || '').slice(0, 46), width / 2, 205);

  if (qrUrl) {
    const qrImg = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = qrUrl;
    });
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, width / 2 - 430, 390, 860, 860, 42);
    ctx.fill();
    ctx.strokeStyle = opts.accentColor || '#2563EB';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.drawImage(qrImg, width / 2 - 380, 440, 760, 760);
  }

  ctx.fillStyle = '#334155';
  ctx.font = `700 24px ${UI_FONT_STACK}`;
  ctx.fillText(opts.payload.slice(0, 62), width / 2, 1340);
  ctx.textAlign = 'left';

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export async function generateBarcodeStickerSheetPdf(opts: {
  productName: string;
  skuCode: string;
  priceText: string;
  perPage: 24 | 40;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');

  const cols = opts.perPage === 40 ? 4 : 3;
  const rows = opts.perPage === 40 ? 10 : 8;
  const marginX = 76;
  const marginY = 86;
  const gapX = 24;
  const gapY = 20;
  const boxW = (width - marginX * 2 - gapX * (cols - 1)) / cols;
  const boxH = (height - marginY * 2 - gapY * (rows - 1)) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bx = marginX + c * (boxW + gapX);
      const by = marginY + r * (boxH + gapY);
      ctx.strokeStyle = '#CBD5E1';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, boxW, boxH);
      ctx.setLineDash([]);

      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'center';
      ctx.font = `800 ${opts.perPage === 40 ? 19 : 22}px ${UI_FONT_STACK}`;
      ctx.fillText(opts.productName.slice(0, 22), bx + boxW / 2, by + 34);

      drawBarcodeToCanvas(ctx, opts.skuCode, bx + 26, by + 48, boxW - 52, boxH - 108);

      ctx.fillStyle = '#334155';
      ctx.font = `700 ${opts.perPage === 40 ? 17 : 19}px ${UI_FONT_STACK}`;
      ctx.fillText(`${opts.skuCode} • ${opts.priceText}`, bx + boxW / 2, by + boxH - 20);
    }
  }
  ctx.textAlign = 'left';

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  6. DIFF CHECKER REPORT PDF                                                */
/* -------------------------------------------------------------------------- */
export interface DiffLineEntry {
  kind: 'same' | 'add' | 'remove';
  text: string;
}

export async function generateTextDiffPdf(opts: {
  leftLabel: string;
  rightLabel: string;
  addedCount: number;
  removedCount: number;
  sameCount: number;
  lines: DiffLineEntry[];
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const pages: HTMLCanvasElement[] = [];

  const drawPageHeader = (ctx: CanvasRenderingContext2D, pageNum: number) => {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, width, 165);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 38px ${UI_FONT_STACK}`;
    ctx.fillText(`TEXT DIFFERENCE REPORT (PAGE ${pageNum})`, 82, 86);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `700 21px ${UI_FONT_STACK}`;
    ctx.fillText(
      `+${opts.addedCount} Added  |  -${opts.removedCount} Removed  |  ${opts.sameCount} Unchanged`,
      82,
      132
    );
  };

  let cur = createCanvas(width, height, '#FFFFFF');
  drawPageHeader(cur.ctx, 1);
  let y = 215;

  for (const ln of opts.lines.slice(0, 220)) {
    if (y > height - 95) {
      pages.push(cur.canvas);
      await yieldToUiThread();
      cur = createCanvas(width, height, '#FFFFFF');
      drawPageHeader(cur.ctx, pages.length + 1);
      y = 215;
    }

    const rowBg =
      ln.kind === 'add' ? '#DCFCE7' : ln.kind === 'remove' ? '#FEE2E2' : '#FFFFFF';
    cur.ctx.fillStyle = rowBg;
    cur.ctx.fillRect(72, y - 30, width - 144, 42);
    cur.ctx.fillStyle =
      ln.kind === 'add' ? '#166534' : ln.kind === 'remove' ? '#991B1B' : '#334155';
    cur.ctx.font = `600 21px ${UI_FONT_STACK}`;
    const prefix = ln.kind === 'add' ? '+ ' : ln.kind === 'remove' ? '- ' : '  ';
    cur.ctx.fillText((prefix + ln.text).slice(0, 96), 88, y);
    y += 46;
  }

  pages.push(cur.canvas);
  try {
    return await canvasesToPdfOutput(pages, 'portrait');
  } finally {
    pages.forEach((c) => releaseCanvasMemory(c));
  }
}
