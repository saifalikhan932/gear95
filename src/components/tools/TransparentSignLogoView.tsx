import React, { useEffect, useRef, useState } from 'react';
import { Download, Droplets, ImagePlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import {
  generateTransparentInkPng,
  type TransparentInkColor,
} from '../../utils/lifeHackToolsPdf';
import { ToolPageShell } from './ToolPageShell';

interface TransparentSignLogoViewProps {
  onBack: () => void;
}

const INK_COLORS: Array<{ id: TransparentInkColor; label: string; dot: string }> = [
  { id: 'original', label: 'Original Ink', dot: 'bg-slate-600' },
  { id: 'pure-black', label: 'Pure Black', dot: 'bg-slate-950' },
  { id: 'royal-blue', label: 'Blue Pen', dot: 'bg-[#1D4ED8]' },
  { id: 'crimson-stamp', label: 'Stamp Red', dot: 'bg-red-700' },
];

export const TransparentSignLogoView: React.FC<TransparentSignLogoViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const [inkColor, setInkColor] = useState<TransparentInkColor>('royal-blue');
  const [thresholdPct, setThresholdPct] = useState(54);
  const [contrastBoost, setContrastBoost] = useState(48);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    Awaited<ReturnType<typeof generateTransparentInkPng>> | null
  >(null);

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!srcUrl) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    generateTransparentInkPng({
      sourceDataUrl: srcUrl,
      inkColor,
      thresholdPct,
      contrastBoost,
    })
      .then((res) => {
        if (!cancelled) {
          setResult(res);
          setBusy(false);
        }
      })
      .catch(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [srcUrl, inkColor, thresholdPct, contrastBoost]);

  const handleDownloadPng = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(result.pngBlob, 'Transparent-Signature-Logo.png', 'image/png');
    hapticNotify('success');
  };

  return (
    <ToolPageShell
      title="1-Click Transparent Ink Signature & Logo Maker"
      subtitle="Remove paper background from photographed signatures, hand-drawn seals, or rubber stamps to export a crisp transparent-background PNG ready for any form."
      icon={Droplets}
      accentClass="bg-indigo-50 text-indigo-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && requireAuthForAction()) {
            const fr = new FileReader();
            fr.onload = () => setSrcUrl(String(fr.result || ''));
            fr.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileRef.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 px-4 py-4 text-sm font-bold text-indigo-700 hover:bg-indigo-50"
          >
            <ImagePlus className="h-5 w-5" />
            <span>{srcUrl ? 'Replace Signature / Stamp Photo' : 'Upload Camera Signature / Stamp'}</span>
          </button>

          <div>
            <label className="mb-2 block text-xs font-bold text-slate-700">Ink Output Style</label>
            <div className="grid grid-cols-2 gap-2">
              {INK_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setInkColor(c.id)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                    inkColor === c.id
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className={`h-3 w-3 rounded-full ${c.dot}`} />
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs font-bold text-slate-700">
              <span>Paper Background Removal Sensitivity</span>
              <span>{thresholdPct}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={85}
              value={thresholdPct}
              onChange={(e) => setThresholdPct(Number(e.target.value))}
              className="w-full accent-[#2563EB]"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs font-bold text-slate-700">
              <span>Ink Edge Crispness</span>
              <span>{contrastBoost}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={90}
              value={contrastBoost}
              onChange={(e) => setContrastBoost(Number(e.target.value))}
              className="w-full accent-[#2563EB]"
            />
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <h3 className="mb-3 text-sm font-extrabold text-slate-900">
            Transparent Alpha PNG Preview
          </h3>
          <div
            className="flex min-h-[300px] items-center justify-center rounded-2xl border border-slate-200 p-4"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
              backgroundSize: '20px 20px',
              backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
              backgroundColor: '#f8fafc',
            }}
          >
            {busy ? (
              <span className="rounded-xl bg-white/90 px-4 py-2 text-xs font-bold text-slate-600 shadow">
                Removing paper background...
              </span>
            ) : result ? (
              <img
                src={result.pngDataUrl}
                alt="Transparent ink signature preview"
                className="max-h-72 w-auto object-contain"
              />
            ) : (
              <p className="max-w-xs rounded-2xl bg-white/95 p-4 text-center text-xs font-semibold text-slate-600 shadow-xs">
                Sign on white paper, snap a photo, and upload it here to isolate clean ink with 100% transparent background.
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!result || busy}
            onClick={() => void handleDownloadPng()}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-3 text-sm font-bold text-white shadow-md hover:bg-[#1D4ED8] disabled:opacity-45"
          >
            <Download className="h-4 w-4" />
            <span>Download Transparent PNG</span>
          </button>
        </div>
      </div>
    </ToolPageShell>
  );
};
