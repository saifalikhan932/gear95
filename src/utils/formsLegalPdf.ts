import { cleanScanCanvas } from './indianPdfTools';
import {
  A4_CANVAS_PORTRAIT,
  SERIF_FONT_STACK,
  UI_FONT_STACK,
  amountInWords,
  canvasesToPdfOutput,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  formatInr,
  loadImageElement,
  type GeneratedDocOutput,
} from './pdfCanvasCore';
import { loadPdfJsDocument, renderPdfPageToCanvas } from './pdfWorker';

/* -------------------------------------------------------------------------- */
/*  11. JOB RESUME & INDIAN MARRIAGE BIODATA MAKER                            */
/* -------------------------------------------------------------------------- */
export interface ResumeInput {
  template: 'classic-blue' | 'modern-slate';
  fullName: string;
  headline: string;
  phone: string;
  email: string;
  location: string;
  summary: string;
  skills: string;
  experienceText: string;
  educationText: string;
  languages: string;
  photoDataUrl: string | null;
}

export async function generateResumePdf(input: ResumeInput): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 90;
  const cw = width - margin * 2;
  const accent = input.template === 'modern-slate' ? '#0F172A' : '#2563EB';

  // Header
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 280);

  if (input.photoDataUrl) {
    const pImg = await loadImageElement(input.photoDataUrl);
    ctx.save();
    drawRoundedRectPath(ctx, width - margin - 180, 48, 180, 184, 20);
    ctx.clip();
    const s = Math.max(180 / pImg.naturalWidth, 184 / pImg.naturalHeight);
    const dw = pImg.naturalWidth * s;
    const dh = pImg.naturalHeight * s;
    ctx.drawImage(pImg, width - margin - 180 + (180 - dw) / 2, 48 + (184 - dh) / 2, dw, dh);
    ctx.restore();
  }

  const headerTextMaxW = input.photoDataUrl ? cw - 220 : cw;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 54px ${UI_FONT_STACK}`;
  ctx.fillText((input.fullName || 'YOUR FULL NAME').toUpperCase(), margin, 108, headerTextMaxW);

  ctx.fillStyle = '#DBEAFE';
  ctx.font = `700 28px ${UI_FONT_STACK}`;
  ctx.fillText(input.headline || 'Software / Account Executive', margin, 154, headerTextMaxW);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = `600 22px ${UI_FONT_STACK}`;
  ctx.fillText(
    [input.phone, input.email, input.location].filter(Boolean).join('   •   '),
    margin,
    214,
    headerTextMaxW
  );

  let y = 340;
  const drawSectionHeading = (title: string) => {
    ctx.fillStyle = accent;
    ctx.font = `900 28px ${UI_FONT_STACK}`;
    ctx.fillText(title.toUpperCase(), margin, y);
    y += 14;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(margin, y);
    ctx.lineTo(width - margin, y);
    ctx.stroke();
    y += 40;
  };

  if (input.summary.trim()) {
    drawSectionHeading('Career Objective & Profile');
    ctx.fillStyle = '#1E293B';
    ctx.font = `500 24px ${UI_FONT_STACK}`;
    y = drawWrappedText(ctx, input.summary.trim(), margin, y, cw, 36) + 28;
  }

  if (input.experienceText.trim()) {
    drawSectionHeading('Work Experience');
    ctx.fillStyle = '#1E293B';
    ctx.font = `500 24px ${UI_FONT_STACK}`;
    y = drawWrappedText(ctx, input.experienceText.trim(), margin, y, cw, 36) + 28;
  }

  if (input.educationText.trim()) {
    drawSectionHeading('Education & Qualifications');
    ctx.fillStyle = '#1E293B';
    ctx.font = `500 24px ${UI_FONT_STACK}`;
    y = drawWrappedText(ctx, input.educationText.trim(), margin, y, cw, 36) + 28;
  }

  if (input.skills.trim()) {
    drawSectionHeading('Key Skills');
    const tags = input.skills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let sx = margin;
    let sy = y - 6;
    ctx.font = `700 21px ${UI_FONT_STACK}`;
    for (const tag of tags) {
      const tw = ctx.measureText(tag).width + 34;
      if (sx + tw > width - margin) {
        sx = margin;
        sy += 56;
      }
      ctx.fillStyle = '#EFF6FF';
      drawRoundedRectPath(ctx, sx, sy - 26, tw, 42, 10);
      ctx.fill();
      ctx.strokeStyle = '#BFDBFE';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#1D4ED8';
      ctx.fillText(tag, sx + 17, sy + 2);
      sx += tw + 14;
    }
    y = sy + 64;
  }

  if (input.languages.trim() && y < height - 180) {
    drawSectionHeading('Languages & Personal Info');
    ctx.fillStyle = '#1E293B';
    ctx.font = `500 23px ${UI_FONT_STACK}`;
    drawWrappedText(ctx, input.languages.trim(), margin, y, cw, 34);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = `600 20px ${UI_FONT_STACK}`;
  ctx.fillText('Declaration: I hereby declare that all information stated above is true to my knowledge.', margin, height - 92);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

export interface MarriageBiodataInput {
  template: 'royal-gold' | 'crimson-heritage';
  language: 'en' | 'hi';
  invocation: string;
  fullName: string;
  dob: string;
  birthTimePlace: string;
  heightWeight: string;
  complexion: string;
  religionCasteGotra: string;
  manglik: string;
  education: string;
  occupationIncome: string;
  fatherNameOccupation: string;
  motherNameOccupation: string;
  siblings: string;
  contactPhone: string;
  address: string;
  photoDataUrl: string | null;
}

export async function generateMarriageBiodataPdf(
  input: MarriageBiodataInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFBF2');
  const primary = input.template === 'crimson-heritage' ? '#9F1239' : '#B45309';
  const accent = input.template === 'crimson-heritage' ? '#D97706' : '#1E3A8A';

  // Ornamental Double Frame
  ctx.strokeStyle = primary;
  ctx.lineWidth = 14;
  ctx.strokeRect(48, 48, width - 96, height - 96);
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 4;
  ctx.strokeRect(72, 72, width - 144, height - 144);

  // Corner Lotus Dots
  [
    [72, 72],
    [width - 72, 72],
    [72, height - 72],
    [width - 72, height - 72],
  ].forEach(([cx, cy]) => {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = primary;
  ctx.font = `800 32px ${UI_FONT_STACK}`;
  ctx.fillText(input.invocation || '|| श्री गणेशाय नमः ||', width / 2, 155);

  ctx.fillStyle = accent;
  ctx.font = `900 54px ${SERIF_FONT_STACK}`;
  ctx.fillText(input.language === 'hi' ? 'विवाह बायोडाटा' : 'MARRIAGE BIODATA', width / 2, 224);

  const margin = 120;
  if (input.photoDataUrl) {
    const pImg = await loadImageElement(input.photoDataUrl);
    ctx.save();
    drawRoundedRectPath(ctx, width - margin - 260, 268, 260, 320, 18);
    ctx.clip();
    const s = Math.max(260 / pImg.naturalWidth, 320 / pImg.naturalHeight);
    ctx.drawImage(
      pImg,
      width - margin - 260 + (260 - pImg.naturalWidth * s) / 2,
      268 + (320 - pImg.naturalHeight * s) / 2,
      pImg.naturalWidth * s,
      pImg.naturalHeight * s
    );
    ctx.restore();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, width - margin - 260, 268, 260, 320, 18);
    ctx.stroke();
  }

  const isHi = input.language === 'hi';
  let y = 305;
  const drawBioSection = (title: string) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = primary;
    ctx.font = `900 30px ${UI_FONT_STACK}`;
    ctx.fillText(title, margin, y);
    y += 14;
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(margin, y);
    ctx.lineTo(input.photoDataUrl && y < 600 ? width - margin - 300 : width - margin, y);
    ctx.stroke();
    y += 42;
  };

  const drawPair = (label: string, val: string, rightClear = false) => {
    if (!val.trim()) return;
    const maxW = rightClear && input.photoDataUrl ? width - margin * 2 - 310 : width - margin * 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `700 24px ${UI_FONT_STACK}`;
    ctx.fillText(label, margin, y, 290);
    ctx.fillStyle = '#0F172A';
    ctx.font = `600 24px ${UI_FONT_STACK}`;
    y = drawWrappedText(ctx, `:  ${val}`, margin + 280, y, maxW - 280, 36) + 12;
  };

  drawBioSection(isHi ? 'व्यक्तिगत विवरण (Personal Details)' : 'PERSONAL DETAILS');
  drawPair(isHi ? 'पूरा नाम' : 'Full Name', input.fullName, true);
  drawPair(isHi ? 'जन्म तिथि' : 'Date of Birth', input.dob, true);
  drawPair(isHi ? 'जन्म समय / स्थान' : 'Birth Time & Place', input.birthTimePlace, true);
  drawPair(isHi ? 'कद / रंग' : 'Height / Complexion', [input.heightWeight, input.complexion].filter(Boolean).join(' • '), true);
  drawPair(isHi ? 'जाति / गोत्र' : 'Religion / Caste / Gotra', input.religionCasteGotra, true);
  drawPair(isHi ? 'मांगलिक स्थिति' : 'Manglik', input.manglik, true);
  drawPair(isHi ? 'शैक्षणिक योग्यता' : 'Education', input.education, true);
  drawPair(isHi ? 'व्यवसाय / आय' : 'Occupation & Income', input.occupationIncome, false);

  y = Math.max(y + 24, 650);
  drawBioSection(isHi ? 'पारिवारिक विवरण (Family Details)' : 'FAMILY DETAILS');
  drawPair(isHi ? 'पिता का नाम व व्यवसाय' : 'Father Name & Work', input.fatherNameOccupation);
  drawPair(isHi ? 'माता का नाम व व्यवसाय' : 'Mother Name & Work', input.motherNameOccupation);
  drawPair(isHi ? 'भाई / बहन' : 'Siblings', input.siblings);

  y += 24;
  drawBioSection(isHi ? 'संपर्क विवरण (Contact Details)' : 'CONTACT DETAILS');
  drawPair(isHi ? 'मोबाइल नंबर' : 'Contact Number', input.contactPhone);
  drawPair(isHi ? 'निवास पता' : 'Residential Address', input.address);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  12. READY-MADE APPLICATION & LETTER MAKER (HINDI + ENGLISH)               */
/* -------------------------------------------------------------------------- */
export interface LetterTemplate {
  id: string;
  label: string;
  language: 'en' | 'hi';
  toBlock: string;
  subject: string;
  body: string;
}

export const LETTER_TEMPLATES: LetterTemplate[] = [
  {
    id: 'bank-kyc-en',
    label: 'Bank KYC / ATM Request (English)',
    language: 'en',
    toBlock: 'To,\nThe Branch Manager,\nState Bank of India\nMain Market Branch',
    subject: 'Request for Account KYC Updation & New ATM/Debit Card Issue',
    body: 'Respected Sir/Madam,\n\nI am a savings account holder at your esteemed branch with Account Number XXXX-XXXX-1234. Due to regular banking requirements, I kindly request you to update my KYC documents (Aadhaar & PAN attached) and issue a new ATM/Debit card at my registered address.\n\nI shall be thankful for your prompt assistance.',
  },
  {
    id: 'bank-kyc-hi',
    label: 'बैंक KYC / एटीएम आवेदन (हिन्दी)',
    language: 'hi',
    toBlock: 'सेवा में,\nश्रीमान शाखा प्रबंधक महोदय,\nभारतीय स्टेट बैंक\nमुख्य बाजार शाखा',
    subject: 'बैंक खाते की KYC अपडेट एवं नया ATM कार्ड जारी करने हेतु आवेदन पत्र',
    body: 'महोदय,\n\nसविनय निवेदन है कि मैं आपकी शाखा का एक बचत खाताधारक हूँ, जिसका खाता क्रमांक XXXX-XXXX-1234 है। आवश्यक बैंकिंग कार्यों हेतु कृपया मेरे खाते की KYC अपडेट करने एवं नया ATM/डेबिट कार्ड जारी करने की कृपा करें। आवेदन के साथ आधार एवं पैन कार्ड की छायाप्रति संलग्न है।\n\nअतः आपसे विनम्र अनुरोध है कि उपरोक्त कार्य शीघ्र पूर्ण करने की कृपा करें।',
  },
  {
    id: 'leave-en',
    label: 'Medical / Sick Leave Letter (English)',
    language: 'en',
    toBlock: 'To,\nThe Principal / HR Manager,\nInstitution / Organization Name',
    subject: 'Application for 3 Days Medical / Sick Leave',
    body: 'Respected Sir/Madam,\n\nMost respectfully I wish to inform you that I am down with fever and doctor has advised 3 days of complete bed rest. Therefore, I will not be able to attend classes/office from today for the next 3 days.\n\nKindly grant me leave for 3 days. I shall join back promptly after recovery.',
  },
  {
    id: 'leave-hi',
    label: 'अवकाश प्रार्थना पत्र (हिन्दी)',
    language: 'hi',
    toBlock: 'सेवा में,\nश्रीमान प्रधानाचार्य / प्रबंधक महोदय,\nसंस्था का नाम',
    subject: 'दो दिन के आकस्मिक अवकाश हेतु प्रार्थना पत्र',
    body: 'महोदय,\n\nसविनय निवेदन है कि आवश्यक पारिवारिक कार्य / अस्वस्थ होने के कारण मैं दिनांक ____ से ____ तक उपस्थित होने में असमर्थ हूँ।\n\nअतः आपसे विनम्र प्रार्थना है कि मुझे दो दिन का अवकाश प्रदान करने की कृपा करें। आपकी अति कृपा होगी।',
  },
  {
    id: 'affidavit-en',
    label: 'Self-Declaration / Affidavit (English)',
    language: 'en',
    toBlock: 'SELF-DECLARATION / AFFIDAVIT FORMAT\nBefore Competent Authority / Office',
    subject: 'Declaration Regarding Address / Name Verification',
    body: 'I, Applicant Name, S/o D/o Guardian Name, resident of Full Address, do hereby solemnly affirm and declare as under:\n\n1. That I am a bona fide citizen of India and resident of the above stated address.\n2. That the details and copies submitted along with this application are true and genuine to the best of my knowledge and belief.\n3. That if any discrepancy is found later, I shall be solely responsible.',
  },
  {
    id: 'official-hi',
    label: 'शपथ पत्र / नाम व पता घोषणा (हिन्दी)',
    language: 'hi',
    toBlock: 'स्व-प्रमाणित घोषणा / शपथ पत्र प्रारूप\nसमक्ष संबंधित अधिकारी महोदय',
    subject: 'सही नाम, पता एवं दस्तावेज़ सत्यापन के संबंध में घोषणा पत्र',
    body: 'मैं आवेदक का नाम, पिता/पति का नाम, निवासी पूरा पता, यह सत्यनिष्ठा से घोषित करता/करती हूँ कि:\n\n1. उपरोक्त वर्णित मेरा नाम एवं स्थायी पता पूर्णतः सत्य एवं सही है।\n2. आवेदन के साथ संलग्न समस्त दस्तावेज़ वास्तविक एवं स्व-प्रमाणित हैं।\n3. भविष्य में किसी भी त्रुटि के पाए जाने पर इसकी संपूर्ण जिम्मेदारी मेरी स्वयं की होगी।',
  },
];

export async function generateFormalLetterPdf(opts: {
  language: 'en' | 'hi';
  toBlock: string;
  dateText: string;
  subject: string;
  body: string;
  senderName: string;
  senderContact: string;
}): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 120;
  const cw = width - margin * 2;

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 56, width - 112, height - 112);

  let y = 135;
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'right';
  ctx.font = `700 24px ${UI_FONT_STACK}`;
  ctx.fillText(
    `${opts.language === 'hi' ? 'दिनांक' : 'Date'}: ${opts.dateText || new Date().toLocaleDateString('en-IN')}`,
    width - margin,
    y
  );

  y += 28;
  ctx.textAlign = 'left';
  ctx.font = `700 26px ${UI_FONT_STACK}`;
  y = drawWrappedText(ctx, opts.toBlock, margin, y, cw, 38) + 36;

  // Highlighted Subject Line
  ctx.fillStyle = '#EFF6FF';
  drawRoundedRectPath(ctx, margin, y - 34, cw, 92, 10);
  ctx.fill();
  ctx.fillStyle = '#1D4ED8';
  ctx.font = `800 25px ${UI_FONT_STACK}`;
  const subjPrefix = opts.language === 'hi' ? 'विषय: ' : 'Subject: ';
  y = drawWrappedText(ctx, `${subjPrefix}${opts.subject}`, margin + 18, y + 6, cw - 36, 36) + 52;

  ctx.fillStyle = '#1E293B';
  ctx.font = `500 26px ${UI_FONT_STACK}`;
  y = drawWrappedText(ctx, opts.body, margin, y, cw, 42) + 84;

  // Signature Footer
  const sigY = Math.max(y, height - 340);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 26px ${UI_FONT_STACK}`;
  ctx.fillText(opts.language === 'hi' ? 'भवदीय / प्रार्थी' : 'Yours Sincerely,', width - margin, sigY);
  ctx.fillText(opts.senderName || 'Applicant Name', width - margin, sigY + 90);
  ctx.fillStyle = '#475569';
  ctx.font = `500 22px ${UI_FONT_STACK}`;
  ctx.fillText(opts.senderContact || '', width - margin, sigY + 128, 700);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  13. HRA RENT RECEIPT GENERATOR (12-MONTH TAX SAVING PDF)                  */
