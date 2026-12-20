import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileImage,
  FileUp,
  Gauge,
  Share2,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes, formatFileSize } from '../../utils/pdfWorker';
import { applyTargetKbToPdf } from '../../utils/pdfTools';
import { shareDocumentWhatsAppOrNative } from '../../utils/pdfCanvasCore';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import {
  removePhotoBackgroundAndEnhance,
  type BgReplaceMode,
  type PhotoBgRemoveResult,
} from '../../utils/photoBgRemover';
import { ToolPageShell } from './ToolPageShell';

interface PhotoBgRemoverViewProps {
  onBack: () => void;
}

const TARGET_KB_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: 'Original', value: null },
  { label: '50 KB', value: 50 },
  { label: '100 KB', value: 100 },
  { label: '200 KB', value: 200 },
];

export const PhotoBgRemoverView: React.FC<PhotoBgRemoverViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [sourceDataUrl, setSourceDataUrl] = useState<string>('');
  const [sourceName, setSourceName] = useState<string>('photo');
  const [bgMode, setBgMode] = useState<BgReplaceMode>('transparent');
  const [customBgHex, setCustomBgHex] = useState('#F1F5F9');
  const [sensitivityPct, setSensitivityPct] = useState(46);
  const [hdEnhance, setHdEnhance] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [customKbInput, setCustomKbInput] = useState('150');
  const [customKbMode, setCustomKbMode] = useState(false);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<PhotoBgRemoveResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErr('');
    setSourceName(file.name.replace(/\.[a-z0-9]+$/i, '') || 'photo');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!sourceDataUrl) return;
    let active = true;
    const t = setTimeout(() => {
      setBusy(true);
      removePhotoBackgroundAndEnhance({
        sourceDataUrl,
        bgMode,
        customBgHex,
        sensitivityPct,
        hdEnhance,
        targetKb,
      })
        .then((res) => {
          if (active) setResult(res);
        })
        .catch((e) => {
          if (active) {
            setErr(e instanceof Error ? e.message : 'Unable to process photo background.');
          }
        })
        .finally(() => {
          if (active) setBusy(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [sourceDataUrl, bgMode, customBgHex, sensitivityPct, hdEnhance, targetKb]);

  const handleDownloadImage = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(
      result.outputBlob,
      `${sourceName}-bg-removed.${result.extension}`,
      result.mimeType,
      'converted'
    );
    hapticNotify('success');
  };

  const handleDownloadPdf = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    const pdfBytes = await applyTargetKbToPdf(result.pdfOutput.pdfBytes, targetKb);
    await downloadBytes(pdfBytes, `${sourceName}-studio-a4.pdf`, 'application/pdf', 'converted');
    hapticNotify('success');
  };

  const handleShare = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await shareDocumentWhatsAppOrNative(
      `${sourceName}-bg-removed.${result.extension}`,
      'Processed 100% offline with Gear95 Photo BG Remover & HD Enhancer',
      result.outputBlob,
      `${sourceName}-bg-removed.${result.extension}`
    );
  };

  return (
    <ToolPageShell
      title="1-Click Photo Background Remover & HD Enhancer"
      subtitle="Remove backgrounds from portraits, ID photos, or products cleanly offline. Switch between Transparent PNG, Pure White, Passport Blue, or Custom Color, boost sharpness with HD Enhancer, and hit any exact Target KB size."
      icon={Wand2}
      accentClass="bg-purple-50 text-purple-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Controls Panel */}
        <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileRef.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-purple-300 bg-purple-50/70 px-4 py-4 text-sm font-extrabold text-purple-700 hover:bg-purple-100/70"
          >
            <FileUp className="h-5 w-5" />
            <span>{sourceDataUrl ? 'Choose Another Photo' : 'Upload Portrait / ID / Product Photo'}</span>
          </button>

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {err}
            </div>
          )}

          {/* Background Replacement Mode */}
          <div>
            <label className="mb-2 block text-xs font-extrabold text-slate-800">
              1-Click Background Color
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'transparent', label: 'Transparent (PNG)', dot: 'bg-gradient-to-br from-slate-200 to-slate-400' },
                  { id: 'white', label: 'Pure White', dot: 'bg-white border border-slate-300' },
                  { id: 'passport-blue', label: 'Passport Blue', dot: 'bg-[#2563EB]' },
                  { id: 'custom', label: 'Custom Color', dot: 'bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBgMode(opt.id)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-bold ${
                    bgMode === opt.id
                      ? 'border-purple-600 bg-purple-50 text-purple-900 shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className={`h-4 w-4 shrink-0 rounded-full ${opt.dot}`} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>

            {bgMode === 'custom' && (
              <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <input
                  type="color"
                  value={customBgHex}
                  onChange={(e) => setCustomBgHex(e.target.value)}
                  className="h-7 w-10 cursor-pointer rounded border-0 bg-transparent"
                />
                <span className="font-mono text-xs font-bold text-slate-700">{customBgHex}</span>
              </div>
            )}
          </div>

          {/* Edge Removal Tolerance Slider */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5 text-purple-600" />
                <span>Edge Detection Tolerance</span>
              </span>
              <span className="text-purple-700">{sensitivityPct}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={85}
              value={sensitivityPct}
              onChange={(e) => setSensitivityPct(Number(e.target.value))}
              className="w-full accent-purple-600"
            />
          </div>

          {/* HD Photo Enhancer Switch */}
          <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-slate-900">HD Photo Enhancer</div>
                <div className="text-[11px] font-medium text-slate-600">
                  Boost subject sharpness, lighting balance &amp; clarity
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={hdEnhance}
              onChange={(e) => setHdEnhance(e.target.checked)}
              className="h-4 w-4 accent-purple-600"
            />
          </label>

          {/* Universal Target File Size (KB) Control */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Gauge className="h-3.5 w-3.5 text-purple-600" />
                <span>Target File Size (KB)</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                {targetKb ? `Cap ≤ ${targetKb} KB` : 'Full Original'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {TARGET_KB_OPTIONS.map((opt) => {
                const selected = !customKbMode && targetKb === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setCustomKbMode(false);
                      setTargetKb(opt.value);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                      selected
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setCustomKbMode(true);
                  const val = Math.max(10, parseInt(customKbInput, 10) || 150);
                  setTargetKb(val);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                  customKbMode
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Custom KB
              </button>
            </div>

            {customKbMode && (
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={customKbInput}
                  onChange={(e) => {
                    setCustomKbInput(e.target.value);
                    const parsed = parseInt(e.target.value, 10);
                    if (Number.isFinite(parsed) && parsed >= 10) {
                      setTargetKb(parsed);
                    }
                  }}
                  className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                />
                <span className="text-xs font-semibold text-slate-500">KB target cap</span>
              </div>
            )}
          </div>
        </div>

        {/* Right Preview & Download Card */}
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-900">
              {busy ? 'Processing HD Cutout...' : 'Live Cutout Preview'}
            </h3>
            {result && (
              <span className="rounded-full bg-purple-50 px-3 py-1 text-[11px] font-extrabold text-purple-700">
                {result.width}×{result.height}px • {formatFileSize(result.sizeBytes)} (.
                {result.extension.toUpperCase()})
              </span>
            )}
          </div>

          <div
            className="flex min-h-[340px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 p-4"
            style={
              bgMode === 'transparent'
                ? {
                    backgroundImage:
                      'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                    backgroundSize: '20px 20px',
                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                    backgroundColor: '#f8fafc',
                  }
                : { backgroundColor: '#f8fafc' }
            }
          >
            {result ? (
              <img
                src={result.previewDataUrl}
                alt="Background removed preview"
                className="max-h-[420px] w-auto rounded-xl object-contain shadow-sm"
              />
            ) : (
              <div className="text-center text-slate-400">
                <FileImage className="mx-auto mb-2 h-10 w-10 opacity-40" />
                <p className="text-xs font-semibold">
                  Upload any photo on the left to remove its background cleanly in 1 click.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!result || busy}
              onClick={() => void handleDownloadImage()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-purple-700 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>
                Download {bgMode === 'transparent' ? 'Transparent PNG' : 'HD JPG Image'}
              </span>
            </button>

            <button
              type="button"
              disabled={!result || busy}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>A4 Print PDF</span>
            </button>

            <button
              type="button"
              disabled={!result || busy}
              onClick={() => void handleShare()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              <span>Share</span>
            </button>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
};
