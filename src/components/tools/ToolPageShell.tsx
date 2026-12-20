import React from 'react';
import {
  ArrowLeft,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Share2,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { isNativeApp } from '../../utils/nativeFile';
import { hapticTap } from '../../utils/haptics';
import { TargetKbSelector } from '../TargetKbSelector';

interface ToolPageShellProps {
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass?: string;
  badgeText?: string;
  onBack: () => void;
  children: React.ReactNode;
}

export const ToolPageShell: React.FC<ToolPageShellProps> = ({
  title,
  subtitle,
  icon: Icon,
  accentClass = 'bg-blue-50 text-[#2563EB]',
  badgeText = '100% Offline • Preview Free Before Download',
  onBack,
  children,
}) => {
  return (
    <main
      className={`mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 ${
        isNativeApp() ? 'pb-28' : 'pb-14'
      }`}
    >
      <button
        type="button"
        onClick={() => {
          hapticTap('light');
          onBack();
        }}
        className="mb-5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>All Tools</span>
      </button>

      <div className="mb-6 flex flex-col items-center text-center">
        <div className={`mb-3 flex h-14 w-14 items-center justify-center rounded-2xl ${accentClass}`}>
          <Icon className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
          {title}
        </h1>
        <p className="mt-1.5 max-w-2xl text-xs text-slate-600 sm:text-sm dark:text-slate-400">
          {subtitle}
        </p>
        <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
          <ShieldCheck className="h-4 w-4" />
          {badgeText}
        </span>
      </div>

      {children}
    </main>
  );
};

interface DocPreviewCardProps {
  title?: string;
  previewUrls: string[];
  busy: boolean;
  emptyText?: string;
  onRefreshPreview?: () => void;
  onDownloadPdf?: () => void;
  onDownloadJpg?: () => void;
  onShareWhatsApp?: () => void;
  pdfLabel?: string;
  jpgLabel?: string;
  targetKb?: number | null;
  onTargetKbChange?: (kb: number | null) => void;
}

export const DocPreviewCard: React.FC<DocPreviewCardProps> = ({
  title = 'Live High-Res Print Preview',
  previewUrls,
  busy,
  emptyText = 'Fill in details or upload a file to generate preview.',
  onRefreshPreview,
  onDownloadPdf,
  onDownloadJpg,
  onShareWhatsApp,
  pdfLabel = 'Download Print PDF',
  jpgLabel = 'Download JPG Image',
  targetKb,
  onTargetKbChange,
}) => {
  const [pageIdx, setPageIdx] = React.useState(0);
  const [zoomPct, setZoomPct] = React.useState(100);
  React.useEffect(() => {
    if (pageIdx >= previewUrls.length) setPageIdx(0);
  }, [previewUrls.length, pageIdx]);

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{title}</h3>
          {previewUrls.length > 1 && (
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[#2563EB]">
              Page {pageIdx + 1} of {previewUrls.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {previewUrls.length > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={pageIdx <= 0}
                onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-700 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={pageIdx >= previewUrls.length - 1}
                onClick={() => setPageIdx((i) => Math.min(previewUrls.length - 1, i + 1))}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
          {previewUrls.length > 0 && (
            <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5 text-[11px] font-bold text-slate-700">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(75, z - 25))}
                title="Zoom Out"
                className="rounded p-1 hover:bg-white"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomPct(100)}
                title="Reset Zoom"
                className="px-1"
              >
                {zoomPct}%
              </button>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(200, z + 25))}
                title="Zoom In"
                className="rounded p-1 hover:bg-white"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {onRefreshPreview && (
            <button
              type="button"
              disabled={busy}
              onClick={onRefreshPreview}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Update Preview</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex min-h-[340px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 p-3 dark:border-slate-800 dark:bg-slate-950">
        {busy ? (
          <div className="flex flex-col items-center gap-2 text-slate-500">
            <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
            <span className="text-xs font-semibold">Rendering crisp print document...</span>
          </div>
        ) : previewUrls.length > 0 ? (
          <img
            src={previewUrls[pageIdx] || previewUrls[0]}
            alt="Generated document preview"
            style={
              zoomPct === 100
                ? undefined
                : { transform: `scale(${zoomPct / 100})`, transformOrigin: 'top center' }
            }
            className="max-h-[540px] w-auto rounded-lg bg-white object-contain shadow-md transition-transform"
          />
        ) : (
          <p className="max-w-xs text-center text-xs font-semibold text-slate-500">{emptyText}</p>
        )}
      </div>

      {onTargetKbChange && (
        <div className="mt-4">
          <TargetKbSelector
            compact
            targetKb={targetKb ?? null}
            onChange={onTargetKbChange}
          />
        </div>
      )}

      {(onDownloadPdf || onDownloadJpg || onShareWhatsApp) && (
        <div className="mt-4 flex flex-wrap gap-2.5">
          {onDownloadPdf && (
            <button
              type="button"
              disabled={busy || previewUrls.length === 0}
              onClick={onDownloadPdf}
              className="flex min-w-[165px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3 text-sm font-bold text-white shadow-md shadow-blue-600/20 hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{pdfLabel}</span>
            </button>
          )}
          {onDownloadJpg && (
            <button
              type="button"
              disabled={busy || previewUrls.length === 0}
              onClick={onDownloadJpg}
              className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <ImageIcon className="h-4 w-4 text-[#2563EB]" />
              <span>{jpgLabel}</span>
            </button>
          )}
          {onShareWhatsApp && (
            <button
              type="button"
              disabled={busy || previewUrls.length === 0}
              onClick={onShareWhatsApp}
              className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              <span>WhatsApp Share</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
