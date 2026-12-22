import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  PenTool,
  RefreshCw,
  Share2,
  Sparkles,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes, formatFileSize } from '../../utils/pdfWorker';
import { confirmLargeFileOnMobile, shareDocumentWhatsAppOrNative } from '../../utils/pdfCanvasCore';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { TargetKbSelector } from '../TargetKbSelector';
import { ToolPageShell } from './ToolPageShell';
import {
  removePhotoBackgroundAndEnhance,
  type AiSubjectTarget,
  type BgRemovalMode,
  type BgReplaceMode,
  type PhotoBgRemoveResult,
  type SignatureInkColor,
} from '../../utils/photoBgRemover';

interface PhotoBgRemoverViewProps {
  onBack: () => void;
}

export const PhotoBgRemoverView: React.FC<PhotoBgRemoverViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const runIdRef = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [mode, setMode] = useState<BgRemovalMode>('ai-photo');
  const [aiTarget, setAiTarget] = useState<AiSubjectTarget>('portrait');
  const [bgMode, setBgMode] = useState<BgReplaceMode>('transparent');
  const [customColor, setCustomColor] = useState('#F1F5F9');
  const [hdEnhance, setHdEnhance] = useState(true);
  const [tolerance, setTolerance] = useState(45);
  const [inkColor, setInkColor] = useState<SignatureInkColor>('pure-black');
  const [autoCropSignature, setAutoCropSignature] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [showOriginal, setShowOriginal] = useState(false);
  const [previewZoom, setPreviewZoom] = useState<1 | 1.5 | 2>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PhotoBgRemoveResult | null>(null);

  const revokeUrls = useCallback((res: PhotoBgRemoveResult | null) => {
    if (!res) return;
    if (res.previewUrl) URL.revokeObjectURL(res.previewUrl);
    if (res.originalPreviewUrl) URL.revokeObjectURL(res.originalPreviewUrl);
  }, []);

  useEffect(() => {
    return () => {
      revokeUrls(result);
    };
  }, [result, revokeUrls]);

  const handleFileSelected = (selected?: File | null) => {
    if (!selected) return;
    if (!requireAuthForAction()) return;
    if (!confirmLargeFileOnMobile(selected)) return;
    setErrorMsg(null);
    setShowOriginal(false);
    setFile(selected);
  };

  const runProcessing = useCallback(async () => {
    if (!file) return;
    const myRunId = ++runIdRef.current;
    setBusy(true);
    setErrorMsg(null);
    setProgressStage(
      mode === 'ink-signature' ? 'Extracting crisp ink signature...' : 'Preparing AI cutout...'
    );
    setProgressPct(8);

    try {
      const processed = await removePhotoBackgroundAndEnhance({
        file,
        mode,
        aiTarget,
        bgMode,
        customColor,
        hdEnhance,
        tolerance,
        inkColor,
        autoCropSignature,
        targetKb,
        onProgress: (stage, pct) => {
          if (myRunId !== runIdRef.current) return;
          setProgressStage(stage);
          setProgressPct(pct);
        },
      });
      if (myRunId !== runIdRef.current) {
        revokeUrls(processed);
        return;
      }
      setResult(processed);
      hapticTap('light');
    } catch (err) {
      if (myRunId !== runIdRef.current) return;
      const msg = err instanceof Error ? err.message : 'Failed to process photo background.';
      setErrorMsg(msg);
      void reportSystemError(
        'Photo Background Remover',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    } finally {
      if (myRunId === runIdRef.current) {
        setBusy(false);
      }
    }
  }, [
    file,
    mode,
    aiTarget,
    bgMode,
    customColor,
    hdEnhance,
    tolerance,
    inkColor,
    autoCropSignature,
    targetKb,
    revokeUrls,
  ]);

  useEffect(() => {
    if (!file) return;
    const timer = window.setTimeout(() => {
      void runProcessing();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [file, runProcessing]);

  const handleDownloadImage = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const base = (file?.name || 'Gear95-Photo').replace(/\.[^.]+$/, '');
      const prefix = mode === 'ink-signature' ? 'Signature' : 'CleanBG';
      await downloadBytes(
        result.outputBlob,
        `${base}-${prefix}.${result.extension}`,
        result.mimeType,
        'converted'
      );
      hapticNotify('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to download processed image.';
      setErrorMsg(msg);
      void reportSystemError(
        'Photo Background Remover',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    }
  };

  const handleDownloadPdf = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const base = (file?.name || 'Gear95-Photo').replace(/\.[^.]+$/, '');
      await downloadBytes(result.pdfBytes, `${base}-A4.pdf`, 'application/pdf', 'converted');
      hapticNotify('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to download PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        'Photo Background Remover',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    }
  };

  const handleShare = async () => {
    if (!result) return;
    if (!requireAuthForAction()) return;
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const base = (file?.name || 'Gear95-Photo').replace(/\.[^.]+$/, '');
      await shareDocumentWhatsAppOrNative(
        mode === 'ink-signature'
          ? 'Gear95 Transparent Ink Signature'
          : 'Gear95 Clean Background Photo',
        mode === 'ink-signature'
          ? 'Extracted transparent ink signature using Gear95.'
          : 'Background removed & HD enhanced with Gear95.',
        result.outputBlob,
        `${base}-Clean.${result.extension}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to share processed image.';
      setErrorMsg(msg);
      void reportSystemError(
        'Photo Background Remover',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    }
  };

  const bgChoices: Array<{ id: BgReplaceMode; label: string; swatchClass: string }> = [
    {
      id: 'transparent',
      label: 'Transparent (PNG)',
      swatchClass:
        'bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:10px_10px]',
    },
    { id: 'white', label: 'Pure White', swatchClass: 'bg-white border border-slate-300' },
    { id: 'passport-blue', label: 'Passport Blue', swatchClass: 'bg-[#2563EB]' },
    { id: 'custom', label: 'Custom Color', swatchClass: '' },
  ];

  const inkChoices: Array<{ id: SignatureInkColor; label: string; dot: string }> = [
    { id: 'pure-black', label: 'Pure Black', dot: '#0B0F19' },
    { id: 'royal-blue', label: 'Royal Blue', dot: '#1D4ED8' },
    { id: 'crimson-stamp', label: 'Stamp Red', dot: '#B91C1C' },
    { id: 'original', label: 'Natural Ink', dot: '#475569' },
  ];

  return (
    <ToolPageShell
      title="0.3s AI Photo BG Remover & Crisp Ink Signature"
      subtitle="Lightweight MediaPipe Vision AI background cutout (~250KB fast portrait & object models) plus Web Worker Crisp Ink Signature extractor with Target KB."
      icon={Wand2}
      accentClass="bg-violet-50 text-violet-600"
      badgeText="MediaPipe AI + Web Worker Ink • Cached Offline After 1st Run"
      onBack={onBack}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="space-y-4 lg:col-span-5">
          {/* Mode Switcher */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Select Extraction Engine
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setMode('ai-photo');
                }}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition-all ${
                  mode === 'ai-photo'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Wand2 className="h-4 w-4" />
                <span>AI Photo Cutout</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setMode('ink-signature');
                  setBgMode('transparent');
                }}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition-all ${
                  mode === 'ink-signature'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <PenTool className="h-4 w-4" />
                <span>Crisp Ink Signature</span>
              </button>
            </div>
            {mode === 'ai-photo' && (
              <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setAiTarget('portrait');
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                    aiTarget === 'portrait'
                      ? 'bg-white text-violet-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Portrait / ID (0.3s)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setAiTarget('object');
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                    aiTarget === 'object'
                      ? 'bg-white text-violet-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Product / Object AI
                </button>
              </div>
            )}
          </div>

          {/* Upload Box */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFileSelected(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-2xl border bg-white p-4 shadow-xs transition-colors ${
              dragOver ? 'border-violet-500 bg-violet-50/40' : 'border-slate-200'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-slate-900">
                  {mode === 'ink-signature'
                    ? '1. Upload Signature / Stamp Photo'
                    : '1. Upload Portrait, Product or ID Photo'}
                </h2>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {file ? `${file.name} (${formatFileSize(file.size)})` : 'Drag & drop or choose JPG / PNG / WebP'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-violet-700"
              >
                <ImagePlus className="h-4 w-4" />
                <span>{file ? 'Change' : 'Choose Image'}</span>
              </button>
            </div>
          </div>

          {/* Replacement Background + Options */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                2. New Background
              </h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {bgChoices.map((choice) => {
                  const active = bgMode === choice.id;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() => {
                        hapticTap('light');
                        setBgMode(choice.id);
                      }}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-all ${
                        active
                          ? 'border-violet-600 bg-violet-50 text-violet-900 shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {choice.id === 'custom' ? (
                        <span
                          className="h-4 w-4 shrink-0 rounded-md border border-slate-300"
                          style={{ backgroundColor: customColor }}
                        />
                      ) : (
                        <span className={`h-4 w-4 shrink-0 rounded-md ${choice.swatchClass}`} />
                      )}
                      <span className="truncate">{choice.label}</span>
                    </button>
                  );
                })}
              </div>

              {bgMode === 'custom' && (
                <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <label className="text-xs font-bold text-slate-600">Pick Fill Color:</label>
                  <input
                    type="color"
                    value={customColor}
                    onChange={(e) => setCustomColor(e.target.value)}
                    className="h-7 w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                  />
                  <span className="font-mono text-xs font-semibold text-slate-700">{customColor}</span>
                </div>
              )}
            </div>

            {mode === 'ink-signature' && (
              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Signature Ink Style & Trim
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {inkChoices.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setInkColor(c.id)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                        inkColor === c.id
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: c.dot }} />
                      <span>{c.label}</span>
                    </button>
                  ))}
                </div>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">
                  <span>Auto-Crop Excess White Margin</span>
                  <input
                    type="checkbox"
                    checked={autoCropSignature}
                    onChange={(e) => setAutoCropSignature(e.target.checked)}
                    className="h-4 w-4 accent-indigo-600"
                  />
                </label>
              </div>
            )}

            <div className="border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span>
                  {mode === 'ink-signature' ? 'Paper Cleanup Threshold' : 'Edge Fringe Cleanup'}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">
                  {tolerance}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={95}
                value={tolerance}
                onChange={(e) => setTolerance(Number(e.target.value))}
                className="mt-2 w-full accent-violet-600"
              />
              <div className="mt-0.5 flex justify-between text-[10px] font-medium text-slate-400">
                <span>
                  {mode === 'ink-signature' ? 'Capture faint strokes' : 'Preserve soft hair'}
                </span>
                <span>
                  {mode === 'ink-signature' ? 'Strict bold ink only' : 'Tighter edge trim'}
                </span>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setHdEnhance((v) => !v);
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-all ${
                  hdEnhance
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  <span>
                    {mode === 'ink-signature' ? 'Crisp Ink Stroke Enhancer' : 'HD Photo Enhancer'}
                  </span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                    hdEnhance ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {hdEnhance ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <TargetKbSelector
                compact
                label="3. Target File Size (KB)"
                targetKb={targetKb}
                onChange={setTargetKb}
              />
            </div>

            {file && (
              <button
                type="button"
                onClick={() => void runProcessing()}
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                <span>Re-Run Processing</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Preview + Export Column */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-slate-900">Live Preview</h2>
                {result && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {result.width}×{result.height}px • {formatFileSize(result.outputBlob.size)}
                    {result.usedAiModel && ' • AI Cutout'}
                    {result.modeUsed === 'ink-signature' && ' • Crisp Ink'}
                  </span>
                )}
              </div>

              {result && (
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setShowOriginal(false)}
                      className={`rounded-lg px-2.5 py-1 ${
                        !showOriginal ? 'bg-white text-violet-700 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Result
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowOriginal(true)}
                      className={`rounded-lg px-2.5 py-1 ${
                        showOriginal ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Original
                    </button>
                  </div>
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold text-slate-700">
                    <button
                      type="button"
                      onClick={() => setPreviewZoom((z) => (z === 2 ? 1.5 : 1))}
                      title="Zoom Out"
                      className="rounded-lg p-1 hover:bg-white"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="px-1.5">{Math.round(previewZoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setPreviewZoom((z) => (z === 1 ? 1.5 : 2))}
                      title="Zoom In"
                      className="rounded-lg p-1 hover:bg-white"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {result?.usedFallbackSegmentation && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Used offline edge-border cutout ({result.fallbackReason || 'AI model not cached offline yet'}). Connect once to cache the remove.bg-grade ONNX model for permanent offline use.
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {errorMsg}
              </div>
            )}

            <div className="relative flex min-h-[340px] max-h-[520px] items-center justify-center overflow-auto rounded-2xl border border-slate-200 bg-[linear-gradient(45deg,#f1f5f9_25%,transparent_25%),linear-gradient(-45deg,#f1f5f9_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f1f5f9_75%),linear-gradient(-45deg,transparent_75%,#f1f5f9_75%)] bg-[length:20px_20px] p-4">
              {busy && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 rounded-2xl bg-white/85 px-6 text-center backdrop-blur-[2px]">
                  <Loader2 className="h-8 w-8 animate-spin text-violet-600" />
                  <p className="text-xs font-extrabold text-slate-800">
                    {progressStage || 'Processing...'}
                  </p>
                  <div className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-violet-600 transition-all duration-200"
                      style={{ width: `${Math.max(8, progressPct)}%` }}
                    />
                  </div>
                </div>
              )}

              {result ? (
                <img
                  src={showOriginal ? result.originalPreviewUrl : result.previewUrl}
                  alt="Background removal preview"
                  style={{
                    transform: `scale(${previewZoom})`,
                    transformOrigin: 'center center',
                  }}
                  className="max-h-[440px] w-auto rounded-lg object-contain shadow-sm transition-transform"
                />
              ) : (
                <div className="max-w-sm text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-600">
                    {mode === 'ink-signature' ? (
                      <PenTool className="h-6 w-6" />
                    ) : (
                      <Wand2 className="h-6 w-6" />
                    )}
                  </div>
                  <p className="text-sm font-bold text-slate-800">
                    {mode === 'ink-signature'
                      ? 'Upload a Paper Signature or Stamp Photo'
                      : 'Upload Any Portrait, Product or ID Photo'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {mode === 'ink-signature'
                      ? 'Automatically removes gray/yellow paper shadows and outputs clean transparent ink ready for PDF forms.'
                      : 'ONNX AI isolates subjects cleanly on Transparent PNG, Pure White, Passport Blue, or Custom Color backgrounds.'}
                  </p>
                </div>
              )}
            </div>

            {result && (
              <div className="mt-4 grid grid-cols-1 gap-2.5 pb-6 sm:flex sm:flex-wrap sm:items-center sm:pb-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadImage()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-violet-700"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    Download {result.extension.toUpperCase()} ({formatFileSize(result.outputBlob.size)})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-extrabold text-slate-800 hover:bg-slate-50"
                >
                  <FileText className="h-4 w-4 text-blue-600" />
                  <span>Print PDF ({formatFileSize(result.pdfBytes.length)})</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-extrabold text-emerald-700 hover:bg-emerald-100"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
};
