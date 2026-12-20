import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, FileUp, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { applyTargetKbToPdf } from '../../utils/pdfTools';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import {
  exportEditableWordToDocxBlob,
  parseDocxFile,
  renderWordDocToPdf,
  type EditableWordDoc,
} from '../../utils/ooxmlOffice';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface WordDocxEditorViewProps {
  onBack: () => void;
}

const DEFAULT_DOC: EditableWordDoc = {
  title: 'Project / Office Proposal Draft',
  subtitle: 'Prepared Offline in Gear95 Word (.docx) Editor',
  bodyText:
    'Dear Client / Team,\n\nPlease find below the key deliverables, schedule, and commercial terms for your approval. All figures and terms below can be edited live and exported cleanly as a genuine Microsoft Word (.docx) file or print-ready PDF.',
  tableRows: [
    ['Item / Description', 'Quantity / Timeline', 'Amount / Status'],
    ['Document Formatting & Audit', '1 Pack', 'Rs. 1,500'],
    ['Compliance Summary Report', '3 Copies', 'Included'],
  ],
};

export const WordDocxEditorView: React.FC<WordDocxEditorViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [docData, setDocData] = useState<EditableWordDoc>(DEFAULT_DOC);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pdfOutput, setPdfOutput] = useState<Awaited<ReturnType<typeof renderWordDocToPdf>> | null>(
    null
  );
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUploadDocx = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErr('');
    setBusy(true);
    try {
      const parsed = await parseDocxFile(file);
      setDocData(parsed);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to read this .docx file.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setBusy(true);
      renderWordDocToPdf(docData)
        .then((res) => setPdfOutput(res))
        .catch(() => {})
        .finally(() => setBusy(false));
    }, 200);
    return () => clearTimeout(t);
  }, [docData]);

  const updateCell = (r: number, c: number, val: string) => {
    setDocData((prev) => ({
      ...prev,
      tableRows: prev.tableRows.map((row, rIdx) =>
        rIdx === r ? row.map((cell, cIdx) => (cIdx === c ? val : cell)) : row
      ),
    }));
  };

  const addRow = () => {
    const cols = Math.max(2, docData.tableRows[0]?.length || 3);
    setDocData((prev) => ({
      ...prev,
      tableRows: [...prev.tableRows, Array(cols).fill('')],
    }));
  };

  const removeRow = (rIdx: number) => {
    setDocData((prev) => ({
      ...prev,
      tableRows: prev.tableRows.filter((_, i) => i !== rIdx),
    }));
  };

  const handleDownloadDocx = async () => {
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    const blob = await exportEditableWordToDocxBlob(docData);
    const cleanName = (docData.title || 'document').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 40);
    await downloadBytes(blob, `${cleanName}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    hapticNotify('success');
  };

  const handleDownloadPdf = async () => {
    if (!pdfOutput) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    const finalPdf = await applyTargetKbToPdf(pdfOutput.pdfBytes, targetKb);
    const cleanName = (docData.title || 'document').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 40);
    await downloadBytes(finalPdf, `${cleanName}.pdf`, 'application/pdf');
    hapticNotify('success');
  };

  return (
    <ToolPageShell
      title="Live Word (.docx) Editor & PDF Exporter"
      subtitle="Open any .docx file or start a fresh document, edit paragraphs and tables directly offline, and export genuine Word (.docx) or PDF files."
      icon={FileText}
      accentClass="bg-blue-50 text-[#2563EB]"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(e) => {
          void handleUploadDocx(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (!requireAuthForAction()) return;
                fileRef.current?.click();
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-[#2563EB] hover:bg-blue-100"
            >
              <FileUp className="h-4 w-4" />
              <span>Open .docx File</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadDocx()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
            >
              <Download className="h-4 w-4" />
              <span>Export .DOCX</span>
            </button>
          </div>

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {err}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Document Heading</label>
            <input
              type="text"
              value={docData.title}
              onChange={(e) => setDocData((p) => ({ ...p, title: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Subtitle / Reference</label>
            <input
              type="text"
              value={docData.subtitle}
              onChange={(e) => setDocData((p) => ({ ...p, subtitle: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Body Paragraphs</label>
            <textarea
              rows={7}
              value={docData.bodyText}
              onChange={(e) => setDocData((p) => ({ ...p, bodyText: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">Embedded Document Table</span>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Row</span>
              </button>
            </div>
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {docData.tableRows.map((row, rIdx) => (
                <div key={rIdx} className="flex items-center gap-1.5">
                  {row.map((cell, cIdx) => (
                    <input
                      key={cIdx}
                      type="text"
                      value={cell}
                      onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                      className={`w-full rounded-lg border px-2 py-1.5 text-xs ${
                        rIdx === 0
                          ? 'border-blue-200 bg-blue-50/70 font-bold text-slate-900'
                          : 'border-slate-200 bg-white'
                      }`}
                    />
                  ))}
                  {docData.tableRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRow(rIdx)}
                      className="shrink-0 p-1 text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <DocPreviewCard
            title="Live Document Print Preview"
            previewUrls={pdfOutput?.previewDataUrls || []}
            busy={busy}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
            onDownloadPdf={handleDownloadPdf}
            pdfLabel="Export .PDF"
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
