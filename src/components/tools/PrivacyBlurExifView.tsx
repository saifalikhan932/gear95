import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  EyeOff,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  A4_CANVAS_PORTRAIT,
  canvasesToPdfOutput,
  canvasToBlob,
  confirmLargeFileOnMobile,
  createCanvas,
  releaseCanvasMemory,
  shareDocumentWhatsAppOrNative,
} from '../../utils/pdfCanvasCore';
import {
  loadBoundedCanvasFromSource,
  MAX_SAFE_IMAGE_DIM,
  yieldToUiThread,
} from '../../utils/safeImageRuntime';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { TargetKbSelector } from '../TargetKbSelector';
import { ToolPageShell } from './ToolPageShell';

interface PrivacyBlurExifViewProps {
  onBack: () => void;
}

type RedactEffect = 'pixelate' | 'blur' | 'solid-black';

interface RedactBox {
  id: number;
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  effect: RedactEffect;
  strength: number;
}

async function detectExifMetadata(file: File): Promise<{
  hasExif: boolean;
  details: string;
}> {
  try {
    const slice = file.slice(0, 131072);
    const bytes = new Uint8Array(await slice.arrayBuffer());
    const textDecoder = new TextDecoder('latin1');
    const headerStr = textDecoder.decode(bytes);
    const isJpeg = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
    const hasExifHeader = headerStr.includes('Exif\0\0') || headerStr.includes('http://ns.adobe.com/xap');
    const hasGps = headerStr.includes('GPS');

    if (hasExifHeader || hasGps) {
      const tags: string[] = [];
      if (hasExifHeader) tags.push('EXIF / Camera Info');
      if (hasGps) tags.push('GPS Coordinates');
      return {
        hasExif: true,
        details: `Detected ${tags.join(' & ')} (${(file.size / 1024).toFixed(0)} KB source) — will be 100% stripped on export.`,
      };
    }
    return {
      hasExif: false,
      details: isJpeg
        ? 'No EXIF GPS tags detected. Re-encoding guarantees zero hidden metadata.'
        : 'PNG / WebP canvas export guarantees 100% clean metadata-free file.',
    };
  } catch {
    return {
      hasExif: false,
      details: 'Canvas re-encode strips all camera/GPS metadata automatically.',
    };
  }
}

async function encodeImageTargetKb(
  canvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png',
  targetKb: number | null
): Promise<Blob> {
  if (!targetKb || mime === 'image/png') {
    return await canvasToBlob(canvas, mime, mime === 'image/jpeg' ? 0.94 : 1);
  }
  const targetBytes = targetKb * 1024;
  let lo = 0.15;
  let hi = 0.95;
  let bestBlob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) / 2;
    const probe = await canvasToBlob(canvas, 'image/jpeg', mid);
    bestBlob = probe;
    if (probe.size > targetBytes) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return bestBlob;
}

