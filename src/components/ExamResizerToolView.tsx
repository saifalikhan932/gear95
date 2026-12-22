import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  RotateCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isNativeApp } from '../utils/nativeFile';
import { downloadBytes } from '../utils/pdfWorker';
import { hapticNotify, hapticTap } from '../utils/haptics';
import { reportSystemError } from '../utils/systemErrorTracker';
import { MAX_SAFE_IMAGE_DIM, fileToBoundedDataUrl } from '../utils/safeImageRuntime';
import { resizeImageToExactKb, type ResizedPhotoResult } from '../utils/indianPdfTools';

interface ExamResizerToolViewProps {
  onBack: () => void;
}

interface ExamPreset {
  id: string;
  label: string;
  sublabel: string;
  width: number;
  height: number;
  minKb: number;
  maxKb: number;
  cleanSignature: boolean;
}

const EXAM_PRESETS: ExamPreset[] = [
  {
    id: 'passport',
    label: 'Passport Photo (20KB–50KB)',
    sublabel: '200 × 230 px • SSC / UPSC / IBPS / Railway',
    width: 200,
    height: 230,
    minKb: 20,
    maxKb: 50,
    cleanSignature: false,
  },
  {
    id: 'signature',
    label: 'Signature (10KB–20KB)',
    sublabel: '140 × 60 px • SSC / UPSC / MPPSC / Vyapam',
    width: 140,
    height: 60,
    minKb: 10,
    maxKb: 20,
    cleanSignature: true,
  },
  {
    id: 'mppsc-photo',
    label: 'MPPSC / State Photo (20KB–50KB)',
    sublabel: '240 × 320 px • State PSC & Vyapam',
    width: 240,
    height: 320,
    minKb: 20,
    maxKb: 50,
    cleanSignature: false,
  },
  {
    id: 'custom',
    label: 'Custom Dimensions & KB',
    sublabel: 'Set any exact Width, Height & KB target',
    width: 300,
    height: 300,
    minKb: 15,
    maxKb: 40,
    cleanSignature: false,
  },
];

