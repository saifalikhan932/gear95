import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FileUp, ShieldCheck, Wand2 } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { Footer } from './components/SeoSections';
import { PdfEditorWorkspace } from './components/PdfEditorWorkspace';
import { ToolWorkspace } from './components/ToolWorkspace';
import { DownloadAppsModal } from './components/DownloadAppsModal';
import { ToolIcon } from './components/ToolIcon';
import { AdSlot } from './components/AdSlot';
import { getToolById } from './data/tools';
import { createSamplePdf } from './utils/pdfWorker';
import type { EditorTab, EditorToolMode, ToolId } from './types/pdf';

type AppRoute =
  | { view: 'home' }
  | { view: 'tool'; toolId: ToolId }
  | {
      view: 'editor-picker';
      toolId: ToolId;
      initialTab: EditorTab;
      initialMode: EditorToolMode;
    }
  | {
      view: 'editor';
      pdfBytes: Uint8Array;
      fileName: string;
      initialTab: EditorTab;
      initialMode: EditorToolMode;
    };

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('gear95-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [route, setRoute] = useState<AppRoute>({ view: 'home' });
  const [pickerDragging, setPickerDragging] = useState(false);
  const [downloadModal, setDownloadModal] = useState<{
    open: boolean;
    focus: 'windows' | 'android' | null;
  }>({ open: false, focus: null });
  const pickerInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('gear95-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [darkMode]);

  const openFileInEditor = async (
    file: File,
    initialTab: EditorTab = 'edit',
    initialMode: EditorToolMode = 'edit-text'
  ) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    setRoute({
      view: 'editor',
      pdfBytes: bytes,
      fileName: file.name,
      initialTab,
      initialMode,
    });
  };

  const openSampleInEditor = async (
    initialTab: EditorTab = 'edit',
    initialMode: EditorToolMode = 'edit-text'
  ) => {
    const bytes = await createSamplePdf();
    setRoute({
      view: 'editor',
      pdfBytes: bytes,
      fileName: 'gear95-sample-proposal.pdf',
      initialTab,
      initialMode,
    });
  };

  const handleSelectTool = (toolId: ToolId) => {
    const tool = getToolById(toolId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (tool.opensEditor) {
      setRoute({
        view: 'editor-picker',
        toolId,
        initialTab: tool.initialEditorTab || 'edit',
        initialMode: tool.initialEditorMode || 'edit-text',
      });
    } else {
      setRoute({ view: 'tool', toolId });
    }
  };

  if (route.view === 'editor') {
    return (
      <PdfEditorWorkspace
        pdfBytes={route.pdfBytes}
        fileName={route.fileName}
        initialTab={route.initialTab}
        initialMode={route.initialMode}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onExit={() => setRoute({ view: 'home' })}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900 transition-colors dark:bg-[#0F172A] dark:text-slate-100">
      <Navbar
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onGoHome={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          setRoute({ view: 'home' });
        }}
        onSelectTool={handleSelectTool}
        onOpenDownloadModal={(focus = null) => setDownloadModal({ open: true, focus })}
      />

      <div className="flex-1">
        {route.view === 'home' && (
          <LandingPage
            onOpenPdfInEditor={(file) => openFileInEditor(file, 'edit', 'edit-text')}
            onTrySamplePdf={() => openSampleInEditor('edit', 'edit-text')}
            onSelectTool={handleSelectTool}
            onOpenDownloadModal={(focus = null) => setDownloadModal({ open: true, focus })}
          />
        )}

        {route.view === 'tool' && (
          <ToolWorkspace
            tool={getToolById(route.toolId)}
            onBack={() => setRoute({ view: 'home' })}
            onOpenInEditor={(bytes, name) =>
              setRoute({
                view: 'editor',
                pdfBytes: bytes,
                fileName: name,
                initialTab: 'edit',
                initialMode: 'edit-text',
              })
            }
          />
        )}

        {route.view === 'editor-picker' && (() => {
          const tool = getToolById(route.toolId);
          return (
            <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
              <button
                type="button"
                onClick={() => setRoute({ view: 'home' })}
                className="mb-6 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>All PDF Tools</span>
              </button>

              <div className="text-center">
                <div
                  className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl ${tool.accentBg} ${tool.accentText}`}
                >
                  <ToolIcon name={tool.iconName} className="h-7 w-7" />
                </div>
                <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
                  {tool.name}
                </h1>
                <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-400">
                  {tool.shortDesc}
                </p>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setPickerDragging(true);
                }}
                onDragLeave={() => setPickerDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setPickerDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) openFileInEditor(f, route.initialTab, route.initialMode);
                }}
                onClick={() => pickerInputRef.current?.click()}
                className={`mt-8 cursor-pointer rounded-3xl border-2 border-dashed p-12 text-center transition-all ${
                  pickerDragging
                    ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/40'
                    : 'border-blue-300 bg-slate-50/70 hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900/80'
                }`}
              >
                <input
                  ref={pickerInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) openFileInEditor(f, route.initialTab, route.initialMode);
                    e.target.value = '';
                  }}
                />
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-lg shadow-blue-600/25">
                  <FileUp className="h-7 w-7" />
                </div>
                <span className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-3 text-sm font-bold text-white shadow">
                  Select PDF File to {tool.name}
                </span>
                <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                  or drag &amp; drop a PDF here • opens directly in the Gear95 Editor
                </p>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openSampleInEditor(route.initialTab, route.initialMode);
                  }}
                  className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-blue-600 shadow-xs hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>Try Sample PDF</span>
                </button>
              </div>

              <div className="mt-5 flex items-center justify-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
                <span>100% Client-Side • Zero Uploads</span>
              </div>

              <AdSlot variant="bottom" className="mt-10" />
            </main>
          );
        })()}
      </div>

      <Footer
        onGoHome={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          setRoute({ view: 'home' });
        }}
      />

      {downloadModal.open && (
        <DownloadAppsModal
          initialFocus={downloadModal.focus}
          onClose={() => setDownloadModal({ open: false, focus: null })}
        />
      )}
    </div>
  );
}

export default App;
