import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import {
  ArrowLeft,
  Camera as CameraIcon,
  CreditCard,
  Download,
  ImagePlus,
  Loader2,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isNativeApp } from '../utils/nativeFile';
import { applyTargetKbToPdf } from '../utils/pdfTools';
import { hapticTap } from '../utils/haptics';
import { reportSystemError } from '../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../utils/toolExportHelper';
import { TargetKbSelector } from './TargetKbSelector';
import {
  generateIdCardA4Sheet,
  type IdCardSheetResult,
  type IdCardSideInput,
  type NormalizedCrop,
} from '../utils/indianPdfTools';

interface IdCardPrintToolViewProps {
  onBack: () => void;
}

const DEFAULT_CROP: NormalizedCrop = { left: 0, top: 0, right: 0, bottom: 0 };

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export const IdCardPrintToolView: React.FC<IdCardPrintToolViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [front, setFront] = useState<IdCardSideInput | null>(null);
  const [back, setBack] = useState<IdCardSideInput | null>(null);
  const [copies, setCopies] = useState<1 | 2 | 3 | 4>(1);
  const [showCutLines, setShowCutLines] = useState(true);
  const [cleanBackground, setCleanBackground] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [rendering, setRendering] = useState(false);
  const [sheetResult, setSheetResult] = useState<IdCardSheetResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!front) {
      setSheetResult(null);
      return;
    }
    let cancelled = false;
    setRendering(true);
    setErrorMsg(null);
    generateIdCardA4Sheet({
      front,
      back,
      copies,
      showCutLines,
      cleanBackground,
    })
      .then((res) => {
        if (!cancelled) {
          setSheetResult(res);
          setRendering(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Unable to render A4 print sheet.';
          setErrorMsg(msg);
          setRendering(false);
          void reportSystemError('ID Card A4 Print', msg, err instanceof Error ? err.stack : undefined);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [front, back, copies, showCutLines, cleanBackground]);

  const handlePickSide = async (side: 'front' | 'back', useCamera: boolean) => {
    hapticTap('medium');
    if (!requireAuthForAction()) return;
    setErrorMsg(null);

    if (useCamera && isNativeApp()) {
      try {
        const photo = await Camera.getPhoto({
          quality: 95,
          allowEditing: false,
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Prompt,
          correctOrientation: true,
        });
        if (photo.dataUrl) {
          const payload: IdCardSideInput = { dataUrl: photo.dataUrl, rotation: 0, crop: { ...DEFAULT_CROP } };
          if (side === 'front') setFront(payload);
          else setBack(payload);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg && !/cancel/i.test(msg)) {
          setErrorMsg('Camera capture unavailable. Pick an image file instead.');
        }
      }
      return;
    }

    if (side === 'front') frontInputRef.current?.click();
    else backInputRef.current?.click();
  };

  const handleFileChange = async (side: 'front' | 'back', file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const payload: IdCardSideInput = { dataUrl, rotation: 0, crop: { ...DEFAULT_CROP } };
      if (side === 'front') setFront(payload);
      else setBack(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read photo.';
      setErrorMsg(msg);
      void reportSystemError('ID Card A4 Print', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  const handleDownloadPdf = async () => {
    if (!sheetResult) return;
    await exportToolPdfSafely({
      toolName: 'ID Card A4 Print',
      pdfBytes: sheetResult.pdfBytes,
      fileName: `Gear95-ID-Card-A4-${copies}x.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!sheetResult) return;
    await exportToolBlobSafely({
      toolName: 'ID Card A4 Print',
      data: sheetResult.jpgBlob,
      fileName: `Gear95-ID-Card-A4-${copies}x.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const renderSideCard = (
    title: string,
    side: 'front' | 'back',
    data: IdCardSideInput | null,
    setter: React.Dispatch<React.SetStateAction<IdCardSideInput | null>>
  ) => (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700 dark:bg-slate-800/40">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          {title}
        </span>
        {data && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setter((prev) => (prev ? { ...prev, rotation: (prev.rotation + 90) % 360 } : prev))
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RotateCw className="h-3 w-3" />
              Rotate
            </button>
            <button
              type="button"
              onClick={() => setter(null)}
              className="rounded-lg bg-red-50 p-1.5 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-400"
              aria-label={`Remove ${title}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {!data ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-blue-300 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-900">
          <CreditCard className="mb-2 h-8 w-8 text-[#2563EB]" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Upload {title} (Aadhaar / PAN / Voter ID)
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {isNativeApp() && (
              <button
                type="button"
                onClick={() => void handlePickSide(side, true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white"
              >
                <CameraIcon className="h-3.5 w-3.5" />
                Camera
              </button>
            )}
            <button
              type="button"
              onClick={() => void handlePickSide(side, false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-[#2563EB]"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Choose Photo
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Interactive Crop Box Preview */}
          <div className="relative mx-auto flex aspect-[85.6/54] w-full max-w-sm items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
            <img
              src={data.dataUrl}
              alt={title}
              className="max-h-full max-w-full object-contain transition-transform"
              style={{ transform: `rotate(${data.rotation}deg)` }}
            />
            {/* Crop Overlay Frame */}
            <div
              className="pointer-events-none absolute border-2 border-blue-400 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
              style={{
                left: `${data.crop.left * 100}%`,
                top: `${data.crop.top * 100}%`,
                right: `${data.crop.right * 100}%`,
                bottom: `${data.crop.bottom * 100}%`,
              }}
            />
          </div>

          {/* 4-Edge Crop Sliders */}
          <div className="grid grid-cols-2 gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {(
              [
                { key: 'left', label: 'Left Crop' },
                { key: 'right', label: 'Right Crop' },
                { key: 'top', label: 'Top Crop' },
                { key: 'bottom', label: 'Bottom Crop' },
              ] as const
            ).map((edge) => (
              <label key={edge.key} className="flex flex-col gap-0.5">
                <span className="flex justify-between">
                  <span>{edge.label}</span>
                  <span>{Math.round(data.crop[edge.key] * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={0.35}
                  step={0.01}
                  value={data.crop[edge.key]}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setter((prev) =>
                      prev ? { ...prev, crop: { ...prev.crop, [edge.key]: val } } : prev
                    );
                  }}
                  className="accent-[#2563EB]"
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <main className={`mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 ${isNativeApp() ? 'pb-28' : 'pb-12'}`}>
      <input
        ref={frontInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFileChange('front', e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={backInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFileChange('back', e.target.files?.[0]);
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
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
          <CreditCard className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
          ID Card A4 Print Sheet Maker
        </h1>
        <p className="mt-1.5 max-w-xl text-xs text-slate-600 sm:text-sm dark:text-slate-400">
          Place Aadhaar, PAN, or Voter ID Front &amp; Back side-by-side at exact PVC size (85.6mm × 54mm) on a 300-DPI A4 sheet.
        </p>
        <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
          <ShieldCheck className="h-4 w-4" />
          100% Offline • Exact ISO 85.6×54mm Scale
        </span>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-lg shadow-slate-200/50 sm:p-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-4 md:grid-cols-2">
          {renderSideCard('Front Side', 'front', front, setFront)}
          {renderSideCard('Back Side (Optional)', 'back', back, setBack)}
        </div>

        {/* Sheet Settings */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Copies on A4 Page:
            </span>
            {([1, 2, 3, 4] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCopies(n)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  copies === n
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {n} {n === 1 ? 'Copy' : 'Copies'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={cleanBackground}
                onChange={(e) => setCleanBackground(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Whiten Card Shadows</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={showCutLines}
                onChange={(e) => setShowCutLines(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Cut Guides</span>
            </label>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        {/* High-Resolution Preview-First Sheet */}
        {front && (
          <div className="mt-6 border-t border-slate-200 pt-6 dark:border-slate-800">
            <div className="mb-4">
              <TargetKbSelector compact targetKb={targetKb} onChange={setTargetKb} />
            </div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Live 300-DPI A4 Print Preview
                </h2>
                <p className="text-xs text-slate-500">
                  2480 × 3508 px A4 • Exact 85.6mm × 54mm per card • Zero Watermark
                </p>
              </div>
              {sheetResult && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-blue-600/20 hover:bg-[#1D4ED8]"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download Print PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadJpg()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-bold text-[#2563EB] hover:bg-blue-100"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download 300-DPI JPG</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex justify-center rounded-2xl border border-slate-200 bg-slate-100 p-4 dark:border-slate-800 dark:bg-slate-950">
              {rendering ? (
                <div className="flex h-64 items-center gap-2 text-xs font-bold text-[#2563EB]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Building 300-DPI A4 Sheet...</span>
                </div>
              ) : (
                sheetResult && (
                  <img
                    src={sheetResult.previewDataUrl}
                    alt="ID Card 300 DPI A4 Sheet Preview"
                    className="max-h-[540px] w-auto rounded-lg border border-slate-300 bg-white shadow-md"
                  />
                )
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
