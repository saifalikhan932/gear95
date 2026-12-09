import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Monitor,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { APP_DOWNLOADS, getDownloadAnchorProps } from '../config/downloads';
import { BrandLogo } from './BrandLogo';

interface DownloadAppsModalProps {
  onClose: () => void;
  initialFocus?: 'windows' | 'android' | null;
}

export const DownloadAppsModal: React.FC<DownloadAppsModalProps> = ({
  onClose,
  initialFocus = null,
}) => {
  const [showAndroidNotice, setShowAndroidNotice] = useState(initialFocus === 'android');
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

        {/* Android Coming Soon Popup Banner */}
        {showAndroidNotice && (
          <div className="mx-6 mt-5 flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="text-xs font-extrabold">Android App (APK) Coming Soon</p>
                <p className="mt-0.5 text-xs text-amber-800/90 dark:text-amber-300/90">
                  Our signed Android APK release is wrapping up final testing. Meanwhile, Gear95 works smoothly in any Android mobile browser with 100% local privacy.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAndroidNotice(false)}
              aria-label="Dismiss notice"
              className="rounded-lg p-1 text-amber-600 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-900/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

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
                          : item.available
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {isWin ? (
                        <Monitor className="h-6 w-6" />
                      ) : (
                        <Smartphone className="h-6 w-6" />
                      )}
                    </span>
                    <span
                      className={`rounded-full px-3 py-1 text-[11px] font-bold shadow-xs ring-1 ${
                        item.available
                          ? 'bg-white text-slate-600 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                          : 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-800'
                      }`}
                    >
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
                    <span>{item.available ? item.fileName : 'In Testing'}</span>
                  </div>

                  {item.available ? (
                    <a
                      {...getDownloadAnchorProps(item)}
                      className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white shadow-md transition-all active:scale-[0.98] ${
                        isWin
                          ? 'bg-[#2563EB] shadow-blue-600/25 hover:bg-[#1D4ED8]'
                          : 'bg-emerald-600 shadow-emerald-600/20 hover:bg-emerald-700'
                      }`}
                    >
                      <Download className="h-4 w-4" />
                      <span>Download {isWin ? 'Windows (.exe)' : 'Android (.apk)'}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowAndroidNotice(true)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950"
                    >
                      <Clock className="h-4 w-4" />
                      <span>Android App (APK) Coming Soon</span>
                    </button>
                  )}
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
