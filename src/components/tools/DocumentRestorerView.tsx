import React, { useEffect, useRef, useState } from 'react';
import { Download, FilePlus2, History, Loader2, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  restoreOldDocumentsToPdf,
  type DocumentRestorePreset,
} from '../../utils/formsLegalPdf';
import { TargetKbSelector } from '../TargetKbSelector';
import { ToolPageShell } from './ToolPageShell';

interface DocumentRestorerViewProps {
  onBack: () => void;
}

export const DocumentRestorerView: React.FC<DocumentRestorerViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const [preset, setPreset] = useState<DocumentRestorePreset>('marksheet-color');
  const [strength, setStrength] = useState(1.0);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    Awaited<ReturnType<typeof restoreOldDocumentsToPdf>> | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    setFiles(Array.from(list));
  };

  useEffect(() => {
    if (files.length === 0) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setErrorMsg(null);
    restoreOldDocumentsToPdf(files, preset, strength)
      .then((res) => {
        if (!cancelled) {
          setResult(res);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to restore document.';
          setErrorMsg(msg);
          setBusy(false);
          void reportSystemError(
            'Document & Marksheet Restorer',
            msg,
            err instanceof Error ? err.stack : undefined
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [files, preset, strength]);

  const handleDownloadPdf = async () => {
    if (!result) return;
    await exportToolPdfSafely({
      toolName: 'Document & Marksheet Restorer',
      pdfBytes: result.pdfBytes,
      fileName: `Restored-Document-${Date.now()}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Old Torn / Faded Document & Marksheet Restorer"
      subtitle="Restore yellowed land records, creased registry papers, and faded old marksheets into sharp print-ready PDFs completely offline."
      icon={History}
      accentClass="bg-teal-50 text-teal-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*,.pdf,application/pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="mx-auto max-w-4xl space-y-5">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (!requireAuthForAction()) return;
                fileRef.current?.click();
              }}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>
                {files.length > 0
                  ? `${files.length} Document(s) Loaded — Replace`
                  : 'Upload Faded Marksheet / Land Record'}
              </span>
            </button>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'marksheet-color' as const, label: 'Marksheet Color Restore' },
                { id: 'faded-ink' as const, label: 'Boost Faded Blue/Black Ink' },
                { id: 'land-record-bw' as const, label: 'Land Record Crisp B&W' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPreset(opt.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    preset === opt.id
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600">
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
              Ink &amp; Crease Recovery Strength ({Math.round(strength * 100)}%)
            </span>
            <input
              type="range"
              min={40}
              max={180}
              value={Math.round(strength * 100)}
              onChange={(e) => setStrength(Number(e.target.value) / 100)}
              className="w-48 accent-[#2563EB]"
            />
          </div>

          {errorMsg && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
        </div>

        {busy && (
          <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white p-10 text-sm font-bold text-slate-700">
            <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
            <span>Removing yellow tint, creases &amp; restoring faded text...</span>
          </div>
        )}

        {!busy && result && (
          <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <TargetKbSelector compact targetKb={targetKb} onChange={setTargetKb} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                Before &amp; After Restoration ({result.pairs.length} Page{result.pairs.length > 1 ? 's' : ''})
              </h3>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-[#1D4ED8]"
              >
                <Download className="h-4 w-4" />
                <span>Download Restored PDF</span>
              </button>
            </div>

            {result.pairs.map((pair, i) => (
              <div key={i} className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                <div className="text-center">
                  <div className="mb-1 text-[11px] font-bold uppercase text-slate-500">
                    Original ({pair.label})
                  </div>
                  <img
                    src={pair.beforeUrl}
                    alt="Before restore"
                    className="mx-auto max-h-72 rounded-xl border border-slate-200 bg-white object-contain"
                  />
                </div>
                <div className="text-center">
                  <div className="mb-1 text-[11px] font-bold uppercase text-[#2563EB]">
                    Restored &amp; Crisp
                  </div>
                  <img
                    src={pair.afterUrl}
                    alt="After restore"
                    className="mx-auto max-h-72 rounded-xl border border-blue-200 bg-white object-contain shadow-sm"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ToolPageShell>
  );
};
