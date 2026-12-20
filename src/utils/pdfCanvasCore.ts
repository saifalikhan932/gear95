import { PDFDocument, PageSizes } from 'pdf-lib';
import QRCode from 'qrcode';
import { Share } from '@capacitor/share';
import { isNativeApp } from './nativeFile';

export interface GeneratedDocOutput {
  pdfBytes: Uint8Array;
  blob: Blob;
  previewDataUrls: string[];
  jpgBlob: Blob;
}

export const A4_CANVAS_PORTRAIT = { width: 1654, height: 2339 }; // 200 DPI A4
export const A4_CANVAS_LANDSCAPE = { width: 2339, height: 1654 };
export const A4_CANVAS_300DPI = { width: 2480, height: 3508 };
export const CARD_4X6_300DPI = { width: 1800, height: 1200 };

export const UI_FONT_STACK =
  '"Plus Jakarta Sans", "Inter", "Noto Sans Devanagari", "Nirmala UI", "Mangal", sans-serif';
export const SERIF_FONT_STACK =
  'Georgia, "Times New Roman", "Noto Serif Devanagari", "Nirmala UI", serif';

export function createCanvas(width: number, height: number, fill = '#FFFFFF'): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const logicalW = Math.max(1, Math.round(width));
  const logicalH = Math.max(1, Math.round(height));
  // Automatically promote standard 200-DPI A4 and 16:9 slide canvases to 300-DPI (1.5x) backing store
  // while preserving logical coordinate compatibility across every generator tool.
  const isHighDpiTarget =
    (logicalW === A4_CANVAS_PORTRAIT.width && logicalH === A4_CANVAS_PORTRAIT.height) ||
    (logicalW === A4_CANVAS_LANDSCAPE.width && logicalH === A4_CANVAS_LANDSCAPE.height) ||
    (logicalW === 1600 && logicalH === 900);
  const dpiScale = isHighDpiTarget ? 1.5 : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(logicalW * dpiScale));
  canvas.height = Math.max(1, Math.round(logicalH * dpiScale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to create HTML5 2D canvas context.');
  }
  if (dpiScale !== 1) {
    ctx.setTransform(dpiScale, 0, 0, dpiScale, 0, 0);
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, logicalW, logicalH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image data.'));
    img.src = src;
  });
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.94
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode canvas image.'))),
      mime,
      quality
    );
  });
}

export async function generateQrDataUrl(
  text: string,
  darkColor = '#0F172A',
  width = 360
): Promise<string> {
  const clean = text.trim();
  if (!clean) return '';
  return await QRCode.toDataURL(clean, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: darkColor,
      light: '#FFFFFF',
    },
  });
}

export function buildUpiUri(upiId: string, payeeName: string, amount?: number, note?: string): string {
  const pa = encodeURIComponent(upiId.trim());
  const pn = encodeURIComponent((payeeName.trim() || 'Merchant').slice(0, 50));
  let url = `upi://pay?pa=${pa}&pn=${pn}&cu=INR`;
  if (amount && Number.isFinite(amount) && amount > 0) {
    url += `&am=${amount.toFixed(2)}`;
  }
  if (note?.trim()) {
    url += `&tn=${encodeURIComponent(note.trim().slice(0, 60))}`;
  }
  return url;
}

export function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number
): number {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  let y = startY;

  for (const para of paragraphs) {
    if (!para.trim()) {
      y += lineHeight * 0.72;
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        line = word;
      } else {
        line = testLine;
      }
    }
    if (line) {
      ctx.fillText(line, x, y);
      y += lineHeight;
    }
  }
  return y;
}

export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const MOBILE_LARGE_FILE_BYTES = 100 * 1024 * 1024; // 100 MB

export function releaseCanvasMemory(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // ignore cleanup failures on detached canvas
  }
}

export function isLikelyMobileDevice(): boolean {
  if (isNativeApp()) return true;
  if (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) {
    return true;
  }
  return typeof window !== 'undefined' && window.innerWidth <= 900;
}

