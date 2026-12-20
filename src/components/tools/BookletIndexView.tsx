import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, FilePlus2, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateBookletWithIndex, type BookletChapterItem } from '../../utils/studentToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface BookletIndexViewProps {
  onBack: () => void;
}

export const BookletIndexView: React.FC<BookletIndexViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [items, setItems] = useState<BookletChapterItem[]>([]);
  const [bookletTitle, setBookletTitle] = useState('COMPLETE STUDY NOTES & PROJECT REPORT');
  const [subtitle, setSubtitle] = useState('Compiled Booklet with Auto Index & Page Numbers');
  const [headerText, setHeaderText] = useState('Gear95 Booklet • Confidential Study Material');
  const [includeIndexPage, setIncludeIndexPage] = useState(true);
  const [cleanScannedPages, setCleanScannedPages] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateBookletWithIndex>> | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFilesAdded = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    try {
      const added: BookletChapterItem[] = [];
      for (let i = 0; i < fileList.length; i++) {
        const f = fileList[i];
        const bytes = new Uint8Array(await f.arrayBuffer());
        const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
        added.push({
          id: `bk-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          title: f.name.replace(/\.[^.]+$/, ''),
          fileName: f.name,
          kind: isPdf ? 'pdf' : 'image',
          bytes,
        });
      }
      setItems((prev) => [...prev, ...added]);
      setOutput(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read one or more uploaded files.';
      setErrorMsg(msg);
      void reportSystemError('Smart Booklet Maker', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  const handleGenerate = async () => {
    if (!requireAuthForAction()) return;
    if (items.length === 0) {
      setErrorMsg('Please upload at least one PDF or image file.');
      return;
    }
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await generateBookletWithIndex({
        bookletTitle,
        subtitle,
        headerText,
        items,
        includeIndexPage,
        cleanScannedPages,
      });
      setOutput(res);
      hapticNotify('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build booklet.';
      setErrorMsg(msg);
      void reportSystemError('Smart Booklet Maker', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Smart Booklet Maker',
      pdfBytes: output.pdfBytes,
      fileName: `${bookletTitle.slice(0, 28).replace(/\s+/g, '-')}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setOutput(null);
  };

  return (
    <ToolPageShell
      title="Smart Booklet, Index & Page Number Maker"
      subtitle="Merge multiple PDFs and notebook photos into a structured booklet with an auto-generated Index page, headers, and 'Page X of Y' footers."
      icon={BookOpen}
      accentClass="bg-sky-50 text-sky-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,application/pdf,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesAdded(e.target.files);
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
            <span>Add PDF Chapters / Images</span>
          </button>

          <div className="space-y-2.5">
            <input
              type="text"
              value={bookletTitle}
              onChange={(e) => setBookletTitle(e.target.value)}
              placeholder="Booklet Cover / Index Title"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none focus:border-[#2563EB]"
            />
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Subtitle"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
            />
            <input
              type="text"
              value={headerText}
              onChange={(e) => setHeaderText(e.target.value)}
              placeholder="Running Page Header Text"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
            />
          </div>

          <div className="space-y-2 rounded-2xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={includeIndexPage}
                onChange={(e) => setIncludeIndexPage(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Auto-generate Table of Contents (Index) Page #1</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={cleanScannedPages}
                onChange={(e) => setCleanScannedPages(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Auto-clean &amp; whiten uploaded photo pages</span>
            </label>
          </div>

          {items.length > 0 && (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-[11px] font-extrabold text-[#2563EB]">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, title: e.target.value } : x))
                      )
                    }
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => moveItem(idx, -1)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(idx, 1)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                    className="rounded p-1 text-red-500 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy || items.length === 0}
            onClick={handleGenerate}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-blue-400" />
            <span>Build Booklet &amp; Preview Index</span>
          </button>
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title="Booklet Index & Page Footer Preview"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            emptyText="Add 1 or more PDF chapters or images and click 'Build Booklet & Preview Index'."
            onRefreshPreview={items.length > 0 ? handleGenerate : undefined}
            onDownloadPdf={handleDownloadPdf}
            pdfLabel="Download Complete Booklet PDF"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
