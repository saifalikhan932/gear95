import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Eye,
  FileText,
  PenTool,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { applyTargetKbToPdf } from '../../utils/pdfTools';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { reportSystemError } from '../../utils/systemErrorTracker';
import {
  exportEditableWordToDocxBlob,
  parseDocxFile,
  renderWordDocToPdf,
  type EditableWordDoc,
} from '../../utils/ooxmlOffice';
import { DocPreviewCard } from './ToolPageShell';
import { OfficeEditorShell } from './OfficeEditorShell';

interface WordDocxEditorViewProps {
  onBack: () => void;
  initialDoc?: EditableWordDoc | null;
}

const DEFAULT_DOC: EditableWordDoc = {
  title: 'Project / Office Proposal Draft',
  subtitle: 'Prepared Offline in Gear95 Word (.docx) Editor',
  bodyText:
    'Dear Client / Team,\n\nPlease find below the key deliverables, schedule, and commercial terms for your approval. All figures and terms below can be edited live and exported cleanly as a genuine Microsoft Word (.docx) file or crisp vector PDF.',
  tableRows: [
    ['Item / Description', 'Quantity / Timeline', 'Amount / Status'],
    ['Document Formatting & Audit', '1 Pack', 'Rs. 1,500'],
    ['Compliance Summary Report', '3 Copies', 'Included'],
  ],
};

