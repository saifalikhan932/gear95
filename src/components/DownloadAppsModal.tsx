import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  Laptop,
  Monitor,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  TabletSmartphone,
  X,
} from 'lucide-react';
import {
  APP_DOWNLOADS,
  getDownloadAnchorProps,
  type DownloadPlatformId,
} from '../config/downloads';
import { BrandLogo, Gear95Mark } from './BrandLogo';

interface DownloadAppsModalProps {
  onClose: () => void;
  initialFocus?: DownloadPlatformId | null;
}

export const DownloadAppsModal: React.FC<DownloadAppsModalProps> = ({
  onClose,
  initialFocus = null,
}) => {
  const [showAndroidNotice, setShowAndroidNotice] = useState(
    initialFocus === 'android' && !APP_DOWNLOADS.android.available
  );
  const [showIosGuide, setShowIosGuide] = useState(initialFocus === 'ios');
  const targets = [
    APP_DOWNLOADS.windows,
    APP_DOWNLOADS.macos,
    APP_DOWNLOADS.android,
    APP_DOWNLOADS.ios,
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3">
            {showIosGuide && (
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>All Platforms</span>
              </button>
            )}
            <BrandLogo size="sm" />
            <div className="hidden h-5 w-px bg-slate-200 sm:block dark:bg-slate-700" />
            <div className="hidden sm:block">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {showIosGuide ? 'Install Gear95 on iPhone & iPad' : 'Download Gear95 Apps'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {showIosGuide
                  ? 'Full-screen standalone iOS experience via Safari'
                  : 'Windows, macOS, Android & iOS / iPadOS'}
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

        {/* Visual Apple-Style iOS Installation Guide */}
        {showIosGuide ? (
          <div className="p-6 sm:p-8">
            <div className="flex flex-col items-center gap-6 rounded-3xl border border-slate-200/80 bg-gradient-to-br from-slate-50 via-white to-blue-50/60 p-6 sm:flex-row dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-blue-950/30">
              {/* Mock iPhone Home Screen App Icon Preview */}
              <div className="flex shrink-0 flex-col items-center rounded-3xl border border-slate-200 bg-white px-7 py-6 shadow-md dark:border-slate-700 dark:bg-slate-900">
                <div className="rounded-[22px] p-1 shadow-xl shadow-blue-600/25">
                  <Gear95Mark className="h-20 w-20" />
                </div>
                <span className="mt-2.5 font-display text-sm font-bold text-slate-900 dark:text-white">
                  Gear95
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                  Standalone iOS App
                </span>
              </div>

              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-[11px] font-bold text-white dark:bg-white dark:text-slate-900">
                  <TabletSmartphone className="h-3.5 w-3.5" />
                  <span>iOS &amp; iPadOS Install Guide</span>
                </span>
                <h3 className="font-display mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">
                  Add Gear95 to Your Home Screen
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Install Gear95 directly on your iPhone or iPad in 3 quick taps—no App Store download needed. It launches full-screen with our Royal Blue icon and works privately offline.
                </p>
              </div>
            </div>

            {/* 3 Visual Apple Steps */}
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-3 flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
                    <Compass className="h-5 w-5" />
                  </span>
                  <span className="font-display text-xl font-extrabold text-slate-300 dark:text-slate-700">
                    01
                  </span>
                </div>
                <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Open in Safari
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Visit Gear95 using Apple <strong>Safari</strong> on your iPhone or iPad.
                </p>
              </div>

              <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-5 dark:border-blue-900/60 dark:bg-blue-950/20">
                <div className="mb-3 flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm">
                    <Share className="h-5 w-5" />
                  </span>
                  <span className="font-display text-xl font-extrabold text-blue-300 dark:text-blue-800">
                    02
                  </span>
                </div>
                <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Tap the Share Icon
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Tap the Safari <strong>Share</strong> button (box with upward arrow) in the bottom or top toolbar.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-3 flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400">
                    <PlusSquare className="h-5 w-5" />
                  </span>
                  <span className="font-display text-xl font-extrabold text-slate-300 dark:text-slate-700">
                    03
                  </span>
                </div>
                <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  &ldquo;Add to Home Screen&rdquo;
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Scroll down, tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong> in the top right.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#2563EB] px-6 py-2.5 text-sm font-bold text-white shadow-md shadow-blue-600/20 hover:bg-[#1D4ED8]"
              >
                Got It
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Android Coming Soon Popup Banner (only shown if unavailable) */}
            {showAndroidNotice && (
              <div className="mx-6 mt-5 flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="text-xs font-extrabold">Android App (APK) Coming Soon</p>
                    <p className="mt-0.5 text-xs text-amber-800/90 dark:text-amber-300/90">
                      Our signed Android APK release is wrapping up final testing.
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

            {/* Platform Cards: Windows, macOS, Android, iOS */}
            <div className="grid gap-4 p-6 sm:grid-cols-2">
              {targets.map((item) => {
                const isWin = item.id === 'windows';
                const isMac = item.id === 'macos';
                const isIos = item.id === 'ios';
                const isHighlighted = initialFocus === item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between rounded-2xl border p-5 transition-all ${
                      isHighlighted
                        ? 'border-[#2563EB] bg-blue-50/40 ring-2 ring-blue-500/25 dark:border-blue-500 dark:bg-blue-950/25'
                        : 'border-slate-200 bg-slate-50/60 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-blue-700'
                    }`}
                  >
                    <div>
                      <div className="mb-4 flex items-center justify-between">
                        <span
                          className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl shadow-sm ${
                            isWin
                              ? 'bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white'
                              : isMac
                                ? 'bg-gradient-to-br from-indigo-600 to-blue-700 text-white'
                                : isIos
                                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                                  : item.available
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {isWin ? (
                            <Monitor className="h-5 w-5" />
                          ) : isMac ? (
                            <Laptop className="h-5 w-5" />
                          ) : isIos ? (
                            <TabletSmartphone className="h-5 w-5" />
                          ) : (
                            <Smartphone className="h-5 w-5" />
                          )}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[10px] font-bold shadow-xs ring-1 ${
                            item.available
                              ? 'bg-white text-slate-600 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                              : 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-800'
                          }`}
                        >
                          {item.badge}
                        </span>
                      </div>

                      <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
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
                        <span>{item.fileSize}</span>
                        <span>{item.version}</span>
                      </div>

                      {isIos ? (
                        <button
                          type="button"
                          onClick={() => setShowIosGuide(true)}
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-md transition-all hover:bg-slate-800 active:scale-[0.98] dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                        >
                          <PlusSquare className="h-4 w-4" />
                          <span>Download for iOS</span>
                        </button>
                      ) : item.available ? (
                        <a
                          {...getDownloadAnchorProps(item)}
                          className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold text-white shadow-md transition-all active:scale-[0.98] ${
                            isWin
                              ? 'bg-[#2563EB] shadow-blue-600/25 hover:bg-[#1D4ED8]'
                              : isMac
                                ? 'bg-indigo-600 shadow-indigo-600/25 hover:bg-indigo-700'
                                : 'bg-emerald-600 shadow-emerald-600/20 hover:bg-emerald-700'
                          }`}
                        >
                          <Download className="h-4 w-4" />
                          <span>
                            Download{' '}
                            {isWin
                              ? 'Windows (.exe)'
                              : isMac
                                ? 'macOS (.dmg)'
                                : 'Android (.apk)'}
                          </span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowAndroidNotice(true)}
                          className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950"
                        >
                          <Clock className="h-4 w-4" />
                          <span>APK Coming Soon</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Footer note */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            100% Free • No Watermarks • Local On-Device Processing
          </span>
          <span className="text-[11px]">
            Windows • Android • iOS &amp; iPadOS
          </span>
        </div>
      </div>
    </div>
  );
};
