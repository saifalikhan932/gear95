import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  LayoutGrid,
  PartyPopper,
  Trash2,
  Video,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  A4_CANVAS_LANDSCAPE,
  A4_CANVAS_PORTRAIT,
  canvasesToPdfOutput,
  canvasToBlob,
  confirmLargeFileOnMobile,
  createCanvas,
  drawRoundedRectPath,
  drawWrappedText,
  loadImageElement,
  releaseCanvasMemory,
  shareDocumentWhatsAppOrNative,
  UI_FONT_STACK,
  type GeneratedDocOutput,
} from '../../utils/pdfCanvasCore';
import {
  fileToBoundedDataUrl,
  MAX_SAFE_IMAGE_DIM,
  yieldToUiThread,
} from '../../utils/safeImageRuntime';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface CollageInviteThumbnailViewProps {
  onBack: () => void;
}

type CreativeMode = 'collage' | 'invite' | 'thumbnail';
type CollageLayout = 'auto' | 'grid-2x1' | 'grid-1x2' | 'grid-2x2' | 'grid-3x2';
type InviteTheme = 'royal-maroon' | 'festive-gold' | 'indigo-floral' | 'emerald-classic';

const INVITE_PRESETS = {
  birthday: {
    heading: "AARAV'S 5TH BIRTHDAY PARTY",
    hostLine: 'Hosted with Love by Sharma Family',
    dateLine: 'Saturday, 24th May • 06:30 PM Onwards',
    venue: 'Hotel Imperial Courtyard, Civil Lines',
    rsvp: 'RSVP: +91 98260-12345 • Dinner & Cake Cutting',
  },
  wedding: {
    heading: 'SHUBH VIVAH INVITATION',
    hostLine: 'Rohan Weds Ananya • Join Our Celebration',
    dateLine: 'Sunday, 14th December • Shubh Muhurat 07:30 PM',
    venue: 'Royal Heritage Garden, Bypass Road',
    rsvp: 'With Best Compliments: Verma & Tiwari Family',
  },
  griha: {
    heading: 'GRIHA PRAVESH & POOJA CEREMONY',
    hostLine: 'You Are Cordially Invited to Bless Our New Home',
    dateLine: 'Friday Morning • Pooja 10:00 AM • Lunch 01:00 PM',
    venue: 'House No. 42, Lotus Residency Phase-II',
    rsvp: 'RSVP: +91 99811-45678',
  },
  opening: {
    heading: 'GRAND SHOP INAUGURATION',
    hostLine: 'Shri Ganesh Digital & CSC Point',
    dateLine: 'Monday • Ribbon Cutting at 11:00 AM',
    venue: 'Shop 12, Main Market Complex',
    rsvp: 'Special Inauguration Offers All Week!',
  },
};

