import React, { useEffect, useRef, useState } from 'react';
import { Camera as CameraIcon, CheckCircle2, Download, FileText, ImagePlus, Loader2, Sparkles, UserSquare2 } from 'lucide-react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { useAuth } from '../../contexts/AuthContext';
import { isNativeApp } from '../../utils/nativeFile';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateDopPhoto } from '../../utils/studentToolsPdf';
import { TargetKbSelector } from '../TargetKbSelector';
import { ToolPageShell } from './ToolPageShell';

interface ExamDopPhotoViewProps {
  onBack: () => void;
}

const DOP_PRESETS = [
  { id: 'ssc', label: 'SSC / UPSC / IBPS (20–50KB)', w: 200, h: 230, minKb: 20, maxKb: 50 },
  { id: 'mppsc', label: 'MPPSC / State (20–50KB)', w: 240, h: 320, minKb: 20, maxKb: 50 },
  { id: 'hd', label: 'Studio High-Res (400×460)', w: 400, h: 460, minKb: 40, maxKb: 140 },
];

export const ExamDopPhotoView: React.FC<ExamDopPhotoViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [candidateName, setCandidateName] = useState('RAHUL SHARMA');
  const [dopDate, setDopDate] = useState(() =>
    new Date().toLocaleDateString('en-GB').replace(/\//g, '-')
  );
  const [presetId, setPresetId] = useState('ssc');
  const [whitenBg, setWhitenBg] = useState(true);
  const [fitMode, setFitMode] = useState<'cover' | 'contain'>('cover');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof generateDopPhoto>> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const activePreset = DOP_PRESETS.find((p) => p.id === presetId) || DOP_PRESETS[0];

  const handleFile = (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    const fr = new FileReader();
    fr.onload = () => setSourceUrl(String(fr.result || ''));
    fr.readAsDataURL(file);
  };

  const handlePickCamera = async () => {
    if (!requireAuthForAction()) return;
    if (!isNativeApp()) {
      fileRef.current?.click();
      return;
    }
    try {
      const pic = await Camera.getPhoto({
        quality: 94,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Prompt,
      });
      if (pic.dataUrl) setSourceUrl(pic.dataUrl);
    } catch {
      fileRef.current?.click();
    }
  };

  useEffect(() => {
    if (!sourceUrl) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    generateDopPhoto({
      imageDataUrl: sourceUrl,
      candidateName,
      dateOfPhoto: dopDate,
      widthPx: activePreset.w,
      heightPx: activePreset.h,
      minKb: activePreset.minKb,
      maxKb: activePreset.maxKb,
      whitenBg,
      fitMode,
    })
      .then((res) => {
        if (!cancelled) {
          setResult(res);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to build DOP photo.';
          setErrorMsg(msg);
          setBusy(false);
          void reportSystemError('Exam Photo DOP Maker', msg, err instanceof Error ? err.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sourceUrl, candidateName, dopDate, activePreset.w, activePreset.h, activePreset.minKb, activePreset.maxKb, whitenBg, fitMode]);

  const handleDownloadJpg = async () => {
    if (!result) return;
    await exportToolBlobSafely({
      toolName: 'Exam Photo DOP Maker',
      data: result.blob,
      fileName: `Exam-DOP-${candidateName.trim() || 'Photo'}-${result.kb}kb.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadPdf = async () => {
    if (!result) return;
    await exportToolPdfSafely({
      toolName: 'Exam Photo DOP Maker',
      pdfBytes: result.pdfBytes,
      fileName: `Exam-DOP-${candidateName.trim() || 'Photo'}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Exam Photo Name & Date (DOP) Maker"
      subtitle="Add a clean white Name & Date of Photo (DOP) strip for SSC, UPSC, IBPS, Police & Railway forms resized to exact portal KB."
      icon={UserSquare2}
      accentClass="bg-blue-50 text-[#2563EB]"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                if (!requireAuthForAction()) return;
                fileRef.current?.click();
              }}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
            >
              <ImagePlus className="h-4 w-4" />
              <span>Upload Passport Photo</span>
            </button>
            <button
              type="button"
              onClick={handlePickCamera}
              className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
            >
              <CameraIcon className="h-4 w-4 text-[#2563EB]" />
              <span>Camera / Pick</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Candidate Name (Printed on Strip)
              </label>
              <input
                type="text"
                value={candidateName}
                onChange={(e) => setCandidateName(e.target.value)}
                placeholder="RAHUL SHARMA"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold uppercase text-slate-900 outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Date of Photo (DOP)
              </label>
              <input
                type="text"
                value={dopDate}
                onChange={(e) => setDopDate(e.target.value)}
                placeholder="DD-MM-YYYY"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Portal Size &amp; KB Preset
            </label>
            <div className="grid gap-2">
              {DOP_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPresetId(p.id)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition-colors ${
                    presetId === p.id
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{p.label}</span>
                  <span className="text-[11px] font-semibold opacity-75">
                    {p.w}×{p.h}px
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={whitenBg}
                onChange={(e) => setWhitenBg(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                Auto-Whiten Studio Background
              </span>
            </label>
            <button
              type="button"
              onClick={() => setFitMode((f) => (f === 'cover' ? 'contain' : 'cover'))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700"
            >
              Fit: {fitMode === 'cover' ? 'Fill Crop' : 'Whole Photo'}
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-900">DOP Photo Preview</h3>
            {result && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {result.width}×{result.height}px • {result.kb} KB
              </span>
            )}
          </div>

          <div className="flex min-h-[300px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-4">
            {busy ? (
              <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
            ) : result ? (
              <img
                src={result.dataUrl}
                alt="Exam DOP photo preview"
                className="max-h-72 rounded-lg border border-slate-300 bg-white shadow-md"
              />
            ) : (
              <p className="max-w-xs text-center text-xs font-semibold text-slate-500">
                Upload a passport photo to add your Name &amp; Date of Photo strip automatically.
              </p>
            )}
          </div>

          <div className="mt-4">
            <TargetKbSelector compact label="Print PDF Target KB (Optional)" targetKb={targetKb} onChange={setTargetKb} />
          </div>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy || !result}
              onClick={handleDownloadJpg}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3 text-sm font-bold text-white shadow-md hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Download JPG ({result ? `${result.kb} KB` : 'Portal'})</span>
            </button>
            <button
              type="button"
              disabled={busy || !result}
              onClick={handleDownloadPdf}
              className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <FileText className="h-4 w-4 text-[#2563EB]" />
              <span>Print PDF</span>
            </button>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
};
