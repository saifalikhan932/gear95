import React, { useEffect, useRef, useState } from 'react';
import { Crown, Stamp, X } from 'lucide-react';
import { hapticNotify, hapticTap } from '../utils/haptics';
import {
  formatStampDate,
  renderStampToCanvas,
  STAMP_COLORS,
  STAMP_PRESETS,
  type StampPreset,
  type StampShape,
} from '../utils/stampRenderer';

export { renderStampToCanvas };

interface StampGeneratorModalProps {
  isProActive: boolean;
  onClose: () => void;
  onInsertStamp: (pngDataUrl: string, aspectRatio: number) => void;
  onRequireProUpgrade: () => void;
}

export const StampGeneratorModal: React.FC<StampGeneratorModalProps> = ({
  isProActive,
  onClose,
  onInsertStamp,
  onRequireProUpgrade,
}) => {
  const [shape, setShape] = useState<StampShape>('rect');
  const [primaryText, setPrimaryText] = useState('PAID');
  const [secondaryText, setSecondaryText] = useState('GEAR95 AUTHORIZED');
  const [includeDate, setIncludeDate] = useState(true);
  const [color, setColor] = useState('#16A34A');
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderStampToCanvas(canvas, { shape, primaryText, secondaryText, includeDate, color });
  }, [shape, primaryText, secondaryText, includeDate, color]);

  const applyPreset = (p: StampPreset) => {
    hapticTap('light');
    setPrimaryText(p.label);
    setSecondaryText(p.subText);
    setColor(p.color);
    setShape(p.shape);
  };

  const handleApply = () => {
    hapticTap('medium');
    if (!isProActive) {
      onClose();
      onRequireProUpgrade();
      return;
    }
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderStampToCanvas(canvas, { shape, primaryText, secondaryText, includeDate, color });
    const pngDataUrl = canvas.toDataURL('image/png');
    const ratio = canvas.width / canvas.height;
    hapticNotify('success');
    onInsertStamp(pngDataUrl, ratio);
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
              <Stamp className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
                <span>Business Stamps &amp; Official Seals</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  <Crown className="h-3 w-3" />
                  PRO
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                1-tap PAID, APPROVED, VERIFIED &amp; custom circular/rectangular seals
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[82vh] space-y-4 overflow-y-auto p-6">
          {/* Quick Presets */}
          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Quick Presets
            </label>
            <div className="flex flex-wrap gap-1.5">
              {STAMP_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-extrabold transition hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800"
                  style={{ color: p.color }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Transparent Preview */}
          <div className="flex min-h-[156px] items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/90 p-4 dark:border-slate-700 dark:bg-slate-950">
            <canvas
              ref={previewCanvasRef}
              className="max-h-36 max-w-full object-contain drop-shadow-xs"
            />
          </div>

          {/* Shape & Ink Controls */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Stamp Style
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setShape('rect')}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    shape === 'rect'
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  Rectangular
                </button>
                <button
                  type="button"
                  onClick={() => setShape('circle')}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    shape === 'circle'
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  Circular Seal
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Stamp Ink Color
              </label>
              <div className="flex items-center gap-1.5">
                {STAMP_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`h-7 w-7 rounded-full border-2 transition ${
                      color === c ? 'scale-110 border-slate-900 dark:border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="ml-1 h-7 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Main Stamp Text
              </label>
              <input
                type="text"
                value={primaryText}
                onChange={(e) => setPrimaryText(e.target.value)}
                placeholder="e.g. PAID / APPROVED"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold uppercase outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Company / Subtext
              </label>
              <input
                type="text"
                value={secondaryText}
                onChange={(e) => setSecondaryText(e.target.value)}
                placeholder="e.g. COMPANY SEAL"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold uppercase outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeDate}
              onChange={(e) => setIncludeDate(e.target.checked)}
              className="rounded accent-[#2563EB]"
            />
            <span>Include today&apos;s date ({formatStampDate()})</span>
          </label>

          <button
            type="button"
            onClick={handleApply}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition hover:bg-[#1D4ED8]"
          >
            {!isProActive && <Crown className="h-4 w-4 text-amber-300" />}
            <span>
              {isProActive ? 'Place Stamp onto PDF' : 'Unlock Stamps with Gear95 Pro — ₹19 / Year'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
