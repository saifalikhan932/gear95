import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, FileUp, Plus, Presentation, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { applyTargetKbToPdf } from '../../utils/pdfTools';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import {
  exportSlidesToPptxBlob,
  parsePptxFile,
  renderSlidesToPdfOutput,
  type EditablePptSlide,
  type SlideTheme,
} from '../../utils/ooxmlOffice';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface PptxSlideEditorViewProps {
  onBack: () => void;
}

const STARTER_SLIDES: EditablePptSlide[] = [
  {
    id: 's1',
    title: 'Quarterly Business & Project Review',
    bullets: 'Executive Summary & Key Achievements\nCustomer Growth & Regional Expansion\nQ4 Targets & Operational Roadmap',
    theme: 'royal',
  },
  {
    id: 's2',
    title: 'Key Metrics & Performance',
    bullets: '98.5% On-time Delivery Across Branches\n35% Reduction in Print & Paper Waste\nOffline-First Mobile + Desktop Rollout Complete',
    theme: 'emerald',
  },
];

const THEMES: { id: SlideTheme; label: string; dot: string }[] = [
  { id: 'royal', label: 'Royal Blue', dot: 'bg-[#2563EB]' },
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-600' },
  { id: 'slate', label: 'Dark Slate', dot: 'bg-slate-900' },
  { id: 'amber', label: 'Warm Amber', dot: 'bg-amber-600' },
];

export const PptxSlideEditorView: React.FC<PptxSlideEditorViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [slides, setSlides] = useState<EditablePptSlide[]>(STARTER_SLIDES);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pdfOutput, setPdfOutput] = useState<
    Awaited<ReturnType<typeof renderSlidesToPdfOutput>> | null
  >(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const activeSlide = slides[selectedIdx] || slides[0];

  const handleUploadPptx = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErr('');
    setBusy(true);
    try {
      const parsed = await parsePptxFile(file);
      setSlides(parsed);
      setSelectedIdx(0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to parse this .pptx deck.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setBusy(true);
      renderSlidesToPdfOutput(slides)
        .then((res) => setPdfOutput(res))
        .catch(() => {})
        .finally(() => setBusy(false));
    }, 200);
    return () => clearTimeout(t);
  }, [slides]);

  const updateActiveSlide = (patch: Partial<EditablePptSlide>) => {
    setSlides((prev) =>
      prev.map((s, idx) => (idx === selectedIdx ? { ...s, ...patch } : s))
    );
  };

  const addSlide = () => {
    const next: EditablePptSlide = {
      id: `s-${Date.now()}`,
      title: `Slide ${slides.length + 1}`,
      bullets: 'Point 1\nPoint 2\nPoint 3',
      theme: activeSlide?.theme || 'royal',
    };
    setSlides((prev) => [...prev, next]);
    setSelectedIdx(slides.length);
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setSelectedIdx(target);
  };

  const removeSlide = (idx: number) => {
    if (slides.length <= 1) return;
    setSlides((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx((cur) => Math.max(0, cur >= idx ? cur - 1 : cur));
  };

  const handleDownloadPptx = async () => {
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    const blob = await exportSlidesToPptxBlob(slides);
    await downloadBytes(
      blob,
      'Gear95-Presentation.pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
    hapticNotify('success');
  };

  const handleDownloadPdf = async () => {
    if (!pdfOutput) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    const finalPdf = await applyTargetKbToPdf(pdfOutput.pdfBytes, targetKb);
    await downloadBytes(finalPdf, 'Gear95-Presentation-Slides.pdf', 'application/pdf');
    hapticNotify('success');
  };

  return (
    <ToolPageShell
      title="Live PowerPoint (.pptx) Slide Editor & PDF Exporter"
      subtitle="Open any .pptx presentation or build clean 16:9 slide decks offline — edit titles, bullets, themes, and slide order, then export .PPTX or .PDF."
      icon={Presentation}
      accentClass="bg-amber-50 text-amber-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
        className="hidden"
        onChange={(e) => {
          void handleUploadPptx(e.target.files?.[0]);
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
              className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              <FileUp className="h-4 w-4" />
              <span>Open .PPTX</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPptx()}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-700"
            >
              <Download className="h-4 w-4" />
              <span>Export .PPTX</span>
            </button>
          </div>

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {err}
            </div>
          )}

          {/* Slide Deck Order Strip */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                Slides ({slides.length})
              </span>
              <button
                type="button"
                onClick={addSlide}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#2563EB] hover:bg-blue-100"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Slide</span>
              </button>
            </div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {slides.map((s, idx) => (
                <div
                  key={s.id}
                  onClick={() => setSelectedIdx(idx)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    idx === selectedIdx
                      ? 'border-[#2563EB] bg-blue-50/70 font-bold text-slate-900'
                      : 'border-slate-200 bg-slate-50 font-semibold text-slate-600'
                  }`}
                >
                  <span className="truncate">
                    #{idx + 1}: {s.title || 'Untitled Slide'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSlide(idx, -1)}
                      className="rounded p-1 hover:bg-white disabled:opacity-30"
                      title="Move Up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === slides.length - 1}
                      onClick={() => moveSlide(idx, 1)}
                      className="rounded p-1 hover:bg-white disabled:opacity-30"
                      title="Move Down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {slides.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeSlide(idx)}
                        className="rounded p-1 text-rose-500 hover:bg-white"
                        title="Delete Slide"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {activeSlide && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Slide #{selectedIdx + 1} Title
                </label>
                <input
                  type="text"
                  value={activeSlide.title}
                  onChange={(e) => updateActiveSlide({ title: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Slide Bullets (one bullet per line)
                </label>
                <textarea
                  rows={5}
                  value={activeSlide.bullets}
                  onChange={(e) => updateActiveSlide({ bullets: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Slide Theme</label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => updateActiveSlide({ theme: th.id })}
                      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-bold ${
                        activeSlide.theme === th.id
                          ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full ${th.dot}`} />
                      <span>{th.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <DocPreviewCard
            title="Live 16:9 Slide Deck Preview"
            previewUrls={pdfOutput?.previewDataUrls || []}
            busy={busy}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
            onDownloadPdf={handleDownloadPdf}
            pdfLabel="Export Slides .PDF"
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
