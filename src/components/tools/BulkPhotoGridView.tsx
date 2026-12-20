import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, LayoutGrid, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateBulkPhotoA4GridPdf } from '../../utils/shopLegalAdvancedPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface BulkPhotoGridViewProps {
  onBack: () => void;
}

export const BulkPhotoGridView: React.FC<BulkPhotoGridViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const [slotsPerPage, setSlotsPerPage] = useState<2 | 4 | 6>(4);
  const [cleanScans, setCleanScans] = useState(true);
  const [showCutBorders, setShowCutBorders] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateBulkPhotoA4GridPdf>> | null>(
    null
  );

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (files.length === 0) {
      setOutput(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setErr('');
    generateBulkPhotoA4GridPdf(files, slotsPerPage, cleanScans, showCutBorders)
      .then((res) => {
        if (!cancelled) {
          setOutput(res);
          setBusy(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : 'Failed to build A4 grid sheet.';
          setErr(msg);
          setBusy(false);
          void reportSystemError('Bulk Photo A4 Grid', msg, e instanceof Error ? e.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [files, slotsPerPage, cleanScans, showCutBorders]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Bulk Photo A4 Grid',
      pdfBytes: output.pdfBytes,
      fileName: `Bulk-A4-${slotsPerPage}up-Sheet.pdf`,
      targetKb,
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErr,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Bulk Photo A4 Grid',
      data: output.jpgBlob,
      fileName: `Bulk-A4-${slotsPerPage}up-Page1.jpg`,
      mimeType: 'image/jpeg',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErr,
    });
  };

  return (
    <ToolPageShell
      title="Bulk Photo-to-A4 Grid Print Saver"
      subtitle="Save paper and ink by placing 2, 4, or 6 document photos cleanly onto one 300-DPI A4 sheet with shadow whitening & scissor borders."
      icon={LayoutGrid}
      accentClass="bg-blue-50 text-[#2563EB]"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files || []);
          if (picked.length > 0 && requireAuthForAction()) {
            setFiles((prev) => [...prev, ...picked]);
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
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-200 bg-blue-50/50 px-4 py-4 text-sm font-bold text-[#2563EB] hover:bg-blue-50"
          >
            <ImagePlus className="h-5 w-5" />
            <span>Add Document / Card Photos ({files.length} added)</span>
          </button>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">Photos Per A4 Page</label>
            <div className="grid grid-cols-3 gap-2">
              {([2, 4, 6] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setSlotsPerPage(n)}
                  className={`rounded-xl border py-2.5 text-xs font-extrabold ${
                    slotsPerPage === n
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {n} Docs / Page
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={cleanScans}
                onChange={(e) => setCleanScans(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Auto-whiten camera shadows & dark background</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={showCutBorders}
                onChange={(e) => setShowCutBorders(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Show dashed cut borders between photos</span>
            </label>
          </div>

          {files.length > 0 && (
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-100 bg-slate-50 p-2.5">
              {files.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <span className="truncate">
                    #{idx + 1} • {f.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-rose-500 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {err}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title={`300-DPI A4 Grid Print Preview (${slotsPerPage} per page)`}
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            emptyText="Select 2 or more document/certificate photos to pack them cleanly onto A4 sheets."
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