export const ExamResizerToolView: React.FC<ExamResizerToolViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [presetId, setPresetId] = useState<string>('passport');
  const [widthPx, setWidthPx] = useState<number>(200);
  const [heightPx, setHeightPx] = useState<number>(230);
  const [minKb, setMinKb] = useState<number>(20);
  const [maxKb, setMaxKb] = useState<number>(50);
  const [cleanSig, setCleanSig] = useState<boolean>(false);
  const [fitMode, setFitMode] = useState<'cover' | 'contain'>('cover');
  const [rotation, setRotation] = useState<number>(0);

  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState<string>('gear95-exam');
  const [sourceKb, setSourceKb] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ResizedPhotoResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectPreset = (p: ExamPreset) => {
    hapticTap('light');
    setPresetId(p.id);
    setWidthPx(p.width);
    setHeightPx(p.height);
    setMinKb(p.minKb);
    setMaxKb(p.maxKb);
    setCleanSig(p.cleanSignature);
    setFitMode(p.cleanSignature ? 'contain' : 'cover');
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    setSourceName(file.name.replace(/\.[^.]+$/, ''));
    setSourceKb(Number((file.size / 1024).toFixed(1)));
    try {
      const boundedUrl = await fileToBoundedDataUrl(file, MAX_SAFE_IMAGE_DIM, 'image/jpeg', 0.94);
      setSourceUrl(boundedUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not read the selected image.';
      setErrorMsg(msg);
      void reportSystemError('Exam Photo Resizer', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  useEffect(() => {
    if (!sourceUrl) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setErrorMsg(null);
    resizeImageToExactKb(sourceUrl, widthPx, heightPx, minKb, maxKb, {
      rotation,
      fitMode,
      cleanSignature: cleanSig,
      sharpen: true,
    })
      .then((res) => {
        if (!cancelled) {
          setResult(res);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to resize image.';
          setErrorMsg(msg);
          setBusy(false);
          void reportSystemError('Exam Photo Resizer', msg, err instanceof Error ? err.stack : undefined);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sourceUrl, widthPx, heightPx, minKb, maxKb, rotation, fitMode, cleanSig]);

  const handleDownload = async () => {
    if (!result) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const tag = presetId === 'signature' ? 'signature' : 'photo';
      await downloadBytes(result.blob, `${sourceName}-${tag}-${result.kb}kb.jpg`, 'image/jpeg');
      hapticNotify('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export exam image.';
      setErrorMsg(msg);
      void reportSystemError('Exam Photo Resizer', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  return (
    <main className={`mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8 ${isNativeApp() ? 'pb-28' : 'pb-12'}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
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
        <span>All PDF Tools</span>
      </button>

      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
          <UserCheck className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
          Sarkari Exam Photo &amp; Signature KB Resizer
        </h1>
        <p className="mt-1.5 max-w-xl text-xs text-slate-600 sm:text-sm dark:text-slate-400">
          1-click SSC, UPSC, MPPSC &amp; Vyapam exact-KB binary search compression with sharp faces &amp; clean signatures.
        </p>
        <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
          <ShieldCheck className="h-4 w-4" />
          100% Offline • Instant Portal-Exact JPEG
        </span>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-lg shadow-slate-200/50 sm:p-7 dark:border-slate-800 dark:bg-slate-900">
        {/* 1-Click Exam Presets */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {EXAM_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPreset(p)}
              className={`rounded-2xl border p-3.5 text-left transition ${
                presetId === p.id
                  ? 'border-[#2563EB] bg-blue-50/80 shadow-xs'
                  : 'border-slate-200 bg-slate-50/70 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800/40'
              }`}
            >
              <div className="text-xs font-extrabold text-slate-900 dark:text-white">{p.label}</div>
              <div className="mt-0.5 text-[11px] font-medium text-slate-500">{p.sublabel}</div>
            </button>
          ))}
        </div>

        {/* Fine-Tuning Controls */}
        <div className="mt-4 grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-4 dark:bg-slate-800/50">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Width (px)
            <input
              type="number"
              min={40}
              max={2000}
              value={widthPx}
              onChange={(e) => {
                setPresetId('custom');
                setWidthPx(Math.max(40, Number(e.target.value) || 200));
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Height (px)
            <input
              type="number"
              min={40}
              max={2000}
              value={heightPx}
              onChange={(e) => {
                setPresetId('custom');
                setHeightPx(Math.max(40, Number(e.target.value) || 230));
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Min KB
            <input
              type="number"
              min={2}
              max={1000}
              value={minKb}
              onChange={(e) => {
                setPresetId('custom');
                setMinKb(Math.max(2, Number(e.target.value) || 10));
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Max KB
            <input
              type="number"
              min={4}
              max={2000}
              value={maxKb}
              onChange={(e) => {
                setPresetId('custom');
                setMaxKb(Math.max(4, Number(e.target.value) || 50));
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
        </div>

        {/* Upload Dropzone */}
        <div
          onClick={() => {
            if (!requireAuthForAction()) return;
            fileInputRef.current?.click();
          }}
          className="mt-5 cursor-pointer rounded-2xl border-2 border-dashed border-blue-300 bg-slate-50/70 p-7 text-center transition hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800/40"
        >
          <ImagePlus className="mx-auto mb-2 h-8 w-8 text-[#2563EB]" />
          <p className="text-sm font-bold text-slate-800 dark:text-white">
            {sourceUrl ? 'Replace Photo / Signature Image' : 'Select Passport Photo or Signature'}
          </p>
          <p className="mt-1 text-xs text-slate-500">JPG, PNG, or mobile camera photo</p>
        </div>

        {sourceUrl && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:bg-slate-800/50 dark:text-slate-200">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => setFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
              >
                Framing: {fitMode === 'cover' ? 'Fill Crop' : 'Fit Whole Image'}
              </button>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={cleanSig}
                  onChange={(e) => setCleanSig(e.target.checked)}
                  className="rounded accent-[#2563EB]"
                />
                <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>Whiten Paper &amp; Darken Ink</span>
              </label>
            </div>
            <span className="text-slate-500">Original: {sourceKb} KB</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Live Result Card */}
        {sourceUrl && (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 dark:border-emerald-900 dark:bg-emerald-950/20">
            {busy ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs font-bold text-[#2563EB]">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Compressing to exact {minKb}KB–{maxKb}KB target...</span>
              </div>
            ) : (
              result && (
                <div className="flex flex-col items-center justify-between gap-5 sm:flex-row">
                  <div className="flex items-center gap-4">
                    <div className="flex h-36 w-36 items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-white p-2 shadow-sm">
                      <img
                        src={result.dataUrl}
                        alt="Resized exam output preview"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="space-y-1 text-left">
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>
                          {result.inRange ? 'Exact KB Range Ready' : 'Compressed Best Match'}
                        </span>
                      </div>
                      <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {result.kb} KB
                      </div>
                      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Exact Size: {result.width} × {result.height} px • JPG
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Target Window: {minKb} KB – {maxKb} KB
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDownload()}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-3 text-xs font-bold text-white shadow-md shadow-blue-600/20 hover:bg-[#1D4ED8]"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download Portal-Ready JPG</span>
                  </button>
                </div>
              )
            )}
          </div>
        )}
      </div>
    </main>
  );
};
