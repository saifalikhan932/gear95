import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, IdCard, ImagePlus, PenTool } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateMpesbVyapamTemplate } from '../../utils/mpCscToolsPdf';
import { TargetKbSelector } from '../TargetKbSelector';
import { ToolPageShell } from './ToolPageShell';

interface MpesbVyapamViewProps {
  onBack: () => void;
}

export const MpesbVyapamView: React.FC<MpesbVyapamViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [sigUrl, setSigUrl] = useState<string | null>(null);
  const [candidateName, setCandidateName] = useState('RAHUL TIWARI');
  const [includeDateOnPhoto, setIncludeDateOnPhoto] = useState(true);
  const [dateText, setDateText] = useState(() =>
    new Date().toLocaleDateString('en-GB').replace(/\//g, '-')
  );
  const [declarationText, setDeclarationText] = useState(
    'मैं घोषणा करता/करती हूँ कि मेरे द्वारा आवेदन पत्र में दी गई सभी जानकारी मेरी जानकारी एवं विश्वास के अनुसार पूर्णतः सत्य है।'
  );
  const [whitenInputs, setWhitenInputs] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateMpesbVyapamTemplate>> | null
  >(null);

  const photoRef = useRef<HTMLInputElement>(null);
  const sigRef = useRef<HTMLInputElement>(null);

  const loadFileTo = (file: File | undefined, setter: (val: string) => void) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    const fr = new FileReader();
    fr.onload = () => setter(String(fr.result || ''));
    fr.readAsDataURL(file);
  };

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    generateMpesbVyapamTemplate({
      photoDataUrl: photoUrl,
      signatureDataUrl: sigUrl,
      candidateName,
      declarationText,
      whitenInputs,
      includeDateOnPhoto,
      dateText,
    })
      .then((res) => {
        if (!cancelled) {
          setOutput(res);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to build MPESB template.';
          setErrorMsg(msg);
          setBusy(false);
          void reportSystemError('MPESB Vyapam Template', msg, err instanceof Error ? err.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [photoUrl, sigUrl, candidateName, declarationText, whitenInputs, includeDateOnPhoto, dateText]);

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'MPESB Vyapam Template',
      data: output.jpgBlob,
      fileName: `MPESB-Vyapam-Template-${candidateName.slice(0, 14).replace(/\s+/g, '-')}.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'MPESB Vyapam Template',
      pdfBytes: output.pdfBytes,
      fileName: 'MPESB-Vyapam-Profile-Template.pdf',
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="MPESB (Vyapam) 3-in-1 Profile Template Maker"
      subtitle="Merge Candidate Photo, Signature & Self-Declaration into a crisp 700×900 MPESB PeB template ready for portal upload (<200KB JPG)."
      icon={IdCard}
      accentClass="bg-blue-50 text-[#2563EB]"
      onBack={onBack}
    >
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          loadFileTo(e.target.files?.[0], setPhotoUrl);
          e.target.value = '';
        }}
      />
      <input
        ref={sigRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          loadFileTo(e.target.files?.[0], setSigUrl);
          e.target.value = '';
        }}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => photoRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-3 py-3 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
            >
              <ImagePlus className="h-4 w-4" />
              <span>{photoUrl ? 'Change Photo' : '1. Upload Photo'}</span>
            </button>
            <button
              type="button"
              onClick={() => sigRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              <PenTool className="h-4 w-4 text-[#2563EB]" />
              <span>{sigUrl ? 'Change Signature' : '2. Upload Sign'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Candidate Name</label>
              <input
                type="text"
                value={candidateName}
                onChange={(e) => setCandidateName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Photo Date (DOP)</label>
              <input
                type="text"
                value={dateText}
                onChange={(e) => setDateText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Handwritten Declaration Text
            </label>
            <textarea
              rows={4}
              value={declarationText}
              onChange={(e) => setDeclarationText(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed outline-none focus:border-[#2563EB]"
            />
          </div>

          <div className="space-y-2 rounded-2xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={includeDateOnPhoto}
                onChange={(e) => setIncludeDateOnPhoto(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Print Candidate Name &amp; DOP strip inside Photo box</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={whitenInputs}
                onChange={(e) => setWhitenInputs(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Clean paper shadow on uploaded signature scan</span>
            </label>
          </div>
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-900">
              700×900 MPESB Composite Template Preview
            </h3>
            {output && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">
                Ready • {(output.jpgBlob.size / 1024).toFixed(1)} KB JPG
              </span>
            )}
          </div>
          <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-3">
            {output?.previewDataUrls[0] && (
              <img
                src={output.previewDataUrls[0]}
                alt="MPESB template preview"
                className="max-h-[480px] rounded-lg border border-slate-300 bg-white shadow-md"
              />
            )}
          </div>
          <div className="mt-4">
            <TargetKbSelector compact label="A4 PDF Target KB (Optional)" targetKb={targetKb} onChange={setTargetKb} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy || !output}
              onClick={handleDownloadJpg}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3 text-sm font-bold text-white shadow-md hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Download Portal JPG (700×900)</span>
            </button>
            <button
              type="button"
              disabled={busy || !output}
              onClick={handleDownloadPdf}
              className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <FileText className="h-4 w-4 text-[#2563EB]" />
              <span>Download A4 PDF</span>
            </button>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
};
