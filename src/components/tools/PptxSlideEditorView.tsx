import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  PenTool,
  Plus,
  Presentation,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { applyTargetKbToPdf } from '../../utils/pdfTools';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { reportSystemError } from '../../utils/systemErrorTracker';
import {
  exportSlidesToPptxBlob,
  parsePptxFile,
  renderSlidesToPdfOutput,
  type EditablePptSlide,
  type SlideTheme,
} from '../../utils/ooxmlOffice';
import { DocPreviewCard } from './ToolPageShell';
import { OfficeEditorShell } from './OfficeEditorShell';

interface PptxSlideEditorViewProps {
  onBack: () => void;
}

const STARTER_SLIDES: EditablePptSlide[] = [
  {
    id: 's1',
    title: 'Quarterly Business & Project Review',
    bullets:
      'Executive Summary & Key Achievements\nCustomer Growth & Regional Expansion\nQ4 Targets & Operational Roadmap',
    theme: 'royal',
  },
  {
    id: 's2',
    title: 'Key Metrics & Performance',
    bullets:
      '98.5% On-time Delivery Across Branches\n35% Reduction in Print & Paper Waste\nOffline-First Mobile + Desktop Rollout Complete',
    theme: 'emerald',
  },
];

const THEMES: {
  id: SlideTheme;
  label: string;
  dot: string;
  bgClass: string;
  headerClass: string;
  textClass: string;
}[] = [
  {
    id: 'royal',
    label: 'Royal Blue',
    dot: 'bg-[#2563EB]',
    bgClass: 'bg-white',
    headerClass: 'bg-[#2563EB] text-white',
    textClass: 'text-slate-900',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    dot: 'bg-emerald-600',
    bgClass: 'bg-white',
    headerClass: 'bg-emerald-600 text-white',
    textClass: 'text-slate-900',
  },
  {
    id: 'slate',
    label: 'Dark Slate',
    dot: 'bg-slate-900',
    bgClass: 'bg-slate-900',
    headerClass: 'bg-slate-800 text-white',
    textClass: 'text-slate-100',
  },
  {
    id: 'amber',
    label: 'Warm Amber',
    dot: 'bg-amber-600',
    bgClass: 'bg-amber-50',
    headerClass: 'bg-amber-700 text-white',
    textClass: 'text-slate-900',
  },
];