/* -------------------------------------------------------------------------- */
export interface HraRentInput {
  tenantName: string;
  landlordName: string;
  landlordPan: string;
  propertyAddress: string;
  monthlyRent: number;
  financialYear: string; // e.g. 'FY 2025-26'
  includeRevenueStampBox: boolean;
  startReceiptNo: number;
}

const FY_MONTHS = [
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
  'March',
];

export async function generateHraRentReceiptsPdf(
  input: HraRentInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const pages: HTMLCanvasElement[] = [];
  const margin = 80;
  const cw = width - margin * 2;
  const perPage = 4; // 4 receipts x 3 A4 pages = 12 receipts!

  const fyStartYear = parseInt(input.financialYear.match(/\d{4}/)?.[0] || String(new Date().getFullYear()), 10);

  for (let p = 0; p < 3; p++) {
    const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
    for (let slot = 0; slot < perPage; slot++) {
      const mIdx = p * perPage + slot;
      const monthName = FY_MONTHS[mIdx];
      const yearNum = mIdx < 9 ? fyStartYear : fyStartYear + 1;
      const receiptNo = (input.startReceiptNo || 1) + mIdx;
      const ry = 65 + slot * 555;
      const rh = 510;

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(margin, ry, cw, rh);

      ctx.fillStyle = '#0F172A';
      ctx.fillRect(margin, ry, cw, 64);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 24px ${UI_FONT_STACK}`;
      ctx.fillText(`RENT RECEIPT  •  ${monthName.toUpperCase()} ${yearNum}`, margin + 24, ry + 42);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#93C5FD';
      ctx.fillText(`Receipt No: #${String(receiptNo).padStart(2, '0')}   |   ${input.financialYear}`, width - margin - 24, ry + 42);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1E293B';
      ctx.font = `600 23px ${UI_FONT_STACK}`;
      const bodyStr =
        `Received with thanks a sum of ${formatInr(input.monthlyRent)} (${amountInWords(input.monthlyRent)}) ` +
        `from ${input.tenantName || 'Employee Name'} towards monthly house rent for the month of ` +
        `${monthName} ${yearNum} for residential property situated at: ${input.propertyAddress || 'Rented Address'}.`;

      drawWrappedText(ctx, bodyStr, margin + 28, ry + 115, cw - (input.includeRevenueStampBox ? 290 : 56), 36);

      ctx.fillStyle = '#0F172A';
      ctx.font = `800 25px ${UI_FONT_STACK}`;
      ctx.fillText(`Rent Amount: ${formatInr(input.monthlyRent)}`, margin + 28, ry + 335);

      ctx.fillStyle = '#334155';
      ctx.font = `700 22px ${UI_FONT_STACK}`;
      ctx.fillText(`Landlord: ${input.landlordName || 'Landlord Name'}`, margin + 28, ry + 382);
      ctx.fillText(`Landlord PAN: ${(input.landlordPan || 'NOT PROVIDED').toUpperCase()}`, margin + 28, ry + 420);

      if (input.includeRevenueStampBox) {
        const boxX = width - margin - 220;
        const boxY = ry + 110;
        ctx.save();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(boxX, boxY, 180, 175);
        ctx.restore();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#64748B';
        ctx.font = `700 18px ${UI_FONT_STACK}`;
        ctx.fillText('AFFIX ₹1', boxX + 90, boxY + 75);
        ctx.fillText('REVENUE', boxX + 90, boxY + 102);
        ctx.fillText('STAMP HERE', boxX + 90, boxY + 129);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 22px ${UI_FONT_STACK}`;
      ctx.fillText('Landlord Signature', width - margin - 32, ry + 465);

      if (slot < perPage - 1) {
        ctx.save();
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.moveTo(margin - 20, ry + rh + 22);
        ctx.lineTo(width - margin + 20, ry + rh + 22);
        ctx.stroke();
        ctx.restore();
      }
    }
    pages.push(canvas);
  }

  return await canvasesToPdfOutput(pages, 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  14. VEHICLE (BIKE / CAR) SALE AGREEMENT & DELIVERY RECEIPT                */
/* -------------------------------------------------------------------------- */
export interface VehicleSaleInput {
  language: 'en' | 'hi';
  vehicleType: 'Two-Wheeler (Bike / Scooter)' | 'Four-Wheeler (Car / SUV)';
  sellerName: string;
  sellerFatherName: string;
  sellerAddress: string;
  sellerAadhaar: string;
  sellerPhone: string;
  buyerName: string;
  buyerFatherName: string;
  buyerAddress: string;
  buyerAadhaar: string;
  buyerPhone: string;
  regNumber: string;
  makeModel: string;
  chassisNo: string;
  engineNo: string;
  saleAmount: number;
  paymentMode: string;
  deliveryDateTime: string;
  place: string;
}

export async function generateVehicleSaleAgreementPdf(
  input: VehicleSaleInput
): Promise<GeneratedDocOutput> {
  const { width, height } = A4_CANVAS_PORTRAIT;
  const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
  const margin = 84;
  const cw = width - margin * 2;
  const isHi = input.language === 'hi';

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(48, 48, width - 96, 130);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 38px ${UI_FONT_STACK}`;
  ctx.fillText(
    isHi ? 'वाहन विक्रय अनुबंध एवं सुपुर्दगी रसीद' : 'VEHICLE SALE AGREEMENT & DELIVERY RECEIPT',
    width / 2,
    112
  );
  ctx.fillStyle = '#93C5FD';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText(`${input.vehicleType}  •  Delivery Date: ${input.deliveryDateTime || '-'}`, width / 2, 152);

  let y = 230;
  // Seller & Buyer Boxes
  const boxW = (cw - 24) / 2;
  const drawParty = (x: number, title: string, name: string, father: string, addr: string, aadhaar: string, phone: string) => {
    ctx.fillStyle = '#F8FAFC';
    drawRoundedRectPath(ctx, x, y, boxW, 290, 12);
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1D4ED8';
    ctx.font = `800 22px ${UI_FONT_STACK}`;
    ctx.fillText(title, x + 20, y + 38);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 23px ${UI_FONT_STACK}`;
    ctx.fillText(name || 'Full Name', x + 20, y + 80, boxW - 40);
    ctx.fillStyle = '#334155';
    ctx.font = `500 20px ${UI_FONT_STACK}`;
    ctx.fillText(`${isHi ? 'पिता/पति' : 'S/o D/o'}: ${father || '-'}`, x + 20, y + 116, boxW - 40);
    ctx.fillText(`Aadhaar: ${aadhaar || 'XXXX-XXXX-XXXX'}`, x + 20, y + 150, boxW - 40);
    ctx.fillText(`Mobile: ${phone || '-'}`, x + 20, y + 184, boxW - 40);
    drawWrappedText(ctx, `Address: ${addr || '-'}`, x + 20, y + 218, boxW - 40, 28);
  };

  drawParty(
    margin,
    isHi ? 'विक्रेता (SELLER / 1st Party)' : 'SELLER (1st PARTY)',
    input.sellerName,
    input.sellerFatherName,
    input.sellerAddress,
    input.sellerAadhaar,
    input.sellerPhone
  );
  drawParty(
    margin + boxW + 24,
    isHi ? 'क्रेता (BUYER / 2nd Party)' : 'BUYER (2nd PARTY)',
    input.buyerName,
    input.buyerFatherName,
    input.buyerAddress,
    input.buyerAadhaar,
    input.buyerPhone
  );

  y += 326;
  ctx.fillStyle = '#EFF6FF';
  drawRoundedRectPath(ctx, margin, y, cw, 220, 14);
  ctx.fill();
  ctx.strokeStyle = '#93C5FD';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1D4ED8';
  ctx.font = `800 24px ${UI_FONT_STACK}`;
  ctx.fillText(isHi ? 'वाहन एवं भुगतान विवरण (VEHICLE & PAYMENT)' : 'VEHICLE & SALE CONSIDERATION', margin + 24, y + 44);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.fillText(`Reg. No (गाड़ी नंबर): ${(input.regNumber || 'MP04-AB-1234').toUpperCase()}`, margin + 24, y + 90);
  ctx.fillText(`Make & Model: ${input.makeModel || '-'}`, margin + 740, y + 90, cw - 760);
  ctx.fillText(`Chassis No: ${(input.chassisNo || '-').toUpperCase()}`, margin + 24, y + 132);
  ctx.fillText(`Engine No: ${(input.engineNo || '-').toUpperCase()}`, margin + 740, y + 132, cw - 760);
  ctx.fillText(
    `Sale Price: ${formatInr(input.saleAmount)} (${amountInWords(input.saleAmount)}) • Mode: ${input.paymentMode || 'Cash / UPI'}`,
    margin + 24,
    y + 180,
    cw - 48
  );

  y += 265;
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 25px ${UI_FONT_STACK}`;
  ctx.fillText(isHi ? 'शर्तें एवं सुपुर्दगी घोषणा (TERMS & DELIVERY PROOF):' : 'TERMS, LIABILITY & DELIVERY DECLARATION:', margin, y);
  y += 42;

  const clauses = isHi
    ? `1. मैंने उपरोक्त वाहन पूरी तरह जांच-परख कर, संतुष्ट होकर दिनांक ${input.deliveryDateTime} को स्थान ${input.place || '-'} पर क्रेता को सौंप दिया / प्राप्त किया है।\n2. इस दिनांक एवं समय के पूर्व के समस्त चालान, कर, बीमा व कानूनी दायित्व विक्रेता के होंगे।\n3. इस दिनांक एवं समय के पश्चात वाहन के संचालन, ट्रैफिक चालान, दुर्घटना या किसी भी कानूनी मामले की संपूर्ण जिम्मेदारी क्रेता की होगी।\n4. क्रेता एवं विक्रेता आपसी सहमति से 30 दिनों के भीतर RTO में नाम ट्रांसफर (RC Transfer) कराने हेतु बाध्य हैं।`
    : `1. The Seller has sold, delivered physical possession along with original RC/Insurance keys of the above vehicle to the Buyer in running condition on ${input.deliveryDateTime} at ${input.place || '-'}.\n2. All taxes, traffic challans, loans, or legal liabilities prior to the delivery date & time above remain the sole responsibility of the Seller.\n3. From the exact delivery date & time stated above, all responsibility for usage, accidents, challans, and legal compliance vests solely with the Buyer.\n4. Both parties agree to complete RTO RC ownership transfer (Form 29 & Form 30) promptly within 30 days.`;

  ctx.fillStyle = '#334155';
  ctx.font = `500 22px ${UI_FONT_STACK}`;
  drawWrappedText(ctx, clauses, margin, y, cw, 38);

  // Signatures Grid (Seller, Buyer, Witness 1, Witness 2)
  const sigBaseY = height - 290;
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, sigBaseY);
  ctx.lineTo(margin + 360, sigBaseY);
  ctx.moveTo(width - margin - 360, sigBaseY);
  ctx.lineTo(width - margin, sigBaseY);
  ctx.moveTo(margin, sigBaseY + 140);
  ctx.lineTo(margin + 360, sigBaseY + 140);
  ctx.moveTo(width - margin - 360, sigBaseY + 140);
  ctx.lineTo(width - margin, sigBaseY + 140);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${UI_FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillText(isHi ? 'विक्रेता हस्ताक्षर (Seller Sign)' : 'Seller Signature', margin, sigBaseY + 34);
  ctx.fillText(isHi ? 'गवाह 1 (Witness 1 Name & Sign)' : 'Witness 1 (Name & Sign)', margin, sigBaseY + 174);
  ctx.textAlign = 'right';
  ctx.fillText(isHi ? 'क्रेता हस्ताक्षर (Buyer Sign)' : 'Buyer Signature', width - margin, sigBaseY + 34);
  ctx.fillText(isHi ? 'गवाह 2 (Witness 2 Name & Sign)' : 'Witness 2 (Name & Sign)', width - margin, sigBaseY + 174);

  return await canvasesToPdfOutput([canvas], 'portrait');
}

/* -------------------------------------------------------------------------- */
/*  15. OLD TORN / FADED DOCUMENT & MARKSHEET RESTORER                        */
/* -------------------------------------------------------------------------- */
export type DocumentRestorePreset = 'marksheet-color' | 'land-record-bw' | 'faded-ink';

export function restoreDocumentCanvas(
  canvas: HTMLCanvasElement,
  preset: DocumentRestorePreset,
  strength = 1.0
): void {
  cleanScanCanvas(
    canvas,
    preset === 'land-record-bw' ? 'crisp-bw' : preset === 'faded-ink' ? 'strong-whiten' : 'clean-color'
  );

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;

  // Additional crease/yellowing suppression + faded ink gamma darken
  const gamma = 1 + 0.45 * strength;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);

    if (preset === 'land-record-bw') {
      const v = lum > 175 ? 255 : Math.max(0, Math.round(Math.pow(lum / 255, gamma + 0.35) * 210));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    } else {
      // Suppress brown/yellow foxing & creases on paper while boosting faded blue/black ink
      if (lum > 188 && r >= g && g >= b && chroma < 48) {
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
      } else if (lum < 210) {
        r = Math.max(0, Math.round(Math.pow(r / 255, gamma) * 255));
        g = Math.max(0, Math.round(Math.pow(g / 255, gamma) * 255));
        b = Math.max(0, Math.round(Math.pow(b / 255, gamma) * 255));
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export async function restoreOldDocumentsToPdf(
  files: File[],
  preset: DocumentRestorePreset,
  strength: number
): Promise<{
  pdfBytes: Uint8Array;
  blob: Blob;
  pairs: Array<{ label: string; beforeUrl: string; afterUrl: string }>;
}> {
  if (files.length === 0) {
    throw new Error('Upload a photo or scanned PDF of your old document.');
  }

  const restoredCanvases: HTMLCanvasElement[] = [];
  const pairs: Array<{ label: string; beforeUrl: string; afterUrl: string }> = [];

  for (const file of files) {
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      const pdf = await loadPdfJsDocument(new Uint8Array(await file.arrayBuffer()));
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const c = document.createElement('canvas');
        await renderPdfPageToCanvas(page, c, 2.0);
        const beforeUrl = c.toDataURL('image/jpeg', 0.85);
        restoreDocumentCanvas(c, preset, strength);
        const afterUrl = c.toDataURL('image/jpeg', 0.92);
        restoredCanvases.push(c);
        pairs.push({ label: `${file.name} • Page ${p}`, beforeUrl, afterUrl });
      }
    } else {
      const srcUrl = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result || ''));
        fr.onerror = () => rej(new Error('Could not read image.'));
        fr.readAsDataURL(file);
      });
      const img = await loadImageElement(srcUrl);
      const { canvas: c, ctx } = createCanvas(img.naturalWidth, img.naturalHeight, '#FFFFFF');
      ctx.drawImage(img, 0, 0);
      const beforeUrl = c.toDataURL('image/jpeg', 0.85);
      restoreDocumentCanvas(c, preset, strength);
      const afterUrl = c.toDataURL('image/jpeg', 0.92);
      restoredCanvases.push(c);
      pairs.push({ label: file.name, beforeUrl, afterUrl });
    }
  }

  const docOut = await canvasesToPdfOutput(restoredCanvases, 'portrait');
  return {
    pdfBytes: docOut.pdfBytes,
    blob: docOut.blob,
    pairs,
  };
}
