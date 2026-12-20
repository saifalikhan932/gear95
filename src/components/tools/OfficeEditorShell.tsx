import React from 'react';
import {
  ArrowLeft,
  Download,
  FileUp,
  Gauge,
  Redo2,
  ShieldCheck,
  Undo2,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';

interface OfficeEditorShellProps {
  title: string;
  subtitleBadge: string;
  icon: LucideIcon;
  iconAccentClass: string;
  onBack: () => void;
  onOpenFile: () => void;
  openFileLabel: string;
  primaryExportLabel: string;
  primaryExportClass?: string;
  onPrimaryExport: () => void;
  secondaryExportLabel?: string;
  onSecondaryExport?: () => void;
  onExportPdf: () => void;
  exportPdfLabel?: string;
  busy?: boolean;
  error?: string;
  zoom: number;
  onZoomChange: (nextZoom: number) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  targetKb: number | null;
  onTargetKbChange: (kb: number | null) => void;
  ribbon: React.ReactNode;
  children: React.ReactNode;
}

export const OfficeEditorShell: React.FC<OfficeEditorShellProps> = ({
  title,
  subtitleBadge,
  icon: Icon,
  iconAccentClass,
  onBack,
  onOpenFile,
  openFileLabel,
  primaryExportLabel,
  primaryExportClass = 'bg-indigo-600 hover:bg-indigo-700 text-white',
  onPrimaryExport,
  secondaryExportLabel,
  onSecondaryExport,
  onExportPdf,
  exportPdfLabel = 'Export Vector PDF',
  busy = false,
  error = '',
  zoom,
  onZoomChange,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  targetKb,
  onTargetKbChange,
  ribbon,
  children,
}) => {
  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col bg-slate-100 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Row 1: Unified Studio Action Header (matches PdfEditorWorkspace chrome) */}
      <header className="sticky top-0 z-30 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-2.5 py-2 sm:px-5 md:min-h-14 dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tools</span>
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconAccentClass}`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="max-w-[180px] truncate text-xs font-extrabold text-slate-900 sm:max-w-[260px] sm:text-sm dark:text-white">
                {title}
              </div>
              <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3 w-3 shrink-0" />
                <span className="truncate">{subtitleBadge}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Center/Right Studio Actions */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {(onUndo || onRedo) && (
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                title="Undo"
                className="rounded-md p-1.5 text-slate-600 hover:bg-white disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                title="Redo"
                className="rounded-md p-1.5 text-slate-600 hover:bg-white disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Zoom Controls */}
          <div className="hidden items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 sm:flex dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(60, zoom - 10))}
              title="Zoom Out"
              className="rounded-md p-1.5 text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(100)}
              className="min-w-[44px] px-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(150, zoom + 10))}
              title="Zoom In"
              className="rounded-md p-1.5 text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenFile}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{openFileLabel}</span>
            <span className="sm:hidden">Open</span>
          </button>

          {secondaryExportLabel && onSecondaryExport && (
            <button
              type="button"
              onClick={onSecondaryExport}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{secondaryExportLabel}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPrimaryExport}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold shadow-xs transition-colors ${primaryExportClass}`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{primaryExportLabel}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-extrabold text-white shadow-sm shadow-blue-600/20 hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exportPdfLabel}</span>
          </button>
        </div>
      </header>

      {/* Row 2: Visual Formatting Ribbon + Universal Target KB Preset */}
      <div className="no-scrollbar flex shrink-0 items-center justify-between gap-3 overflow-x-auto border-b border-slate-200 bg-slate-50/95 px-3 py-2 sm:px-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex shrink-0 items-center gap-1.5">{ribbon}</div>

        <div className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 dark:border-slate-700 dark:bg-slate-800">
          <Gauge className="h-3.5 w-3.5 text-[#2563EB]" />
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
            PDF Size:
          </span>
          <select
            value={targetKb === null ? 'orig' : String(targetKb)}
            onChange={(e) => {
              const v = e.target.value;
              onTargetKbChange(v === 'orig' ? null : Number(v));
            }}
            className="bg-transparent text-[11px] font-extrabold text-slate-900 outline-none dark:text-white"
          >
            <option value="orig">Vector Sharp (Original)</option>
            <option value="50">≤ 50 KB</option>
            <option value="100">≤ 100 KB</option>
            <option value="200">≤ 200 KB</option>
            <option value="250">≤ 250 KB</option>
            <option value="500">≤ 500 KB</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="mx-auto mt-3 w-full max-w-4xl px-4">
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
            {error}
          </div>
        </div>
      )}

      {/* Main Interactive Document Canvas Area */}
      <div className="flex-1 overflow-auto p-3 pb-24 sm:p-6 md:pb-10">{children}</div>
    </div>
  );
};
