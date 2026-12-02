import React from 'react';
import {
  CheckCircle2,
  Download,
  Monitor,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { APP_DOWNLOADS } from '../config/downloads';
import { BrandLogo } from './BrandLogo';

interface DownloadAppsModalProps {
  onClose: () => void;
  initialFocus?: 'windows' | 'android' | null;
}

export const DownloadAppsModal: React.FC<DownloadAppsModalProps> = ({
  onClose,
  initialFocus = null,
}) => {
  const targets = [APP_DOWNLOADS.windows, APP_DOWNLOADS.android];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" />
            <div className="hidden h-5 w-px bg-slate-200 sm:block dark:bg-slate-700" />
            <div className="hidden sm:block">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Download Native Apps
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Offline Windows Desktop &amp; Android Mobile Editions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download modal"
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cards */}
        <div className="grid gap-5 p-6 sm:grid-cols-2">
          {targets.map((item) => {
            const isWin = item.id === 'windows';
            const isHighlighted = initialFocus === item.id;
            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between rounded-2xl border p-6 transition-all ${
                  isHighlighted
                    ? 'border-[#2563EB] bg-blue-50/40 ring-2 ring-blue-500/25 dark:border-blue-500 dark:bg-blue-950/25'
                    : 'border-slate-200 bg-slate-50/60 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-blue-700'
                }`}
              >
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <span
                      className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl shadow-sm ${
                        isWin
                          ? 'bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {isWin ? (
                        <Monitor className="h-6 w-6" />
                      ) : (
                        <Smartphone className="h-6 w-6" />
                      )}
                    </span>
                    <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-600 shadow-xs ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                      {item.badge}
                    </span>
                  </div>

                  <h3 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.subtitle}
                  </p>

                  <ul className="mt-4 space-y-2">
                    {item.highlights.map((hl) => (
                      <li
                        key={hl}
                        className="flex items-start gap-2 text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-blue-400" />
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 border-t border-slate-200/80 pt-4 dark:border-slate-700/70">
                  <div className="mb-3 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>
                      {item.version} • {item.fileSize}
                    </span>
                    <span>{item.fileName}</span>
                  </div>
                  <a
                    href={item.url}
                    download={item.fileName}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white shadow-md transition-all active:scale-[0.98] ${
                      isWin
                        ? 'bg-[#2563EB] shadow-blue-600/25 hover:bg-[#1D4ED8]'
                        : 'bg-emerald-600 shadow-emerald-600/20 hover:bg-emerald-700'
                    }`}
                  >
                    <Download className="h-4 w-4" />
                    <span>Download {isWin ? 'Windows (.exe)' : 'Android (.apk)'}</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer note */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            100% Free • No Watermarks • Local On-Device Processing
          </span>
          <span className="text-[11px]">
            Installer path configurable in <code className="font-mono">src/config/downloads.ts</code>
          </span>
        </div>
      </div>
    </div>
  );
};
