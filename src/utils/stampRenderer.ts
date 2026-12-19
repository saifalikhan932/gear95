export type StampShape = 'rect' | 'circle';

export interface StampPreset {
  id: string;
  label: string;
  subText: string;
  color: string;
  shape: StampShape;
}

export const STAMP_PRESETS: StampPreset[] = [
  { id: 'paid', label: 'PAID', subText: 'PAYMENT RECEIVED', color: '#16A34A', shape: 'rect' },
  { id: 'approved', label: 'APPROVED', subText: 'AUTHORIZED SIGNATORY', color: '#2563EB', shape: 'rect' },
  { id: 'verified', label: 'VERIFIED', subText: 'SELF ATTESTED', color: '#0D9488', shape: 'circle' },
  { id: 'confidential', label: 'CONFIDENTIAL', subText: 'INTERNAL USE ONLY', color: '#DC2626', shape: 'rect' },
  { id: 'original', label: 'TRUE COPY', subText: 'VERIFIED ORIGINAL', color: '#7C3AED', shape: 'circle' },
  { id: 'received', label: 'RECEIVED', subText: 'OFFICE SEAL', color: '#0F172A', shape: 'rect' },
];

export const STAMP_COLORS = ['#16A34A', '#2563EB', '#DC2626', '#7C3AED', '#0D9488', '#0F172A'];

export function formatStampDate(): string {
  return new Date()
    .toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    .toUpperCase();
}

function drawCurvedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  inward: boolean
) {
  const clean = text.trim();
  if (!clean) return;
  const totalSpread = Math.min(Math.PI * 1.15, clean.length * 0.145);
  const step = clean.length > 1 ? totalSpread / (clean.length - 1) : 0;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const angle = inward
      ? startAngle + totalSpread / 2 - i * step
      : startAngle - totalSpread / 2 + i * step;

    ctx.save();
    ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    ctx.rotate(angle + (inward ? -Math.PI / 2 : Math.PI / 2));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
}

export function renderStampToCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    shape: StampShape;
    primaryText: string;
    secondaryText: string;
    includeDate: boolean;
    color: string;
  }
) {
  const primary = (opts.primaryText || 'APPROVED').toUpperCase().slice(0, 22);
  const secondary = opts.secondaryText.toUpperCase().slice(0, 32);
  const dateText = opts.includeDate ? formatStampDate() : '';

  if (opts.shape === 'circle') {
    canvas.width = 520;
    canvas.height = 520;
  } else {
    canvas.width = 620;
    canvas.height = 250;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = opts.color;
  ctx.fillStyle = opts.color;

  if (opts.shape === 'rect') {
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
    ctx.lineWidth = 3.5;
    ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const centerY = secondary || dateText ? 104 : 126;
    const fontSize = primary.length > 12 ? 52 : primary.length > 8 ? 64 : 78;
    ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText(primary, canvas.width / 2, centerY, canvas.width - 96);

    const footerLine = [secondary, dateText].filter(Boolean).join(' • ');
    if (footerLine) {
      ctx.font = '700 22px "Inter", sans-serif';
      ctx.fillText(footerLine, canvas.width / 2, 182, canvas.width - 96);
    }
    return;
  }

  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 212, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 144, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = '800 26px "Inter", sans-serif';
  if (secondary) {
    drawCurvedText(ctx, `* ${secondary} *`, cx, cy, 178, -Math.PI / 2, false);
  }
  const bottomRing = dateText || 'OFFICIAL SEAL';
  drawCurvedText(ctx, bottomRing, cx, cy, 178, Math.PI / 2, true);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mainSize = primary.length > 11 ? 36 : primary.length > 7 ? 44 : 52;
  ctx.font = `900 ${mainSize}px "Plus Jakarta Sans", "Inter", sans-serif`;
  ctx.fillText(primary, cx, cy, 250);
}

export function createStampPngDataUrl(opts: {
  shape: StampShape;
  primaryText: string;
  secondaryText: string;
  includeDate: boolean;
  color: string;
}): string {
  const canvas = document.createElement('canvas');
  renderStampToCanvas(canvas, opts);
  return canvas.toDataURL('image/png');
}