export function confirmLargeFileOnMobile(files: File | File[] | FileList): boolean {
  if (!isLikelyMobileDevice()) return true;
  const arr = files instanceof File ? [files] : Array.from(files);
  const largest = arr.reduce<File | null>((max, f) => (!max || f.size > max.size ? f : max), null);
  if (!largest || largest.size <= MOBILE_LARGE_FILE_BYTES) return true;
  const sizeMb = (largest.size / (1024 * 1024)).toFixed(1);
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') return true;
  return window.confirm(
    `Large File Notice (${sizeMb} MB): Files larger than 100 MB may cause memory pressure or slowdowns on mobile devices. Do you want to continue processing "${largest.name}"?`
  );
}

export async function canvasesToPdfOutput(
  canvases: HTMLCanvasElement[],
  orientation: 'portrait' | 'landscape' | '4x6-landscape' | '4x6-portrait' = 'portrait'
): Promise<GeneratedDocOutput> {
  if (canvases.length === 0) {
    throw new Error('No pages rendered.');
  }
  const pdfDoc = await PDFDocument.create();
  const pageSize: [number, number] =
    orientation === 'landscape'
      ? [PageSizes.A4[1], PageSizes.A4[0]]
      : orientation === '4x6-landscape'
        ? [432, 288]
        : orientation === '4x6-portrait'
          ? [288, 432]
          : PageSizes.A4;

  const previewDataUrls: string[] = [];
  let firstJpgBlob: Blob | null = null;

  for (let i = 0; i < canvases.length; i++) {
    const canvas = canvases[i];
    const previewUrl = canvas.toDataURL('image/jpeg', 0.94);
    previewDataUrls.push(previewUrl);
    if (i === 0) {
      firstJpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.95);
    }
    // Embed lossless PNG at 300 DPI so fine typography, table hairlines, and signatures never pixelate on zoom
    const pngBlobPage = await canvasToBlob(canvas, 'image/png', 1);
    const embedded = await pdfDoc.embedPng(await pngBlobPage.arrayBuffer());
    const page = pdfDoc.addPage(pageSize);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pageSize[0],
      height: pageSize[1],
    });
    // Explicitly release offscreen bitmap RAM immediately after embedding
    releaseCanvasMemory(canvas);
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  const copy = new Uint8Array(pdfBytes.length);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });

  return {
    pdfBytes,
    blob,
    previewDataUrls,
    jpgBlob: firstJpgBlob || blob,
  };
}

export function formatInr(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n] || '';
  const t = TENS[Math.floor(n / 10)] || '';
  const o = ONES[n % 10] || '';
  return o ? `${t} ${o}` : t;
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const hStr = h > 0 ? `${ONES[h]} Hundred` : '';
  const rStr = rem > 0 ? twoDigitsToWords(rem) : '';
  return [hStr, rStr].filter(Boolean).join(' ');
}

export function amountInWords(amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  if (rounded === 0) return 'Zero Rupees Only';

  const crore = Math.floor(rounded / 10000000);
  const lakh = Math.floor((rounded % 10000000) / 100000);
  const thousand = Math.floor((rounded % 100000) / 1000);
  const rest = rounded % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${threeDigitsToWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest) parts.push(threeDigitsToWords(rest));

  return `${parts.join(' ')} Rupees Only`;
}

export async function shareDocumentWhatsAppOrNative(
  title: string,
  summaryText: string,
  blob?: Blob,
  fileName = 'Gear95-Document.pdf'
): Promise<void> {
  if (isNativeApp()) {
    try {
      await Share.share({
        title,
        text: summaryText,
        dialogTitle: title,
      });
      return;
    } catch {
      // fall through
    }
  }

  if (blob && typeof navigator !== 'undefined' && 'share' in navigator && 'canShare' in navigator) {
    try {
      const file = new File([blob], fileName, { type: blob.type || 'application/pdf' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title,
          text: summaryText,
          files: [file],
        });
        return;
      }
    } catch {
      // fallback to WhatsApp text URL
    }
  }

  window.open(`https://wa.me/?text=${encodeURIComponent(summaryText)}`, '_blank', 'noopener,noreferrer');
}
