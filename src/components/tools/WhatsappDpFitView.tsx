import React, { useEffect, useRef, useState } from 'react';
import { Download, Frame, ImagePlus, Share2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { shareDocumentWhatsAppOrNative } from '../../utils/pdfCanvasCore';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { generateWhatsappDpFit, type DpFrameMode } from '../../utils/lifeHackToolsPdf';
import { ToolPageShell } from './ToolPageShell';

interface WhatsappDpFitViewProps {
  onBack: () => void;
}

const FRAME_MODES: Array<{ id: DpFrameMode; label: string }> = [
  { id: 'blur', label: 'Blur Backdrop' },
  { id: 'white', label: 'Clean White' },
  { id: 'royal', label: 'Royal Gradient' },
  { id: 'gold', label: 'Warm Gold' },
  { id: 'midnight', label: 'Dark Matte' },
  { id: 'custom', label: 'Custom Color' },
];

export const WhatsappDpFitView: React.FC<WhatsappDpFitViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const [frameMode, setFrameMode] = useState<DpFrameMode>('blur');
  const [customBgHex, setCustomBgHex] = useState('#DBEAFE');
  const [paddingPct, setPaddingPct] = useState(5);
  const [roundedCorners, setRoundedCorners] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    Awaited<ReturnType<typeof generateWhatsappDpFit>> | null
  >(null);

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!srcUrl) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    generateWhatsappDpFit({
      sourceDataUrl: srcUrl,
      frameMode,
      customBgHex,
      paddingPct,
      roundedCorners,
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
  }, [srcUrl, frameMode, customBgHex, paddingPct, roundedCorners]);

  const handleDownloadJpg = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(result.jpgBlob, 'WhatsApp-Full-DP-1080x1080.jpg', 'image/jpeg');
    hapticNotify('success');
  };

  const handleDownloadPng = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(result.pngBlob, 'WhatsApp-Full-DP-1080x1080.png', 'image/png');
    hapticNotify('success');
  };

  return (
    <ToolPageShell
      title="1-Click WhatsApp Full-DP Fit (No-Crop)"
      subtitle="Fit full-length portrait or wide group photos cleanly inside a sharp 1080×1080 square WhatsApp / Instagram DP without cropping heads or feet."
      icon={Frame}
      accentClass="bg-emerald-50 text-emerald-600"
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
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/50 px-4 py-4 text-sm font-bold text-emerald-700 hover:bg-emerald-50"
          >
            <ImagePlus className="h-5 w-5" />
            <span>{srcUrl ? 'Change Photo' : 'Upload Portrait / Group Photo'}</span>
          </button>

          <div>
            <label className="mb-2 block text-xs font-bold text-slate-700">Square Frame Style</label>
            <div className="grid grid-cols-2 gap-2">
              {FRAME_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setFrameMode(m.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    frameMode === m.id
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {frameMode === 'custom' && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold">
              <span>Frame Color:</span>
              <input
                type="color"
                value={customBgHex}
                onChange={(e) => setCustomBgHex(e.target.value)}
                className="h-8 w-14 cursor-pointer rounded border-0 bg-transparent"
              />
            </div>
          )}

          <div>
            <div className="mb-1 flex justify-between text-xs font-bold text-slate-700">
              <span>Border Margin</span>
              <span>{paddingPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={18}
              value={paddingPct}
              onChange={(e) => setPaddingPct(Number(e.target.value))}
              className="w-full accent-[#2563EB]"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={roundedCorners}
              onChange={(e) => setRoundedCorners(e.target.checked)}
              className="rounded accent-[#2563EB]"
            />
            <span>Soft rounded inner frame with crisp shadow</span>
          </label>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <h3 className="mb-3 text-sm font-extrabold text-slate-900">
            1080×1080 WhatsApp / Instagram Square Preview
          </h3>
          <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-4">
            {busy ? (
              <span className="text-xs font-bold text-slate-500">Fitting full photo...</span>
            ) : result ? (
              <img
                src={result.previewDataUrl}
                alt="No-crop WhatsApp DP preview"
                className="max-h-96 w-auto rounded-full border-4 border-white shadow-xl"
              />
            ) : (
              <p className="max-w-xs text-center text-xs font-semibold text-slate-500">
                Upload any tall portrait or wide photo to fit seamlessly inside a square WhatsApp profile circle without cropping.
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={!result || busy}
              onClick={() => void handleDownloadJpg()}
              className="flex min-w-[160px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3 text-xs font-bold text-white shadow-md hover:bg-[#1D4ED8] disabled:opacity-45"
            >
              <Download className="h-4 w-4" />
              <span>Download Full DP (.JPG)</span>
            </button>
            <button
              type="button"
              disabled={!result || busy}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-45"
            >
              <Download className="h-4 w-4 text-[#2563EB]" />
              <span>Lossless .PNG</span>
            </button>
            <button
              type="button"
              disabled={!result || busy}
              onClick={() => {
                if (!result || !requireAuthForAction()) return;
                void shareDocumentWhatsAppOrNative(
                  'My Full-Size WhatsApp DP',
                  'Created offline with Gear95 No-Crop DP Maker',
                  result.jpgBlob,
                  'WhatsApp-Full-DP.jpg'
                );
              }}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45"
            >
              <Share2 className="h-4 w-4" />
              <span>WhatsApp</span>
            </button>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
};
