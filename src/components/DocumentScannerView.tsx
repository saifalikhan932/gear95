import React, { useRef, useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera as CameraIcon,
  Download,
  FileEdit,
  ImagePlus,
  Loader2,
  RotateCw,
  ScanLine,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PDFDocument, PageSizes } from 'pdf-lib';
import { isNativeApp } from '../utils/nativeFile';
import { applyTargetKbToPdf } from '../utils/pdfTools';
import { downloadBytes } from '../utils/pdfWorker';
import { hapticTap } from '../utils/haptics';
import { reportSystemError } from '../utils/systemErrorTracker';
import { useAuth } from '../contexts/AuthContext';
import { TargetKbSelector } from './TargetKbSelector';

type ScanFilter = 'enhance' | 'bw' | 'grayscale' | 'original';

interface ScannedPage {
  id: string;
  originalDataUrl: string;
  processedDataUrl: string;
  filter: ScanFilter;
  rotation: number;
}

interface DocumentScannerViewProps {
  onBack: () => void;
  onOpenInEditor: (bytes: Uint8Array, fileName: string) => void;
}

async function processScannedImage(
  dataUrl: string,
  filter: ScanFilter,
  rotation: number
): Promise<string> {
  const img = new Image();
  img.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to decode scanned image'));
  });

  const maxDim = 1800;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const srcW = Math.max(1, Math.round(img.naturalWidth * scale));
  const srcH = Math.max(1, Math.round(img.naturalHeight * scale));

  const rotated = rotation % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = rotated ? srcH : srcW;
  canvas.height = rotated ? srcW : srcH;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return dataUrl;

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
  ctx.restore();

  if (filter !== 'original') {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];

      if (filter === 'enhance') {
        // Boost document contrast and lift paper highlights
        const factor = 1.28;
        d[i] = Math.min(255, Math.max(0, factor * (r - 128) + 136));
        d[i + 1] = Math.min(255, Math.max(0, factor * (g - 128) + 136));
        d[i + 2] = Math.min(255, Math.max(0, factor * (b - 128) + 136));
      } else if (filter === 'grayscale') {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const c = Math.min(255, Math.max(0, 1.22 * (lum - 128) + 134));
        d[i] = c;
        d[i + 1] = c;
        d[i + 2] = c;
      } else if (filter === 'bw') {
        // High-contrast B&W document curve: clean white paper, sharp dark ink
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        let out: number;
        if (lum > 168) out = 255;
        else if (lum < 88) out = 18;
        else out = Math.min(255, Math.max(0, ((lum - 88) / 80) * 237 + 18));
        d[i] = out;
        d[i + 1] = out;
        d[i + 2] = out;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const outUrl = canvas.toDataURL('image/jpeg', 0.88);
  canvas.width = 0;
  canvas.height = 0;
  return outUrl;
}