export const PptxSlideEditorView: React.FC<PptxSlideEditorViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [history, setHistory] = useState<EditablePptSlide[][]>([STARTER_SLIDES]);
  const [histIdx, setHistIdx] = useState(0);
  const slides = history[histIdx] || STARTER_SLIDES;

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<'canvas' | 'pdf-preview'>('canvas');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pdfOutput, setPdfOutput] = useState<
    Awaited<ReturnType<typeof renderSlidesToPdfOutput>> | null
  >(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const activeSlide = slides[selectedIdx] || slides[0];
  const activeTheme = THEMES.find((t) => t.id === activeSlide.theme) || THEMES[0];

  const commitSlides = (updater: (prev: EditablePptSlide[]) => EditablePptSlide[]) => {
    const next = updater(slides);
    setHistory((prev) => [...prev.slice(0, histIdx + 1), next].slice(-30));
    setHistIdx((i) => Math.min(29, i + 1));
  };

  const handleUploadPptx = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErr('');
    setBusy(true);
    try {
      const parsed = await parsePptxFile(file);
      setHistory([parsed]);
      setHistIdx(0);
      setSelectedIdx(0);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to parse this .pptx deck.';
      setErr(msg);
      void reportSystemError('PowerPoint (.pptx) Editor', msg, e instanceof Error ? e.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setBusy(true);
      renderSlidesToPdfOutput(slides)
        .then((res) => setPdfOutput(res))
        .catch((e) => {
          const msg = e instanceof Error ? e.message : 'Failed to render slide deck preview.';
          setErr(msg);
          void reportSystemError('PowerPoint (.pptx) Editor', msg, e instanceof Error ? e.stack : undefined);
        })
        .finally(() => setBusy(false));
    }, 220);
    return () => clearTimeout(t);
  }, [slides]);

  const updateActiveSlide = (patch: Partial<EditablePptSlide>) => {
    commitSlides((prev) => prev.map((s, idx) => (idx === selectedIdx ? { ...s, ...patch } : s)));
  };

  const addSlide = () => {
    const next: EditablePptSlide = {
      id: `s-${Date.now()}`,
      title: `Slide ${slides.length + 1}`,
      bullets: 'Key Point 1\nKey Point 2\nKey Point 3',
      theme: activeSlide?.theme || 'royal',
    };
    commitSlides((prev) => [...prev, next]);
    setSelectedIdx(slides.length);
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    commitSlides((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setSelectedIdx(target);
  };

  const removeSlide = (idx: number) => {
    if (slides.length <= 1) return;
    commitSlides((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx((cur) => Math.max(0, cur >= idx ? cur - 1 : cur));
  };

  const handleDownloadPptx = async () => {
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const blob = await exportSlidesToPptxBlob(slides);
      await downloadBytes(
        blob,
        'Gear95-Presentation.pptx',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      );
      hapticNotify('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to export .pptx file.';
      setErr(msg);
      void reportSystemError('PowerPoint (.pptx) Editor', msg, e instanceof Error ? e.stack : undefined);
    }
  };

  const handleDownloadPdf = async () => {
    if (!pdfOutput) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const finalPdf = await applyTargetKbToPdf(pdfOutput.pdfBytes, targetKb);
      await downloadBytes(finalPdf, 'Gear95-Presentation-Slides.pdf', 'application/pdf');
      hapticNotify('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to export presentation PDF.';
      setErr(msg);
      void reportSystemError('PowerPoint (.pptx) Editor', msg, e instanceof Error ? e.stack : undefined);
    }
  };

  return (
    <>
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

      <OfficeEditorShell
        title={`Deck (${slides.length} Slides)`}
        subtitleBadge="100% Offline Slide Studio • 16:9 Vector PDF"
        icon={Presentation}
        iconAccentClass="bg-amber-50 text-amber-600"
        onBack={onBack}
        onOpenFile={() => {
          if (!requireAuthForAction()) return;
          fileRef.current?.click();
        }}
        openFileLabel="Open .PPTX"
        primaryExportLabel="Export .PPTX"
        primaryExportClass="bg-amber-600 hover:bg-amber-700 text-white"
        onPrimaryExport={() => void handleDownloadPptx()}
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
                      <span>Edit Slide</span>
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

            <div className="flex items-center gap-1">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateActiveSlide({ theme: t.id })}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-all ${
                    activeSlide.theme === t.id
                      ? 'border-blue-500 bg-blue-50 text-[#2563EB] shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${t.dot}`} />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={addSlide}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Slide</span>
            </button>
          </>
        }
      >
        {viewMode === 'pdf-preview' ? (
          <div className="mx-auto max-w-4xl">
            <DocPreviewCard
              title={`16:9 Print PDF (${slides.length} Slides)`}
              previewUrls={pdfOutput?.previewDataUrls || []}
              busy={busy}
              onDownloadPdf={() => void handleDownloadPdf()}
            />
          </div>
        ) : (
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 md:grid-cols-[230px_1fr]">
            {/* Left Slide Filmstrip Rail */}
            <aside className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Slides ({slides.length})
                </span>
                <button
                  type="button"
                  onClick={addSlide}
                  className="text-xs font-bold text-amber-600 hover:underline"
                >
                  + Add
                </button>
              </div>
              <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                {slides.map((s, idx) => {
                  const th = THEMES.find((t) => t.id === s.theme) || THEMES[0];
                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedIdx(idx)}
                      className={`cursor-pointer rounded-xl border p-2 transition-all ${
                        idx === selectedIdx
                          ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20'
                          : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700">
                          <span className={`h-2 w-2 rounded-full ${th.dot}`} />
                          Slide {idx + 1}
                        </span>
                        <div
                          className="flex items-center gap-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => moveSlide(idx, -1)}
                            disabled={idx === 0}
                            className="rounded p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSlide(idx, 1)}
                            disabled={idx === slides.length - 1}
                            className="rounded p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          {slides.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeSlide(idx)}
                              className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 truncate text-xs font-bold text-slate-900">{s.title}</p>
                    </div>
                  );
                })}
              </div>
            </aside>

            {/* Right Interactive 16:9 Live Slide Canvas */}
            <div className="flex flex-col items-center justify-start">
              <div
                className="w-full transition-transform duration-150"
                style={{
                  maxWidth: `${Math.round((860 * zoom) / 100)}px`,
                }}
              >
                <div
                  className={`flex aspect-[16/9] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 shadow-2xl ${activeTheme.bgClass}`}
                >
                  {/* Interactive Slide Header Bar */}
                  <div className={`px-6 py-4 sm:px-10 sm:py-6 ${activeTheme.headerClass}`}>
                    <input
                      type="text"
                      value={activeSlide.title}
                      onChange={(e) => updateActiveSlide({ title: e.target.value })}
                      placeholder="Click to enter Slide Heading..."
                      className="w-full bg-transparent text-lg font-extrabold text-white outline-none placeholder:text-white/60 sm:text-2xl"
                    />
                  </div>

                  {/* Interactive Slide Bullet Area */}
                  <div className="flex flex-1 flex-col justify-between p-6 sm:p-10">
                    <textarea
                      value={activeSlide.bullets}
                      onChange={(e) => updateActiveSlide({ bullets: e.target.value })}
                      placeholder="Click to type slide bullet points (one line per bullet)..."
                      className={`h-full w-full flex-1 resize-none bg-transparent text-sm font-semibold leading-relaxed outline-none sm:text-base ${activeTheme.textClass}`}
                    />
                    <div className="mt-2 flex items-center justify-between text-[11px] font-bold text-slate-400">
                      <span>Click title or body above to edit directly</span>
                      <span>
                        Slide {selectedIdx + 1} / {slides.length} • Gear95 Slides
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </OfficeEditorShell>
    </>
  );
};