export const CollageInviteThumbnailView: React.FC<CollageInviteThumbnailViewProps> = ({
  onBack,
}) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const collageInputRef = useRef<HTMLInputElement | null>(null);
  const invitePhotoRef = useRef<HTMLInputElement | null>(null);
  const thumbBgRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<CreativeMode>('collage');

  // Tab 1: Photo Collage state
  const [photos, setPhotos] = useState<Array<{ id: number; name: string; dataUrl: string }>>([]);
  const [collageLayout, setCollageLayout] = useState<CollageLayout>('auto');
  const [collageAspect, setCollageAspect] = useState<'square' | 'a4-portrait' | 'story'>('square');
  const [collageGap, setCollageGap] = useState<number>(22);
  const [collageRadius, setCollageRadius] = useState<number>(22);
  const [collageBg, setCollageBg] = useState<string>('#FFFFFF');
  const [collageCaption, setCollageCaption] = useState<string>('');

  // Tab 2: Invitation Card state
  const [inviteTheme, setInviteTheme] = useState<InviteTheme>('royal-maroon');
  const [inviteHeading, setInviteHeading] = useState(INVITE_PRESETS.wedding.heading);
  const [inviteHost, setInviteHost] = useState(INVITE_PRESETS.wedding.hostLine);
  const [inviteDate, setInviteDate] = useState(INVITE_PRESETS.wedding.dateLine);
  const [inviteVenue, setInviteVenue] = useState(INVITE_PRESETS.wedding.venue);
  const [inviteRsvp, setInviteRsvp] = useState(INVITE_PRESETS.wedding.rsvp);
  const [invitePhotoUrl, setInvitePhotoUrl] = useState<string>('');

  // Tab 3: YouTube 16:9 Thumbnail state (1280x720 logical -> rendered cleanly high-res)
  const [thumbBadge, setThumbBadge] = useState('NEW UPDATE 2026');
  const [thumbHeadline, setThumbHeadline] = useState('MAKE VIRAL 300-DPI PDFs IN SECONDS!');
  const [thumbSubline, setThumbSubline] = useState('100% OFFLINE • FREE STUDENT & SHOP SUITE');
  const [thumbGrad, setThumbGrad] = useState<'red' | 'emerald' | 'blue' | 'gold'>('red');
  const [thumbBgPhoto, setThumbBgPhoto] = useState<string>('');
  const [thumbScrim, setThumbScrim] = useState<number>(55);

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [docOut, setDocOut] = useState<GeneratedDocOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const handleCollageUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!confirmLargeFileOnMobile(files)) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const slice = Array.from(files).slice(0, Math.max(0, 6 - photos.length));
      const next: Array<{ id: number; name: string; dataUrl: string }> = [];
      for (let i = 0; i < slice.length; i++) {
        await yieldToUiThread();
        const url = await fileToBoundedDataUrl(slice[i], MAX_SAFE_IMAGE_DIM, 'image/jpeg', 0.92);
        next.push({ id: Date.now() + i, name: slice[i].name, dataUrl: url });
      }
      setPhotos((prev) => [...prev, ...next].slice(0, 6));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load collage images.';
      setErrorMsg(msg);
      void reportSystemError('Collage, Invite & Thumbnail Studio', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleSingleBoundedPhoto = async (
    file: File | undefined,
    setter: (dataUrl: string) => void
  ) => {
    if (!file) return;
    if (!confirmLargeFileOnMobile(file)) return;
    try {
      const url = await fileToBoundedDataUrl(file, MAX_SAFE_IMAGE_DIM, 'image/jpeg', 0.92);
      setter(url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to decode uploaded photo.';
      setErrorMsg(msg);
      void reportSystemError('Collage, Invite & Thumbnail Studio', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  const rebuildCanvasOutput = useCallback(async () => {
    const seq = ++seqRef.current;
    setBusy(true);
    setErrorMsg(null);
    try {
      let canvas: HTMLCanvasElement | null = null;
      let pdfOrientation: 'portrait' | 'landscape' = 'portrait';

      if (mode === 'collage') {
        const dims =
          collageAspect === 'square'
            ? { width: 1500, height: 1500 }
            : collageAspect === 'story'
              ? { width: 1080, height: 1920 }
              : A4_CANVAS_PORTRAIT;
        const created = createCanvas(dims.width, dims.height, collageBg);
        canvas = created.canvas;
        const ctx = created.ctx;

        const footerSpace = collageCaption.trim() ? 92 : 0;
        const usableW = dims.width - collageGap * 2;
        const usableH = dims.height - collageGap * 2 - footerSpace;

        const count = photos.length;
        let cols = 2;
        let rows = 2;
        if (collageLayout === 'grid-2x1') {
          cols = 2;
          rows = 1;
        } else if (collageLayout === 'grid-1x2') {
          cols = 1;
          rows = 2;
        } else if (collageLayout === 'grid-2x2') {
          cols = 2;
          rows = 2;
        } else if (collageLayout === 'grid-3x2') {
          cols = 3;
          rows = 2;
        } else {
          if (count <= 1) {
            cols = 1;
            rows = 1;
          } else if (count === 2) {
            cols = collageAspect === 'story' ? 1 : 2;
            rows = collageAspect === 'story' ? 2 : 1;
          } else if (count <= 4) {
            cols = 2;
            rows = 2;
          } else {
            cols = 2;
            rows = 3;
          }
        }

        const cellW = (usableW - collageGap * (cols - 1)) / cols;
        const cellH = (usableH - collageGap * (rows - 1)) / rows;
        const slots = cols * rows;

        for (let i = 0; i < slots; i++) {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const x = collageGap + c * (cellW + collageGap);
          const y = collageGap + r * (cellH + collageGap);

          ctx.save();
          drawRoundedRectPath(ctx, x, y, cellW, cellH, collageRadius);
          ctx.clip();

          const photo = photos[i];
          if (photo) {
            const img = await loadImageElement(photo.dataUrl);
            const coverScale = Math.max(cellW / img.width, cellH / img.height);
            const dw = img.width * coverScale;
            const dh = img.height * coverScale;
            ctx.drawImage(img, x + (cellW - dw) / 2, y + (cellH - dh) / 2, dw, dh);
          } else {
            ctx.fillStyle = '#F1F5F9';
            ctx.fillRect(x, y, cellW, cellH);
            ctx.fillStyle = '#94A3B8';
            ctx.textAlign = 'center';
            ctx.font = `700 28px ${UI_FONT_STACK}`;
            ctx.fillText(`Photo Slot ${i + 1}`, x + cellW / 2, y + cellH / 2 + 10);
            ctx.textAlign = 'left';
          }
          ctx.restore();
        }

        if (collageCaption.trim()) {
          ctx.fillStyle = collageBg === '#0F172A' ? '#F8FAFC' : '#0F172A';
          ctx.textAlign = 'center';
          ctx.font = `800 36px ${UI_FONT_STACK}`;
          ctx.fillText(collageCaption.trim().slice(0, 48), dims.width / 2, dims.height - 42);
          ctx.textAlign = 'left';
        }
      } else if (mode === 'invite') {
        const { width, height } = A4_CANVAS_PORTRAIT;
        const themePalette: Record<
          InviteTheme,
          { bg: string; border: string; accent: string; pill: string; text: string }
        > = {
          'royal-maroon': {
            bg: '#FFF8F1',
            border: '#881337',
            accent: '#B45309',
            pill: '#881337',
            text: '#450A0A',
          },
          'festive-gold': {
            bg: '#FFFBEB',
            border: '#D97706',
            accent: '#B91C1C',
            pill: '#C2410C',
            text: '#431407',
          },
          'indigo-floral': {
            bg: '#F8FAFF',
            border: '#3730A3',
            accent: '#4F46E5',
            pill: '#312E81',
            text: '#1E1B4B',
          },
          'emerald-classic': {
            bg: '#F0FDF4',
            border: '#065F46',
            accent: '#059669',
            pill: '#064E3B',
            text: '#022C22',
          },
        };
        const pal = themePalette[inviteTheme];
        const created = createCanvas(width, height, pal.bg);
        canvas = created.canvas;
        const ctx = created.ctx;

        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 18;
        ctx.strokeRect(48, 48, width - 96, height - 96);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 4;
        ctx.strokeRect(76, 76, width - 152, height - 152);

        ctx.fillStyle = pal.pill;
        drawRoundedRectPath(ctx, width / 2 - 220, 140, 440, 62, 31);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.font = `800 24px ${UI_FONT_STACK}`;
        ctx.fillText('CORDIAL INVITATION', width / 2, 179);

        let curY = 290;
        if (invitePhotoUrl) {
          const img = await loadImageElement(invitePhotoUrl);
          const rad = 165;
          const cy = 410;
          ctx.save();
          ctx.beginPath();
          ctx.arc(width / 2, cy, rad, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          const sc = Math.max((rad * 2) / img.width, (rad * 2) / img.height);
          ctx.drawImage(
            img,
            width / 2 - (img.width * sc) / 2,
            cy - (img.height * sc) / 2,
            img.width * sc,
            img.height * sc
          );
          ctx.restore();
          ctx.strokeStyle = pal.accent;
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.arc(width / 2, cy, rad, 0, Math.PI * 2);
          ctx.stroke();
          curY = 670;
        } else {
          curY = 440;
        }

        ctx.fillStyle = pal.border;
        ctx.font = `900 58px ${UI_FONT_STACK}`;
        drawWrappedText(ctx, inviteHeading.toUpperCase(), width / 2, curY, width - 260, 72);

        curY += 190;
        ctx.fillStyle = pal.text;
        ctx.font = `700 34px ${UI_FONT_STACK}`;
        drawWrappedText(ctx, inviteHost, width / 2, curY, width - 280, 48);

        curY += 160;
        ctx.fillStyle = '#FFFFFF';
        drawRoundedRectPath(ctx, 180, curY, width - 360, 320, 28);
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = pal.accent;
        ctx.font = `800 28px ${UI_FONT_STACK}`;
        ctx.fillText('DATE & TIMING', width / 2, curY + 64);
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 32px ${UI_FONT_STACK}`;
        ctx.fillText(inviteDate.slice(0, 56), width / 2, curY + 114);

        ctx.fillStyle = pal.accent;
        ctx.font = `800 28px ${UI_FONT_STACK}`;
        ctx.fillText('VENUE', width / 2, curY + 195);
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 30px ${UI_FONT_STACK}`;
        ctx.fillText(inviteVenue.slice(0, 58), width / 2, curY + 245);

        ctx.fillStyle = pal.border;
        ctx.font = `700 26px ${UI_FONT_STACK}`;
        ctx.fillText(inviteRsvp.slice(0, 64), width / 2, height - 165);
        ctx.textAlign = 'left';
      } else {
        // 16:9 YouTube Thumbnail (1600x900 automatically 300dpi-promoted by createCanvas, crisp 16:9!)
        pdfOrientation = 'landscape';
        const W = 1600;
        const H = 900;
        const created = createCanvas(W, H, '#0F172A');
        canvas = created.canvas;
        const ctx = created.ctx;

        const grads: Record<string, [string, string]> = {
          red: ['#991B1B', '#0F172A'],
          emerald: ['#065F46', '#0F172A'],
          blue: ['#1D4ED8', '#090D16'],
          gold: ['#B45309', '#1E1B4B'],
        };
        const [c1, c2] = grads[thumbGrad];
        const g = ctx.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, c1);
        g.addColorStop(1, c2);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);

        if (thumbBgPhoto) {
          const img = await loadImageElement(thumbBgPhoto);
          const sc = Math.max(W / img.width, H / img.height);
          ctx.drawImage(
            img,
            (W - img.width * sc) / 2,
            (H - img.height * sc) / 2,
            img.width * sc,
            img.height * sc
          );
          ctx.fillStyle = `rgba(2, 6, 23, ${Math.max(0, Math.min(0.85, thumbScrim / 100))})`;
          ctx.fillRect(0, 0, W, H);
        }

        // Top accent pill badge
        if (thumbBadge.trim()) {
          ctx.fillStyle = '#FACC15';
          drawRoundedRectPath(ctx, 84, 96, 460, 74, 18);
          ctx.fill();
          ctx.fillStyle = '#0F172A';
          ctx.font = `900 34px ${UI_FONT_STACK}`;
          ctx.fillText(thumbBadge.toUpperCase().slice(0, 22), 116, 145);
        }

        // Impact Headline with crisp shadow stroke
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 10;
        ctx.font = `900 92px ${UI_FONT_STACK}`;
        const words = thumbHeadline.toUpperCase().split(/\s+/);
        let line = '';
        let hy = 300;
        for (const word of words) {
          const test = line ? `${line} ${word}` : word;
          if (ctx.measureText(test).width > W - 180) {
            ctx.strokeText(line, 84, hy);
            ctx.fillText(line, 84, hy);
            line = word;
            hy += 108;
          } else {
            line = test;
          }
        }
        if (line) {
          ctx.strokeText(line, 84, hy);
          ctx.fillText(line, 84, hy);
        }

        // Bottom Accent Banner
        if (thumbSubline.trim()) {
          ctx.fillStyle = '#DC2626';
          drawRoundedRectPath(ctx, 84, H - 185, W - 168, 92, 20);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `900 38px ${UI_FONT_STACK}`;
          ctx.fillText(thumbSubline.toUpperCase().slice(0, 44), 120, H - 125);
        }
      }

      if (!canvas) throw new Error('Failed to draw studio canvas.');
      await yieldToUiThread();

      // Convert directly for PDF + exact JPG preview
      if (mode === 'collage') {
        const previewUrl = canvas.toDataURL('image/jpeg', 0.94);
        const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.95);
        const a4 = createCanvas(A4_CANVAS_PORTRAIT.width, A4_CANVAS_PORTRAIT.height, '#FFFFFF');
        const margin = 70;
        const sc = Math.min(
          (A4_CANVAS_PORTRAIT.width - margin * 2) / canvas.width,
          (A4_CANVAS_PORTRAIT.height - margin * 2) / canvas.height
        );
        const dw = canvas.width * sc;
        const dh = canvas.height * sc;
        a4.ctx.drawImage(
          canvas,
          (A4_CANVAS_PORTRAIT.width - dw) / 2,
          (A4_CANVAS_PORTRAIT.height - dh) / 2,
          dw,
          dh
        );
        releaseCanvasMemory(canvas);
        const pdfOut = await canvasesToPdfOutput([a4.canvas], 'portrait');
        if (seq === seqRef.current) {
          setDocOut({ ...pdfOut, previewDataUrls: [previewUrl], jpgBlob });
        }
      } else if (mode === 'thumbnail') {
        const previewUrl = canvas.toDataURL('image/jpeg', 0.94);
        const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.95);
        const a4L = createCanvas(A4_CANVAS_LANDSCAPE.width, A4_CANVAS_LANDSCAPE.height, '#FFFFFF');
        const sc = Math.min(
          A4_CANVAS_LANDSCAPE.width / canvas.width,
          A4_CANVAS_LANDSCAPE.height / canvas.height
        );
        a4L.ctx.drawImage(
          canvas,
          (A4_CANVAS_LANDSCAPE.width - canvas.width * sc) / 2,
          (A4_CANVAS_LANDSCAPE.height - canvas.height * sc) / 2,
          canvas.width * sc,
          canvas.height * sc
        );
        releaseCanvasMemory(canvas);
        const pdfOut = await canvasesToPdfOutput([a4L.canvas], pdfOrientation);
        if (seq === seqRef.current) {
          setDocOut({ ...pdfOut, previewDataUrls: [previewUrl], jpgBlob });
        }
      } else {
        const out = await canvasesToPdfOutput([canvas], 'portrait');
        if (seq === seqRef.current) {
          setDocOut(out);
        }
      }
    } catch (err) {
      if (seq === seqRef.current) {
        const msg = err instanceof Error ? err.message : 'Failed to build creative output.';
        setErrorMsg(msg);
        void reportSystemError('Collage, Invite & Thumbnail Studio', msg, err instanceof Error ? err.stack : undefined);
      }
    } finally {
      if (seq === seqRef.current) {
        setBusy(false);
      }
    }
  }, [
    collageAspect,
    collageBg,
    collageCaption,
    collageGap,
    collageLayout,
    collageRadius,
    inviteDate,
    inviteHeading,
    inviteHost,
    invitePhotoUrl,
    inviteRsvp,
    inviteTheme,
    inviteVenue,
    mode,
    photos,
    thumbBadge,
    thumbBgPhoto,
    thumbGrad,
    thumbHeadline,
    thumbScrim,
    thumbSubline,
  ]);

  useEffect(() => {
    const t = window.setTimeout(() => void rebuildCanvasOutput(), 320);
    return () => window.clearTimeout(t);
  }, [rebuildCanvasOutput]);

  const movePhoto = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= photos.length) return;
    setPhotos((prev) => {
      const next = [...prev];
      const tmp = next[idx];
      next[idx] = next[target];
      next[target] = tmp;
      return next;
    });
  };

  const handleDownloadPdf = async () => {
    if (!docOut) return;
    await exportToolPdfSafely({
      toolName: 'Collage, Invite & Thumbnail Studio',
      pdfBytes: docOut.pdfBytes,
      fileName: `Gear95-${mode}.pdf`,
      targetKb,
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!docOut) return;
    await exportToolBlobSafely({
      toolName: 'Collage, Invite & Thumbnail Studio',
      data: docOut.jpgBlob,
      fileName: `Gear95-${mode}.jpg`,
      mimeType: 'image/jpeg',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleShare = async () => {
    await shareDocumentWhatsAppOrNative(
      `Gear95 ${mode === 'collage' ? 'Photo Collage' : mode === 'invite' ? 'Invitation Card' : 'YouTube Thumbnail'}`,
      `Created offline in HD with Gear95 Photo Studio!`,
      docOut?.jpgBlob,
      `Gear95-${mode}.jpg`
    );
  };

  return (
    <ToolPageShell
      title="Photo Collage, Invitation Card & YouTube Thumbnail"
      subtitle="Build crisp multi-photo collages, traditional Indian wedding/birthday/housewarming cards, or bold 16:9 YouTube thumbnails 100% offline."
      icon={LayoutGrid}
      accentClass="bg-amber-50 text-amber-600"
      badgeText="100% Offline • 300-DPI Print PDF & Social JPG"
      onBack={onBack}
    >
      <div className="mx-auto mb-6 flex max-w-xl rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
        {[
          { id: 'collage', label: 'Photo Collage', icon: LayoutGrid },
          { id: 'invite', label: 'Invitation Card', icon: PartyPopper },
          { id: 'thumbnail', label: 'YT Thumbnail', icon: Video },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id as CreativeMode)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition-all ${
                mode === t.id
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          {mode === 'collage' && (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <input
                ref={collageInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => void handleCollageUpload(e.target.files)}
              />
              <button
                type="button"
                onClick={() => collageInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-amber-200 bg-amber-50/50 py-3.5 text-xs font-extrabold text-amber-800 hover:bg-amber-50"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Add Up to 6 Photos ({photos.length}/6 Loaded)</span>
              </button>

              {photos.length > 0 && (
                <div className="space-y-2">
                  {photos.map((p, idx) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={p.dataUrl}
                          alt={p.name}
                          className="h-10 w-10 rounded-lg object-cover border border-slate-200"
                        />
                        <span className="truncate text-xs font-bold text-slate-700">{p.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => movePhoto(idx, -1)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600"
                          aria-label="Move photo up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => movePhoto(idx, 1)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600"
                          aria-label="Move photo down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-rose-500"
                          aria-label="Delete photo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Grid Layout</label>
                  <select
                    value={collageLayout}
                    onChange={(e) => setCollageLayout(e.target.value as CollageLayout)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900"
                  >
                    <option value="auto">Smart Auto Fit</option>
                    <option value="grid-2x1">2 Side-by-Side</option>
                    <option value="grid-1x2">2 Top & Bottom</option>
                    <option value="grid-2x2">4 Grid (2×2)</option>
                    <option value="grid-3x2">6 Grid (3×2)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Canvas Ratio</label>
                  <select
                    value={collageAspect}
                    onChange={(e) =>
                      setCollageAspect(e.target.value as 'square' | 'a4-portrait' | 'story')
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900"
                  >
                    <option value="square">Square 1:1 (Instagram)</option>
                    <option value="a4-portrait">A4 Print Portrait</option>
                    <option value="story">9:16 WhatsApp Status</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1 flex justify-between text-xs font-bold text-slate-700">
                    <span>Border Gap</span>
                    <span>{collageGap}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    value={collageGap}
                    onChange={(e) => setCollageGap(Number(e.target.value))}
                    className="w-full accent-amber-600"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs font-bold text-slate-700">
                    <span>Corner Radius</span>
                    <span>{collageRadius}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    value={collageRadius}
                    onChange={(e) => setCollageRadius(Number(e.target.value))}
                    className="w-full accent-amber-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Frame Color:</span>
                  {['#FFFFFF', '#0F172A', '#FEF2F2', '#EFF6FF', '#ECFDF5'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCollageBg(c)}
                      style={{ backgroundColor: c }}
                      aria-label={`Background ${c}`}
                      className={`h-6 w-6 rounded-full border-2 ${
                        collageBg === c ? 'border-amber-600 scale-110' : 'border-slate-300'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Bottom Caption (Optional)
                </label>
                <input
                  type="text"
                  value={collageCaption}
                  onChange={(e) => setCollageCaption(e.target.value)}
                  placeholder="Memories 2026 • Family Trip"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                />
              </div>
            </div>
          )}

          {mode === 'invite' && (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <input
                ref={invitePhotoRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleSingleBoundedPhoto(e.target.files?.[0], setInvitePhotoUrl)}
              />

              <div>
                <span className="mb-1.5 block text-xs font-extrabold text-slate-800">
                  Quick Occasion Presets
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: 'wedding', label: 'Wedding / Vivah' },
                    { key: 'birthday', label: 'Birthday Party' },
                    { key: 'griha', label: 'Griha Pravesh' },
                    { key: 'opening', label: 'Shop Opening' },
                  ].map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => {
                        const d = INVITE_PRESETS[p.key as keyof typeof INVITE_PRESETS];
                        setInviteHeading(d.heading);
                        setInviteHost(d.hostLine);
                        setInviteDate(d.dateLine);
                        setInviteVenue(d.venue);
                        setInviteRsvp(d.rsvp);
                      }}
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-700">Card Color Theme</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'royal-maroon', label: 'Royal Maroon & Gold' },
                    { id: 'festive-gold', label: 'Festive Saffron' },
                    { id: 'indigo-floral', label: 'Indigo Celebration' },
                    { id: 'emerald-classic', label: 'Classic Emerald' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setInviteTheme(t.id as InviteTheme)}
                      className={`rounded-xl py-2 px-3 text-xs font-bold text-left ${
                        inviteTheme === t.id
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'border border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => invitePhotoRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{invitePhotoUrl ? 'Change Event Photo' : 'Add Photo / Ganesha Emblem'}</span>
                </button>
                {invitePhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setInvitePhotoUrl('')}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
                  >
                    Remove Photo
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Main Event Heading</label>
                  <input
                    type="text"
                    value={inviteHeading}
                    onChange={(e) => setInviteHeading(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Host / Couple / Family</label>
                  <input
                    type="text"
                    value={inviteHost}
                    onChange={(e) => setInviteHost(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Date & Timing</label>
                  <input
                    type="text"
                    value={inviteDate}
                    onChange={(e) => setInviteDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Venue / Address</label>
                  <input
                    type="text"
                    value={inviteVenue}
                    onChange={(e) => setInviteVenue(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">RSVP / Footer Line</label>
                  <input
                    type="text"
                    value={inviteRsvp}
                    onChange={(e) => setInviteRsvp(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
              </div>
            </div>
          )}

          {mode === 'thumbnail' && (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <input
                ref={thumbBgRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleSingleBoundedPhoto(e.target.files?.[0], setThumbBgPhoto)}
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => thumbBgRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{thumbBgPhoto ? 'Change BG Image' : 'Upload Thumbnail Photo'}</span>
                </button>
                {thumbBgPhoto && (
                  <button
                    type="button"
                    onClick={() => setThumbBgPhoto('')}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
                  >
                    Use Gradient Only
                  </button>
                )}
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-700">Background Style</span>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { id: 'red', label: 'YouTube Red' },
                    { id: 'emerald', label: 'Finance Green' },
                    { id: 'blue', label: 'Tech Blue' },
                    { id: 'gold', label: 'Alert Gold' },
                  ].map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setThumbGrad(g.id as 'red' | 'emerald' | 'blue' | 'gold')}
                      className={`rounded-xl py-2 text-xs font-bold ${
                        thumbGrad === g.id
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'border border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              {thumbBgPhoto && (
                <div>
                  <div className="mb-1 flex justify-between text-xs font-bold text-slate-700">
                    <span>Dark Contrast Scrim (Makes Text Pop)</span>
                    <span>{thumbScrim}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    value={thumbScrim}
                    onChange={(e) => setThumbScrim(Number(e.target.value))}
                    className="w-full accent-amber-600"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Top Yellow Pill Badge</label>
                <input
                  type="text"
                  value={thumbBadge}
                  onChange={(e) => setThumbBadge(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Big Hook Headline</label>
                <textarea
                  rows={2}
                  value={thumbHeadline}
                  onChange={(e) => setThumbHeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-black text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Bottom Red Highlight Strip</label>
                <input
                  type="text"
                  value={thumbSubline}
                  onChange={(e) => setThumbSubline(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-900"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <DocPreviewCard
            title={
              mode === 'collage'
                ? 'Live HD Photo Collage Preview'
                : mode === 'invite'
                  ? 'Live 300-DPI Invitation Card'
                  : 'Live 16:9 YouTube Thumbnail (HD)'
            }
            previewUrls={docOut?.previewDataUrls ?? []}
            busy={busy}
            onRefreshPreview={() => void rebuildCanvasOutput()}
            onDownloadPdf={() => void handleDownloadPdf()}
            onDownloadJpg={() => void handleDownloadJpg()}
            onShareWhatsApp={() => void handleShare()}
            pdfLabel="Download Print PDF"
            jpgLabel="Download HD JPG"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
export default CollageInviteThumbnailView;
