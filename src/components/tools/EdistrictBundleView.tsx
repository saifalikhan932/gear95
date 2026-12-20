import React, { useRef, useState } from 'react';
import { FilePlus2, FolderArchive, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateEdistrictBundlePdf } from '../../utils/mpCscToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface EdistrictBundleViewProps {
  onBack: () => void;
}

export const EdistrictBundleView: React.FC<EdistrictBundleViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const [targetMaxKb, setTargetMaxKb] = useState(450);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [cleanScans, setCleanScans] = useState(true);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateEdistrictBundlePdf>> | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleBuild = async () => {
    if (!requireAuthForAction()) return;
    if (files.length === 0) {
      setErrorMsg('Add at least 1 document photo or PDF.');
      return;
    }
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await generateEdistrictBundlePdf(files, { targetMaxKb, cleanScans });
      setOutput(res);
      hapticNotify('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to format bundle.';
      setErrorMsg(msg);
      void reportSystemError('e-District Bundle', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'e-District Bundle',
      pdfBytes: output.pdfBytes,
      fileName: `eDistrict-Bundle-${output.kb}kb.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="e-District / Lok Seva Kendra Document Bundle"
      subtitle="Merge scanned applications, Aadhaar, caste/income certificates, auto-whiten background & compress strictly into 200KB–500KB portal limits."
      icon={FolderArchive}
      accentClass="bg-indigo-50 text-indigo-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,application/pdf,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const list = e.target.files;
          if (list && list.length > 0 && requireAuthForAction()) {
            setFiles((prev) => [...prev, ...Array.from(list)]);
            setOutput(null);
          }
          e.target.value = '';
        }}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileRef.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>Add Documents / Scans ({files.length})</span>
          </button>

          {files.length > 0 && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-2xl bg-slate-50 p-2.5">
              {files.map((f, i) => (
                <div key={`${f.name}-${i}`} className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFiles((arr) => arr.filter((_, idx) => idx !== i));
                      setOutput(null);
                    }}
                    className="text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Portal Max PDF Size Limit: <span className="text-[#2563EB]">{targetMaxKb} KB</span>
            </label>
            <input
              type="range"
              min={200}
              max={500}
              step={25}
              value={targetMaxKb}
              onChange={(e) => setTargetMaxKb(Number(e.target.value))}
              className="w-full accent-[#2563EB]"
            />
            <div className="mt-1 flex justify-between text-[11px] font-semibold text-slate-500">
              <span>200 KB (Strict)</span>
              <span>350 KB (Standard)</span>
              <span>500 KB (Max)</span>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-2xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={cleanScans}
              onChange={(e) => setCleanScans(e.target.checked)}
              className="rounded accent-[#2563EB]"
            />
            <span>Auto-Clean &amp; Whiten dark mobile scan backgrounds</span>
          </label>

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy || files.length === 0}
            onClick={handleBuild}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-blue-400" />
            <span>Build &amp; Compress Bundle ({targetMaxKb}KB Limit)</span>
          </button>
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title={
              output
                ? `e-District Portal Bundle Preview • Verified ${output.kb} KB`
                : 'e-District Bundle Preview'
            }
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            emptyText="Upload photos or PDFs and click Build Bundle to verify your exact <500KB output size before download."
            onRefreshPreview={files.length > 0 ? handleBuild : undefined}
            onDownloadPdf={output ? handleDownloadPdf : undefined}
            pdfLabel={output ? `Download Portal PDF (${output.kb} KB)` : 'Download PDF'}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