export const DocumentScannerView: React.FC<DocumentScannerViewProps> = ({
  onBack,
  onOpenInEditor,
}) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [defaultFilter, setDefaultFilter] = useState<ScanFilter>('enhance');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);

  const addDataUrlAsPage = async (rawDataUrl: string) => {
    const processed = await processScannedImage(rawDataUrl, defaultFilter, 0);
    setPages((prev) => [
      ...prev,
      {
        id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        originalDataUrl: rawDataUrl,
        processedDataUrl: processed,
        filter: defaultFilter,
        rotation: 0,
      },
    ]);
  };

  const captureWithCamera = async (source: 'camera' | 'photos') => {
    hapticTap('medium');
    setErrorMsg(null);
    if (!requireAuthForAction()) return;

    if (!isNativeApp()) {
      fallbackInputRef.current?.click();
      return;
    }

    try {
      const photo = await Camera.getPhoto({
        quality: 92,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
        correctOrientation: true,
      });

      if (photo.dataUrl) {
        setBusy(true);
        await addDataUrlAsPage(photo.dataUrl);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && !/cancel/i.test(msg)) {
        setErrorMsg('Camera capture unavailable. You can pick an image from your gallery.');
        void reportSystemError('Document Scanner', msg, err instanceof Error ? err.stack : undefined);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFallbackFiles = async (fileList: FileList) => {
    if (!requireAuthForAction()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      for (const file of Array.from(fileList)) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('Failed to read image'));
          reader.readAsDataURL(file);
        });
        await addDataUrlAsPage(dataUrl);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load image.';
      setErrorMsg(msg);
      void reportSystemError('Document Scanner', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  const updatePageTransform = async (id: string, filter: ScanFilter, rotation: number) => {
    hapticTap('light');
    const target = pages.find((p) => p.id === id);
    if (!target) return;
    const processed = await processScannedImage(target.originalDataUrl, filter, rotation);
    setPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, filter, rotation, processedDataUrl: processed } : p
      )
    );
  };

  const applyFilterToAll = async (filter: ScanFilter) => {
    hapticTap('light');
    setDefaultFilter(filter);
    if (pages.length === 0) return;
    setBusy(true);
    try {
      const updated = await Promise.all(
        pages.map(async (p) => ({
          ...p,
          filter,
          processedDataUrl: await processScannedImage(p.originalDataUrl, filter, p.rotation),
        }))
      );
      setPages(updated);
    } finally {
      setBusy(false);
    }
  };

  const buildPdfBytes = async (): Promise<Uint8Array> => {
    const doc = await PDFDocument.create();
    const [a4W, a4H] = PageSizes.A4;
    const margin = 18;

    for (const p of pages) {
      const imgBytes = await fetch(p.processedDataUrl).then((r) => r.arrayBuffer());
      const embedded = await doc.embedJpg(imgBytes);
      const isLandscape = embedded.width > embedded.height;
      const pw = isLandscape ? a4H : a4W;
      const ph = isLandscape ? a4W : a4H;

      const page = doc.addPage([pw, ph]);
      const availW = pw - margin * 2;
      const availH = ph - margin * 2;
      const ratio = Math.min(availW / embedded.width, availH / embedded.height);
      const drawW = embedded.width * ratio;
      const drawH = embedded.height * ratio;

      page.drawImage(embedded, {
        x: (pw - drawW) / 2,
        y: (ph - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }

    return await doc.save();
  };

  const handleSavePdf = async () => {
    if (pages.length === 0) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    setBusy(true);
    try {
      const bytes = await buildPdfBytes();
      const finalBytes = await applyTargetKbToPdf(bytes, targetKb);
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadBytes(finalBytes, `Gear95-Scan-${stamp}.pdf`, 'application/pdf', 'scanned');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build scanned PDF.';
      setErrorMsg(msg);
      void reportSystemError('Document Scanner', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenInEditor = async () => {
    if (pages.length === 0) return;
    hapticTap('medium');
    if (!requireAuthForAction()) return;
    setBusy(true);
    try {
      const bytes = await buildPdfBytes();
      const stamp = new Date().toISOString().slice(0, 10);
      onOpenInEditor(bytes, `Gear95-Scan-${stamp}.pdf`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to open scan in editor.';
      setErrorMsg(msg);
      void reportSystemError('Document Scanner', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={`mx-auto max-w-4xl px-4 py-6 sm:px-6 ${isNativeApp() ? 'pb-28' : 'pb-12'}`}>
      <input
        ref={fallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFallbackFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <button
        type="button"
        onClick={() => {
          hapticTap('light');
          onBack();
        }}
        className="mb-5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back</span>
      </button>

      {/* Header */}
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white shadow-lg shadow-blue-600/25">
          <ScanLine className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
          Scan Document to PDF
        </h1>
        <p className="mt-1 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
          Capture pages, enhance contrast or B&amp;W clarity, reorder, and export a multi-page PDF.
        </p>
      </div>

      {/* Capture Buttons */}
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => captureWithCamera('camera')}
          className="flex items-center justify-center gap-2.5 rounded-2xl bg-[#2563EB] px-5 py-4 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-50"
        >
          <CameraIcon className="h-5 w-5" />
          <span>{pages.length > 0 ? 'Scan Another Page' : 'Capture with Camera'}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => captureWithCamera('photos')}
          className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-bold text-slate-800 shadow-xs transition-all hover:border-blue-300 hover:bg-blue-50/40 active:scale-[0.98] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          <ImagePlus className="h-5 w-5 text-[#2563EB] dark:text-blue-400" />
          <span>Import from Gallery</span>
        </button>
      </div>

      {/* Global Filter Bar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/70">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
          <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
          Filter:
        </span>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'enhance' as const, label: 'Auto Enhance' },
            { id: 'bw' as const, label: 'B&W Doc' },
            { id: 'grayscale' as const, label: 'Grayscale' },
            { id: 'original' as const, label: 'Original' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => applyFilterToAll(f.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                defaultFilter === f.id
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {busy && (
        <div className="mt-6 flex items-center justify-center gap-2 text-sm font-semibold text-[#2563EB]">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Processing scan...</span>
        </div>
      )}

      {/* Scanned Pages Grid */}
      {pages.length > 0 && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pages.map((p, idx) => (
              <div
                key={p.id}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="relative flex h-56 items-center justify-center overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-950">
                  <img
                    src={p.processedDataUrl}
                    alt={`Scanned page ${idx + 1}`}
                    className="max-h-full max-w-full object-contain"
                  />
                  <span className="absolute left-2 top-2 rounded-lg bg-slate-900/75 px-2 py-0.5 text-[11px] font-bold text-white">
                    Page {idx + 1}
                  </span>
                </div>

                {/* Per-page controls */}
                <div className="mt-3 flex items-center justify-between gap-1">
                  <select
                    value={p.filter}
                    onChange={(e) =>
                      updatePageTransform(p.id, e.target.value as ScanFilter, p.rotation)
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="enhance">Auto Enhance</option>
                    <option value="bw">B&amp;W Doc</option>
                    <option value="grayscale">Grayscale</option>
                    <option value="original">Original</option>
                  </select>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        hapticTap('light');
                        setPages((prev) => {
                          const next = [...prev];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          return next;
                        });
                      }}
                      title="Move up"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pages.length - 1}
                      onClick={() => {
                        hapticTap('light');
                        setPages((prev) => {
                          const next = [...prev];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          return next;
                        });
                      }}
                      title="Move down"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePageTransform(p.id, p.filter, (p.rotation + 90) % 360)
                      }
                      title="Rotate 90°"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        hapticTap('light');
                        setPages((prev) => prev.filter((item) => item.id !== p.id));
                      }}
                      title="Delete page"
                      className="rounded-lg border border-red-100 bg-red-50 p-1.5 text-red-600 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Target File Size Control + Export / Open Actions */}
          <div className="mt-6">
            <TargetKbSelector compact targetKb={targetKb} onChange={setTargetKb} />
          </div>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              disabled={busy}
              onClick={handleSavePdf}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-6 py-4 text-sm font-bold text-white shadow-lg shadow-blue-600/25 hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Save {pages.length}-Page Scan as PDF</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleOpenInEditor}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-6 py-4 text-sm font-bold text-blue-700 hover:bg-blue-100 active:scale-[0.98] disabled:opacity-50 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <FileEdit className="h-4 w-4" />
              <span>Open Scan in PDF Editor</span>
            </button>
          </div>
        </>
      )}
    </main>
  );
};