export const PrivacyBlurExifView: React.FC<PrivacyBlurExifViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [fileName, setFileName] = useState<string>('');
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [exifInfo, setExifInfo] = useState<{ hasExif: boolean; details: string } | null>(null);

  const [effect, setEffect] = useState<RedactEffect>('pixelate');
  const [strength, setStrength] = useState<number>(18);
  const [boxes, setBoxes] = useState<RedactBox[]>([]);
  const [dragBox, setDragBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragStartRef = useRef<{ nx: number; ny: number } | null>(null);

  const [outputMime, setOutputMime] = useState<'image/jpeg' | 'image/png'>('image/jpeg');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      releaseCanvasMemory(sourceCanvasRef.current);
      sourceCanvasRef.current = null;
    };
  }, []);

  const renderCompositeToCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement, includePreviewHandles: boolean) => {
      const src = sourceCanvasRef.current;
      if (!src || src.width === 0 || src.height === 0) return;

      targetCanvas.width = src.width;
      targetCanvas.height = src.height;
      const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(src, 0, 0);

      const allBoxes: Array<Omit<RedactBox, 'id'> & { isDraft?: boolean }> = [
        ...boxes,
        ...(dragBox ? [{ ...dragBox, effect, strength, isDraft: true }] : []),
      ];

      for (const b of allBoxes) {
        const px = Math.max(0, Math.round(b.x * src.width));
        const py = Math.max(0, Math.round(b.y * src.height));
        const pw = Math.max(4, Math.min(src.width - px, Math.round(b.w * src.width)));
        const ph = Math.max(4, Math.min(src.height - py, Math.round(b.h * src.height)));

        if (b.effect === 'solid-black') {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(px, py, pw, ph);
        } else if (b.effect === 'pixelate') {
          const block = Math.max(6, Math.round((b.strength / 18) * (Math.max(src.width, src.height) / 55)));
          const tinyW = Math.max(1, Math.round(pw / block));
          const tinyH = Math.max(1, Math.round(ph / block));
          const tiny = document.createElement('canvas');
          tiny.width = tinyW;
          tiny.height = tinyH;
          const tCtx = tiny.getContext('2d');
          if (tCtx) {
            tCtx.imageSmoothingEnabled = true;
            tCtx.drawImage(src, px, py, pw, ph, 0, 0, tinyW, tinyH);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(tiny, 0, 0, tinyW, tinyH, px, py, pw, ph);
            ctx.restore();
          }
          releaseCanvasMemory(tiny);
        } else {
          // Smooth blur pass via offscreen downscale+blur
          const blurRadius = Math.max(6, Math.round(b.strength * 0.9));
          ctx.save();
          ctx.beginPath();
          ctx.rect(px, py, pw, ph);
          ctx.clip();
          ctx.filter = `blur(${blurRadius}px)`;
          ctx.drawImage(
            src,
            Math.max(0, px - blurRadius),
            Math.max(0, py - blurRadius),
            Math.min(src.width - Math.max(0, px - blurRadius), pw + blurRadius * 2),
            Math.min(src.height - Math.max(0, py - blurRadius), ph + blurRadius * 2),
            Math.max(0, px - blurRadius),
            Math.max(0, py - blurRadius),
            Math.min(src.width - Math.max(0, px - blurRadius), pw + blurRadius * 2),
            Math.min(src.height - Math.max(0, py - blurRadius), ph + blurRadius * 2)
          );
          ctx.restore();
        }

        if (includePreviewHandles) {
          ctx.strokeStyle = b.isDraft ? '#F59E0B' : '#38BDF8';
          ctx.lineWidth = Math.max(2, Math.round(Math.max(src.width, src.height) / 380));
          ctx.setLineDash([8, 6]);
          ctx.strokeRect(px, py, pw, ph);
          ctx.setLineDash([]);
        }
      }
    },
    [boxes, dragBox, effect, strength]
  );

  useEffect(() => {
    if (displayCanvasRef.current && sourceCanvasRef.current) {
      renderCompositeToCanvas(displayCanvasRef.current, true);
    }
  }, [renderCompositeToCanvas, imgSize]);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (!confirmLargeFileOnMobile(file)) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const [meta, loaded] = await Promise.all([
        detectExifMetadata(file),
        loadBoundedCanvasFromSource(file, MAX_SAFE_IMAGE_DIM),
      ]);
      releaseCanvasMemory(sourceCanvasRef.current);
      sourceCanvasRef.current = loaded.canvas;
      setFileName(file.name);
      setExifInfo(meta);
      setBoxes([]);
      setDragBox(null);
      setImgSize({ w: loaded.width, h: loaded.height });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open selected image.';
      setErrorMsg(msg);
      void reportSystemError('Privacy Blur & EXIF Remover', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  const getNormalizedCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { nx, ny };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sourceCanvasRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { nx, ny } = getNormalizedCoords(e);
    dragStartRef.current = { nx, ny };
    setDragBox({ x: nx, y: ny, w: 0.01, h: 0.01 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStartRef.current) return;
    const { nx, ny } = getNormalizedCoords(e);
    const x0 = Math.min(dragStartRef.current.nx, nx);
    const y0 = Math.min(dragStartRef.current.ny, ny);
    const w = Math.max(0.015, Math.abs(nx - dragStartRef.current.nx));
    const h = Math.max(0.015, Math.abs(ny - dragStartRef.current.ny));
    setDragBox({ x: x0, y: y0, w, h });
  };

  const handlePointerUp = () => {
    if (dragBox && dragBox.w >= 0.018 && dragBox.h >= 0.018) {
      setBoxes((prev) => [
        ...prev,
        {
          id: Date.now() + Math.floor(Math.random() * 1000),
          x: dragBox.x,
          y: dragBox.y,
          w: dragBox.w,
          h: dragBox.h,
          effect,
          strength,
        },
      ]);
    }
    dragStartRef.current = null;
    setDragBox(null);
  };

  const handleAddQuickBar = () => {
    setBoxes((prev) => [
      ...prev,
      {
        id: Date.now(),
        x: 0.25,
        y: 0.44,
        w: 0.5,
        h: 0.12,
        effect,
        strength,
      },
    ]);
  };

  const handleExportCleanImage = async () => {
    if (!sourceCanvasRef.current) return;
    setBusy(true);
    setErrorMsg(null);
    const cleanCanvas = document.createElement('canvas');
    try {
      renderCompositeToCanvas(cleanCanvas, false);
      await yieldToUiThread();
      const blob = await encodeImageTargetKb(cleanCanvas, outputMime, targetKb);
      const ext = outputMime === 'image/png' ? 'png' : 'jpg';
      const base = (fileName || 'photo').replace(/\.[^.]+$/, '');
      await exportToolBlobSafely({
        toolName: 'Privacy Blur & EXIF Remover',
        data: blob,
        fileName: `${base}-Clean-Safe.${ext}`,
        mimeType: outputMime,
        source: 'edited',
        requireAuthForAction,
        consumeTrialOrRequirePro,
        onError: setErrorMsg,
      });
    } finally {
      releaseCanvasMemory(cleanCanvas);
      setBusy(false);
    }
  };

  const handleExportPdf = async () => {
    if (!sourceCanvasRef.current) return;
    setBusy(true);
    setErrorMsg(null);
    const cleanCanvas = document.createElement('canvas');
    const a4 = createCanvas(A4_CANVAS_PORTRAIT.width, A4_CANVAS_PORTRAIT.height, '#FFFFFF');
    try {
      renderCompositeToCanvas(cleanCanvas, false);
      await yieldToUiThread();
      const margin = 80;
      const maxW = A4_CANVAS_PORTRAIT.width - margin * 2;
      const maxH = A4_CANVAS_PORTRAIT.height - margin * 2;
      const scale = Math.min(maxW / cleanCanvas.width, maxH / cleanCanvas.height);
      const dw = cleanCanvas.width * scale;
      const dh = cleanCanvas.height * scale;
      a4.ctx.drawImage(
        cleanCanvas,
        (A4_CANVAS_PORTRAIT.width - dw) / 2,
        (A4_CANVAS_PORTRAIT.height - dh) / 2,
        dw,
        dh
      );
      const out = await canvasesToPdfOutput([a4.canvas], 'portrait');
      await exportToolPdfSafely({
        toolName: 'Privacy Blur & EXIF Remover',
        pdfBytes: out.pdfBytes,
        fileName: 'Gear95-Privacy-Protected.pdf',
        targetKb,
        source: 'edited',
        requireAuthForAction,
        consumeTrialOrRequirePro,
        onError: setErrorMsg,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create PDF.';
      setErrorMsg(msg);
      void reportSystemError('Privacy Blur & EXIF Remover', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      releaseCanvasMemory(cleanCanvas);
      releaseCanvasMemory(a4.canvas);
      setBusy(false);
    }
  };

  const handleShare = async () => {
    if (!sourceCanvasRef.current) return;
    const cleanCanvas = document.createElement('canvas');
    try {
      renderCompositeToCanvas(cleanCanvas, false);
      const blob = await canvasToBlob(cleanCanvas, 'image/jpeg', 0.92);
      await shareDocumentWhatsAppOrNative(
        'Privacy Protected Photo',
        'Faces/sensitive digits blurred & EXIF/GPS metadata stripped offline using Gear95.',
        blob,
        'Gear95-Clean-Safe.jpg'
      );
    } finally {
      releaseCanvasMemory(cleanCanvas);
    }
  };

  return (
    <ToolPageShell
      title="Face & Number Blur + EXIF Metadata Remover"
      subtitle="Hide faces, Aadhaar numbers, QR/barcodes, or vehicle plates with crisp Pixelate, Blur, or Solid Redaction bars — while stripping hidden camera GPS/EXIF metadata automatically."
      icon={EyeOff}
      accentClass="bg-rose-50 text-rose-600"
      badgeText="100% Offline • <=1600px Safe RAM • Zero GPS/EXIF Leaks"
      onBack={onBack}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileSelected(e.target.files?.[0])}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-rose-200 bg-rose-50/50 py-4 text-sm font-extrabold text-rose-700 hover:bg-rose-50"
            >
              <Upload className="h-5 w-5" />
              <span>{imgSize.w > 0 ? `Change Photo (${fileName})` : 'Upload Photo to Protect'}</span>
            </button>

            {exifInfo && (
              <div
                className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs font-bold ${
                  exifInfo.hasExif
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {exifInfo.hasExif ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                )}
                <span>{exifInfo.details}</span>
              </div>
            )}

            <div>
              <span className="mb-1.5 block text-xs font-extrabold text-slate-800">
                Redaction / Blur Mode (Drag directly on photo →)
              </span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'pixelate', label: 'Pixelate' },
                  { id: 'blur', label: 'Smooth Blur' },
                  { id: 'solid-black', label: 'Solid Bar' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setEffect(m.id as RedactEffect)}
                    className={`rounded-xl py-2 text-xs font-bold ${
                      effect === m.id
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'border border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {effect !== 'solid-black' && (
              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Strength / Block Size</span>
                  <span className="text-rose-600">{strength}</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={36}
                  value={strength}
                  onChange={(e) => setStrength(Number(e.target.value))}
                  className="w-full accent-rose-600"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={!imgSize.w}
                onClick={handleAddQuickBar}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5 text-rose-500" />
                <span>Add Center Strip</span>
              </button>
              <button
                type="button"
                disabled={boxes.length === 0}
                onClick={() => setBoxes((prev) => prev.slice(0, -1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Undo Last</span>
              </button>
              <button
                type="button"
                disabled={boxes.length === 0}
                onClick={() => setBoxes([])}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear ({boxes.length})</span>
              </button>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-xs font-bold text-slate-700">Export Format:</span>
              <div className="flex gap-1.5">
                {(['image/jpeg', 'image/png'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setOutputMime(m)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                      outputMime === m
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {m === 'image/jpeg' ? 'JPG' : 'PNG'}
                  </button>
                ))}
              </div>
            </div>

            <TargetKbSelector targetKb={targetKb} onChange={setTargetKb} compact />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={!imgSize.w || busy}
                onClick={() => void handleExportCleanImage()}
                className="rounded-xl bg-rose-600 px-4 py-3 text-xs font-extrabold text-white shadow-xs hover:bg-rose-700 disabled:opacity-40"
              >
                Download Clean {outputMime === 'image/png' ? 'PNG' : 'JPG'}
              </button>
              <button
                type="button"
                disabled={!imgSize.w || busy}
                onClick={() => void handleExportPdf()}
                className="rounded-xl bg-slate-900 px-4 py-3 text-xs font-extrabold text-white shadow-xs hover:bg-slate-800 disabled:opacity-40"
              >
                Download A4 PDF
              </button>
            </div>

            {imgSize.w > 0 && (
              <button
                type="button"
                onClick={() => void handleShare()}
                className="w-full rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-extrabold text-emerald-700 hover:bg-emerald-100"
              >
                Share Metadata-Free Photo
              </button>
            )}

            {errorMsg && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
                {errorMsg}
              </div>
            )}
          </div>
        </div>

        {/* Interactive Canvas Column */}
        <div className="lg:col-span-7">
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">
                Interactive Blur / Pixelate Canvas {imgSize.w > 0 ? `(${imgSize.w}×${imgSize.h})` : ''}
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                Touch / drag anywhere to hide details
              </span>
            </div>

            {imgSize.w > 0 ? (
              <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-slate-100/70 p-2">
                <canvas
                  ref={displayCanvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="max-h-[560px] max-w-full cursor-crosshair touch-none rounded-xl shadow-xs"
                />
              </div>
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[360px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-8 text-center hover:border-rose-300"
              >
                <EyeOff className="mb-3 h-10 w-10 text-rose-400" />
                <div className="text-sm font-extrabold text-slate-800">
                  Select a Photo or ID Card Screenshot
                </div>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Click & drag to cover faces, Aadhaar digits, or mobile numbers. Even exporting with
                  0 boxes strips all hidden EXIF & GPS location metadata cleanly.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
};
export default PrivacyBlurExifView;
