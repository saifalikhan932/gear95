import React, { useEffect, useRef, useState } from 'react';
import { BookmarkCheck, Check, Eraser, PenTool, Trash2, Type, Upload, X } from 'lucide-react';
import {
  deleteSignatureFromVault,
  getSavedSignatures,
  saveSignatureToVault,
  type SavedSignature,
} from '../utils/signatureVault';
import { hapticTap } from '../utils/haptics';

interface SignatureModalProps {
  onClose: () => void;
  onApplySignature: (dataUrl: string) => void;
}

type SigTab = 'vault' | 'draw' | 'type' | 'upload';

export const SignatureModal: React.FC<SignatureModalProps> = ({
  onClose,
  onApplySignature,
}) => {
  const [savedList, setSavedList] = useState<SavedSignature[]>(() => getSavedSignatures());
  const [tab, setTab] = useState<SigTab>(() =>
    getSavedSignatures().length > 0 ? 'vault' : 'draw'
  );
  const [saveToVault, setSaveToVault] = useState(true);

  const [inkColor, setInkColor] = useState('#0F172A');
  const [strokeSize, setStrokeSize] = useState(3);
  const [hasDrawn, setHasDrawn] = useState(false);

  // Type tab state
  const [typedName, setTypedName] = useState('Alex Morgan');
  const [typedStyle, setTypedStyle] = useState<'script' | 'hand' | 'serif'>('script');

  // Upload tab state
  const [rawUploadedSrc, setRawUploadedSrc] = useState<string | null>(null);
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // High-DPI (2x) drawing surface for razor-sharp PDF signature exports
    canvas.width = 1040;
    canvas.height = 380;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, 520, 190);
    }
  }, [tab]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 520,
      y: ((e.clientY - rect.top) / rect.height) * 190,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPtRef.current = getPos(e);
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getPos(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = strokeSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPtRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, 520, 190);
    setHasDrawn(false);
  };

  const processSignatureImage = (srcUrl: string, stripWhiteBg: boolean) => {
    if (!stripWhiteBg) {
      setUploadedDataUrl(srcUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const a = d[i + 3];
        if (a === 0) continue;

        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC - minC;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        if (lum > 224 && sat < 30) {
          d[i + 3] = 0;
        } else if (lum > 175 && sat < 36) {
          const factor = (224 - lum) / 49;
          d[i + 3] = Math.round(a * Math.max(0, Math.min(1, factor)));
        }
      }
      ctx.putImageData(imgData, 0, 0);
      setUploadedDataUrl(c.toDataURL('image/png'));
    };
    img.src = srcUrl;
  };

  useEffect(() => {
    if (rawUploadedSrc) {
      processSignatureImage(rawUploadedSrc, removeWhiteBg);
    }
  }, [rawUploadedSrc, removeWhiteBg]);

  const handleImageUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const srcUrl = reader.result as string;
      setRawUploadedSrc(srcUrl);
      processSignatureImage(srcUrl, removeWhiteBg);
    };
    reader.readAsDataURL(file);
  };

  const finalizeAndApply = (dataUrl: string, label?: string) => {
    hapticTap('medium');
    if (saveToVault) {
      setSavedList(saveSignatureToVault(dataUrl, label));
    }
    onApplySignature(dataUrl);
  };

  const handleConfirm = () => {
    if (tab === 'draw') {
      if (!canvasRef.current || !hasDrawn) return;
      finalizeAndApply(canvasRef.current.toDataURL('image/png'), 'Drawn Signature');
      return;
    }

    if (tab === 'type') {
      if (!typedName.trim()) return;
      const c = document.createElement('canvas');
      c.width = 1120;
      c.height = 340;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      const fontSpec =
        typedStyle === 'script'
          ? 'italic 68px "Dancing Script", cursive'
          : typedStyle === 'hand'
            ? '64px "Caveat", cursive'
            : 'italic 54px Georgia, "Times New Roman", serif';
      ctx.font = fontSpec;
      ctx.fillStyle = inkColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(typedName.trim(), 560 / 2, 170 / 2);
      finalizeAndApply(c.toDataURL('image/png'), typedName.trim());
      return;
    }

    if (tab === 'upload' && uploadedDataUrl) {
      finalizeAndApply(uploadedDataUrl, 'Uploaded Signature');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Signatures Vault
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reuse a saved signature in one tap, or draw, type, or upload a new one.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex overflow-x-auto border-b border-slate-200 bg-slate-50/80 px-4 pt-3 dark:border-slate-800 dark:bg-slate-950/40">
          {[
            { id: 'vault' as const, label: `Saved (${savedList.length})`, icon: BookmarkCheck },
            { id: 'draw' as const, label: 'Draw', icon: PenTool },
            { id: 'type' as const, label: 'Type', icon: Type },
            { id: 'upload' as const, label: 'Upload', icon: Upload },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                hapticTap('light');
                setTab(item.id);
              }}
              className={`mr-1.5 inline-flex shrink-0 items-center gap-1.5 rounded-t-xl border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                tab === item.id
                  ? 'border-[#2563EB] bg-white text-[#2563EB] dark:bg-slate-900 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="p-6">
          {/* Saved Vault Tab */}
          {tab === 'vault' && (
            <div>
              {savedList.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-8 text-center dark:border-slate-800 dark:bg-slate-800/30">
                  <BookmarkCheck className="mb-2 h-8 w-8 text-blue-500" />
                  <p className="text-sm font-bold text-slate-800 dark:text-white">
                    Your Signatures Vault is empty
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Draw, type, or upload a signature once to save it here for instant one-tap reuse.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('draw')}
                    className="mt-4 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white"
                  >
                    Create First Signature
                  </button>
                </div>
              ) : (
                <div className="grid max-h-64 grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2">
                  {savedList.map((sig) => (
                    <div
                      key={sig.id}
                      className="group relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-3 transition-all hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800/50"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          hapticTap('medium');
                          onApplySignature(sig.dataUrl);
                        }}
                        className="flex h-24 w-full items-center justify-center rounded-xl bg-white p-2 dark:bg-slate-900"
                      >
                        <img
                          src={sig.dataUrl}
                          alt={sig.label}
                          className="max-h-full max-w-full object-contain"
                        />
                      </button>
                      <div className="mt-2 flex items-center justify-between gap-2 px-1">
                        <span className="truncate text-xs font-bold text-slate-700 dark:text-slate-200">
                          {sig.label}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              hapticTap('medium');
                              onApplySignature(sig.dataUrl);
                            }}
                            className="rounded-lg bg-[#2563EB] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1D4ED8]"
                          >
                            Insert
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${sig.label}`}
                            onClick={() => {
                              hapticTap('light');
                              setSavedList(deleteSignatureFromVault(sig.id));
                            }}
                            className="rounded-lg p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Ink Color Picker for Draw/Type */}
          {(tab === 'draw' || tab === 'type') && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Ink Color:
                </span>
                {['#0F172A', '#1D4ED8', '#047857', '#B91C1C'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setInkColor(c)}
                    style={{ backgroundColor: c }}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      inkColor === c
                        ? 'scale-110 border-blue-500 ring-2 ring-blue-300'
                        : 'border-white dark:border-slate-700'
                    }`}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>

              {tab === 'draw' && (
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Width
                    <input
                      type="range"
                      min={1}
                      max={7}
                      value={strokeSize}
                      onChange={(e) => setStrokeSize(Number(e.target.value))}
                      className="w-20 accent-[#2563EB]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={clearPad}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Draw Tab */}
          {tab === 'draw' && (
            <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white dark:border-slate-700">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="h-44 w-full cursor-crosshair touch-none"
              />
              {!hasDrawn && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
                  Sign smoothly here with finger, stylus, or mouse
                </div>
              )}
            </div>
          )}

          {/* Type Tab */}
          {tab === 'type' && (
            <div className="space-y-4">
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="Type your signature..."
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: 'script' as const, label: 'Cursive', cls: 'font-sig-script text-2xl' },
                  { id: 'hand' as const, label: 'Handwritten', cls: 'font-sig-hand text-2xl' },
                  { id: 'serif' as const, label: 'Classic Serif', cls: 'font-serif italic text-xl' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setTypedStyle(st.id)}
                    className={`flex flex-col items-center justify-center rounded-xl border p-3 transition-all ${
                      typedStyle === st.id
                        ? 'border-[#2563EB] bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800'
                    }`}
                  >
                    <span className={`${st.cls} max-w-full truncate`} style={{ color: inkColor }}>
                      {typedName || 'Signature'}
                    </span>
                    <span className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {st.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Upload Tab */}
          {tab === 'upload' && (
            <div className="space-y-3">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800/50">
                <Upload className="mb-2 h-7 w-7 text-blue-600 dark:text-blue-400" />
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Choose PNG or JPG signature image
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImageUpload(f);
                  }}
                />
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={removeWhiteBg}
                  onChange={(e) => setRemoveWhiteBg(e.target.checked)}
                  className="rounded accent-[#2563EB]"
                />
                <span>Automatically make white background transparent</span>
              </label>

              {uploadedDataUrl && (
                <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700">
                  <img
                    src={uploadedDataUrl}
                    alt="Uploaded signature preview"
                    className="max-h-24 object-contain"
                  />
                </div>
              )}
            </div>
          )}

          {tab !== 'vault' && (
            <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={saveToVault}
                onChange={(e) => setSaveToVault(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Save to Signatures Vault for one-tap reuse</span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50/70 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-950/40">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          {tab !== 'vault' && (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={
                (tab === 'draw' && !hasDrawn) ||
                (tab === 'type' && !typedName.trim()) ||
                (tab === 'upload' && !uploadedDataUrl)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-4 w-4" />
              <span>Insert Signature</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