export const WordDocxEditorView: React.FC<WordDocxEditorViewProps> = ({
  onBack,
  initialDoc = null,
}) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [history, setHistory] = useState<EditableWordDoc[]>([initialDoc || DEFAULT_DOC]);
  const [histIdx, setHistIdx] = useState(0);
  const docData = history[histIdx] || DEFAULT_DOC;

  useEffect(() => {
    if (initialDoc) {
      setHistory([initialDoc]);
      setHistIdx(0);
      setViewMode('canvas');
    }
  }, [initialDoc]);

  const [zoom, setZoom] = useState(100);
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('left');
  const [useSerif, setUseSerif] = useState(false);
  const [headingScale, setHeadingScale] = useState<'sm' | 'md' | 'lg'>('md');
  const [viewMode, setViewMode] = useState<'canvas' | 'pdf-preview'>('canvas');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pdfOutput, setPdfOutput] = useState<Awaited<ReturnType<typeof renderWordDocToPdf>> | null>(
    null
  );
  const fileRef = useRef<HTMLInputElement>(null);

  const commitDoc = (updater: (prev: EditableWordDoc) => EditableWordDoc) => {
    const next = updater(docData);
    setHistory((prev) => [...prev.slice(0, histIdx + 1), next].slice(-30));
    setHistIdx((i) => Math.min(29, i + 1));
  };

  const handleUploadDocx = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErr('');
    setBusy(true);
    try {
      const parsed = await parseDocxFile(file);
      setHistory([parsed]);
      setHistIdx(0);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to read this .docx file.';
      setErr(msg);
      void reportSystemError('Word (.docx) Editor', msg, e instanceof Error ? e.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setBusy(true);
      renderWordDocToPdf(docData)
        .then((res) => setPdfOutput(res))
        .catch((e) => {
          const msg = e instanceof Error ? e.message : 'Failed to render Word preview.';
          setErr(msg);
          void reportSystemError('Word (.docx) Editor', msg, e instanceof Error ? e.stack : undefined);
        })
        .finally(() => setBusy(false));
    }, 220);
    return () => clearTimeout(t);
  }, [docData]);

  const updateCell = (r: number, c: number, val: string) => {
    commitDoc((prev) => ({
      ...prev,
      tableRows: prev.tableRows.map((row, rIdx) =>
        rIdx === r ? row.map((cell, cIdx) => (cIdx === c ? val : cell)) : row
      ),
    }));
  };

  const addRow = () => {
    const cols = Math.max(2, docData.tableRows[0]?.length || 3);
    commitDoc((prev) => ({
      ...prev,
      tableRows: [...prev.tableRows, Array(cols).fill('')],
    }));
  };

  const removeRow = (rIdx: number) => {
    commitDoc((prev) => ({
      ...prev,
      tableRows: prev.tableRows.filter((_, i) => i !== rIdx),
    }));
  };

  const handleDownloadDocx = async () => {
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const blob = await exportEditableWordToDocxBlob(docData);
      const cleanName = (docData.title || 'document').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 40);
      await downloadBytes(
        blob,
        `${cleanName}.docx`,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      hapticNotify('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to export .docx file.';
      setErr(msg);
      void reportSystemError('Word (.docx) Editor', msg, e instanceof Error ? e.stack : undefined);
    }
  };

  const handleDownloadPdf = async () => {
    if (!pdfOutput) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const finalPdf = await applyTargetKbToPdf(pdfOutput.pdfBytes, targetKb);
      const cleanName = (docData.title || 'document').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 40);
      await downloadBytes(finalPdf, `${cleanName}.pdf`, 'application/pdf');
      hapticNotify('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to export Word PDF.';
      setErr(msg);
      void reportSystemError('Word (.docx) Editor', msg, e instanceof Error ? e.stack : undefined);
    }
  };

  const titleSizeClass =
    headingScale === 'lg' ? 'text-3xl' : headingScale === 'sm' ? 'text-xl' : 'text-2xl';

  return (
    <>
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

      <OfficeEditorShell
        title={docData.title || 'Untitled Word Document'}
        subtitleBadge="100% Offline Word Studio • Vector PDF"
        icon={FileText}
        iconAccentClass="bg-blue-50 text-[#2563EB]"
        onBack={onBack}
        onOpenFile={() => {
          if (!requireAuthForAction()) return;
          fileRef.current?.click();
        }}
        openFileLabel="Open .DOCX"
        primaryExportLabel="Export .DOCX"
        primaryExportClass="bg-indigo-600 hover:bg-indigo-700 text-white"
        onPrimaryExport={() => void handleDownloadDocx()}
        onExportPdf={() => void handleDownloadPdf()}
        busy={busy || !pdfOutput}
        error={err}
        zoom={zoom}
        onZoomChange={setZoom}
        canUndo={histIdx > 0}
        canRedo={histIdx < history.length - 1}
        onUndo={() => setHistIdx((i) => Math.max(0, i - 1))}
        onRedo={() => setHistIdx((i) => Math.min(history.length - 1, i + 1))}
        targetKb={targetKb}
        onTargetKbChange={setTargetKb}
        ribbon={
          <>
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {(['canvas', 'pdf-preview'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    viewMode === m
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300'
                  }`}
                >
                  {m === 'canvas' ? (
                    <>
                      <PenTool className="h-3 w-3" />
                      <span>Edit Page</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" />
                      <span>PDF Preview</span>
                    </>
                  )}
                </button>
              ))}
            </div>

            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />

            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setUseSerif(false)}
                className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                  !useSerif ? 'bg-blue-50 text-[#2563EB]' : 'text-slate-600'
                }`}
              >
                Sans
              </button>
              <button
                type="button"
                onClick={() => setUseSerif(true)}
                className={`rounded-md px-2 py-1 font-serif text-[11px] font-bold ${
                  useSerif ? 'bg-blue-50 text-[#2563EB]' : 'text-slate-600'
                }`}
              >
                Serif
              </button>
            </div>

            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {(['sm', 'md', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setHeadingScale(sz)}
                  className={`rounded-md px-2 py-1 text-[11px] font-bold uppercase ${
                    headingScale === sz ? 'bg-blue-50 text-[#2563EB]' : 'text-slate-600'
                  }`}
                >
                  H{sz === 'lg' ? '1' : sz === 'md' ? '2' : '3'}
                </button>
              ))}
            </div>

            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTextAlign('left')}
                className={`rounded-md p-1.5 ${
                  textAlign === 'left' ? 'bg-blue-50 text-[#2563EB]' : 'text-slate-600'
                }`}
              >
                <AlignLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTextAlign('center')}
                className={`rounded-md p-1.5 ${
                  textAlign === 'center' ? 'bg-blue-50 text-[#2563EB]' : 'text-slate-600'
                }`}
              >
                <AlignCenter className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTextAlign('right')}
                className={`rounded-md p-1.5 ${
                  textAlign === 'right' ? 'bg-blue-50 text-[#2563EB]' : 'text-slate-600'
                }`}
              >
                <AlignRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-[#2563EB] hover:bg-blue-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Table Row</span>
            </button>
          </>
        }
      >
        {viewMode === 'pdf-preview' ? (
          <div className="mx-auto max-w-3xl">
            <DocPreviewCard
              title="Vector A4 Print PDF Preview"
              previewUrls={pdfOutput?.previewDataUrls || []}
              busy={busy}
              onDownloadPdf={() => void handleDownloadPdf()}
            />
          </div>
        ) : (
          <div
            className="mx-auto transition-transform duration-150"
            style={{
              width: `${Math.round((794 * zoom) / 100)}px`,
              maxWidth: '100%',
            }}
          >
            {/* Interactive Crisp White A4 Paper Canvas */}
            <div
              className={`min-h-[880px] rounded-lg border border-slate-200 bg-white p-6 text-slate-900 shadow-xl ring-1 ring-slate-900/5 sm:p-12 ${
                useSerif ? 'font-serif' : 'font-sans'
              }`}
              style={{ textAlign }}
            >
              {docData.headerImageDataUrl && (
                <div className="mb-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-2">
                  <div className="mb-1.5 flex items-center justify-between px-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Preserved Full-Color Document Photo
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitDoc((p) => ({ ...p, headerImageDataUrl: undefined }))
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove Photo
                    </button>
                  </div>
                  <img
                    src={docData.headerImageDataUrl}
                    alt="Document snapshot"
                    className="mx-auto max-h-64 w-auto rounded-lg object-contain shadow-xs"
                  />
                </div>
              )}

              <div className="border-b border-slate-200 pb-4">
                <input
                  type="text"
                  value={docData.title}
                  onChange={(e) => commitDoc((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Click to type Document Title..."
                  style={{ textAlign }}
                  className={`w-full bg-transparent font-extrabold text-slate-900 outline-none placeholder:text-slate-300 focus:bg-blue-50/30 ${titleSizeClass}`}
                />
                <input
                  type="text"
                  value={docData.subtitle}
                  onChange={(e) => commitDoc((p) => ({ ...p, subtitle: e.target.value }))}
                  placeholder="Click to add Subtitle or Reference..."
                  style={{
                    textAlign,
                    color: docData.accentHex || '#2563EB',
                  }}
                  className="mt-1.5 w-full bg-transparent text-sm font-bold outline-none placeholder:text-blue-200 focus:bg-blue-50/30"
                />
              </div>

              <textarea
                rows={10}
                value={docData.bodyText}
                onChange={(e) => commitDoc((p) => ({ ...p, bodyText: e.target.value }))}
                placeholder="Click directly on the page to write or edit paragraphs..."
                style={{ textAlign }}
                className="mt-6 w-full resize-y bg-transparent text-[15px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-300 focus:bg-blue-50/20"
              />

              {/* Live In-Page Editable Word Table */}
              <div className="mt-6">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Document Table (Click any cell to edit)
                  </span>
                  <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-[11px] font-bold text-[#2563EB] hover:bg-blue-100"
                  >
                    <Plus className="h-3 w-3" />
                    Row
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-300">
                  <table className="w-full border-collapse text-left text-xs">
                    <tbody>
                      {docData.tableRows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={
                            rIdx === 0
                              ? 'bg-[#2563EB] font-bold text-white'
                              : rIdx % 2 === 1
                                ? 'bg-slate-50/80 text-slate-900'
                                : 'bg-white text-slate-900'
                          }
                        >
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="border-r border-slate-200/70 p-0 last:border-r-0"
                            >
                              <input
                                type="text"
                                value={cell}
                                onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                                className={`w-full bg-transparent px-3 py-2.5 outline-none focus:ring-2 focus:ring-inset focus:ring-blue-400 ${
                                  rIdx === 0 ? 'font-extrabold text-white placeholder:text-blue-200' : 'font-medium text-slate-900'
                                }`}
                              />
                            </td>
                          ))}
                          {docData.tableRows.length > 1 && (
                            <td className="w-9 border-l border-slate-200/60 text-center">
                              <button
                                type="button"
                                onClick={() => removeRow(rIdx)}
                                className={`p-1.5 ${
                                  rIdx === 0
                                    ? 'text-blue-100 hover:text-white'
                                    : 'text-slate-400 hover:text-rose-600'
                                }`}
                                title="Delete row"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </OfficeEditorShell>
    </>
  );
};
