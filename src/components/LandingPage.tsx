import React, { useMemo, useRef, useState } from 'react';
import {
  Clock,
  Crown,
  Download,
  FileText,
  FileUp,
  Gift,
  LockOpen,
  PenTool,
  ShieldCheck,
  Sparkles,
  Type,
  Wand2,
} from 'lucide-react';
import { APP_DOWNLOADS, getDownloadAnchorProps, type DownloadPlatformId } from '../config/downloads';
import { useAuth } from '../contexts/AuthContext';
import { confirmLargeFileOnMobile } from '../utils/pdfCanvasCore';
import { formatFileSize } from '../utils/pdfWorker';
import { formatRelativeDate, getRecentFiles, readRecentFileBytes } from '../utils/recentFiles';
import { SeoSections } from './SeoSections';

interface LandingPageProps {
  onOpenPdfInEditor: (file: File) => void;
  onOpenPdfBytesInEditor?: (bytes: Uint8Array, fileName: string) => void;
  onTrySamplePdf: () => void;
  onOpenDownloadModal: (focus?: DownloadPlatformId | null) => void;
  isMobileBrowser?: boolean;
}

const CAPABILITY_HIGHLIGHTS = [
  {
    icon: Type,
    title: 'Edit Text Seamlessly',
    desc: 'Surgical sub-string inline edits with multi-directional background texture cloning keep untouched Hindi & English lines 100% original.',
    iconClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400',
  },
  {
    icon: PenTool,
    title: 'Add Signatures & Images',
    desc: 'Draw or upload crisp ink signatures, add business stamps & watermarks, annotate pages, and replace embedded photos effortlessly.',
    iconClass: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
  },
  {
    icon: LockOpen,
    title: 'Unlock & 300-DPI Print Export',
    desc: 'Unlock password-protected PDFs like e-Aadhaar, adjust target KB size, and save crisp 300-DPI print-ready PDFs offline.',
    iconClass: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenPdfInEditor,
  onOpenPdfBytesInEditor,
  onTrySamplePdf,
  onOpenDownloadModal,
  isMobileBrowser = false,
}) => {
  const { user, isProActive, requireAuthForAction, setShowReferralModal, setShowUpgradeModal, openAuthModal } =
    useAuth();
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const recentPdfs = useMemo(
    () =>
      getRecentFiles()
        .filter((f) => !f.isTrashed && f.fileName.toLowerCase().endsWith('.pdf'))
        .slice(0, 4),
    []
  );

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!requireAuthForAction()) return;
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      if (!confirmLargeFileOnMobile(file)) return;
      onOpenPdfInEditor(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (confirmLargeFileOnMobile(file)) {
        onOpenPdfInEditor(file);
      }
      e.target.value = '';
    }
  };

  return (
    <main>
      {/* Minimalist High-Trust Hero Workspace */}
      <section className="relative overflow-hidden px-4 pb-12 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 bg-gradient-to-b from-blue-50/75 via-indigo-50/30 to-transparent dark:from-blue-950/30 dark:via-slate-900/10"
        />

        <div className="mx-auto max-w-4xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/90 px-3.5 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>100% On-Device PDF Editor • Zero Server File Uploads</span>
          </div>

          <h1 className="font-display text-3xl font-black tracking-tight text-slate-900 sm:text-5xl dark:text-white">
            Edit Any PDF Seamlessly —{' '}
            <span className="bg-gradient-to-r from-[#2563EB] to-indigo-600 bg-clip-text text-transparent">
              Print-Grade &amp; Offline
            </span>
          </h1>

          <p className="mx-auto mt-3.5 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
            Click any word to edit inline with texture cloning, preserve Hindi &amp; English formatting, add signatures or images, unlock password PDFs, and export crisp 300-DPI files.
          </p>

          {/* Prominent PDF Dropzone Card */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileInputRef.current?.click();
            }}
            className={`mx-auto mt-8 max-w-2xl cursor-pointer rounded-3xl border-2 border-dashed p-8 transition-all sm:p-12 ${
              dragging
                ? 'scale-[1.01] border-[#2563EB] bg-blue-50/90 shadow-xl dark:bg-blue-950/40'
                : 'border-blue-300/90 bg-white shadow-lg shadow-blue-600/5 hover:border-[#2563EB] hover:shadow-xl dark:border-slate-700 dark:bg-slate-900'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2563EB] to-indigo-600 text-white shadow-lg shadow-blue-600/25">
              <FileUp className="h-8 w-8" />
            </div>

            <span className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563EB] to-indigo-600 px-7 py-3.5 text-sm font-extrabold text-white shadow-md shadow-blue-600/25 sm:text-base">
              <span>Select PDF File to Edit</span>
            </span>

            <p className="mt-3 text-xs font-medium text-slate-500 sm:text-sm dark:text-slate-400">
              or drag &amp; drop any PDF file here • opens directly in the editor
            </p>

            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-6 flex flex-wrap items-center justify-center gap-2.5"
            >
              <button
                type="button"
                onClick={onTrySamplePdf}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-4 py-1.5 text-xs font-bold text-[#2563EB] transition-colors hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>Try Sample PDF</span>
              </button>

              {isMobileBrowser ? (
                <a
                  {...getDownloadAnchorProps(APP_DOWNLOADS.android)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-4 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Get Android App (APK)</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenDownloadModal(null)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Download Desktop &amp; Mobile Apps</span>
                </button>
              )}
            </div>
          </div>

          {/* Account / Plan / Referral Quick Strip */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
            {user ? (
              <button
                type="button"
                onClick={() => setShowUpgradeModal(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/80 px-3.5 py-1 text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
              >
                <Crown className="h-3.5 w-3.5 text-amber-500" />
                <span>
                  {isProActive
                    ? 'Gear95 Pro Unlimited Active'
                    : `${user.freeUsesRemaining} Free Trials Left • Upgrade from ₹19/mo`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal(false)}
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/80 px-3.5 py-1 text-[#2563EB] hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Sign in for 2 Free PDF Trials • Pro ₹19/mo or ₹149/yr</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowReferralModal(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3.5 py-1 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              <Gift className="h-3.5 w-3.5" />
              <span>Refer 3 Friends → 1 Month Pro Free</span>
            </button>
          </div>
        </div>
      </section>

      {/* Recent PDFs Quick Re-Open Strip (when local recents exist) */}
      {recentPdfs.length > 0 && onOpenPdfBytesInEditor && (
        <section className="mx-auto max-w-5xl px-4 pb-8 sm:px-6 lg:px-8">
          <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5 text-[#2563EB]" />
            <span>Recent PDFs on This Device</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentPdfs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={async () => {
                  try {
                    const bytes = await readRecentFileBytes(item);
                    onOpenPdfBytesInEditor(bytes, item.fileName);
                  } catch {
                    // skip stale file handle
                  }
                }}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-xs transition-all hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                  <FileText className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {item.fileName}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {formatFileSize(item.sizeBytes)} • {formatRelativeDate(item.updatedAt)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 3 Key PDF Editor Capability Cards */}
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-3">
          {CAPABILITY_HIGHLIGHTS.map((cap) => (
            <div
              key={cap.title}
              className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs transition-all hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/75"
            >
              <div
                className={`mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl ${cap.iconClass}`}
              >
                <cap.icon className="h-6 w-6" />
              </div>
              <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                {cap.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {cap.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      <SeoSections />
    </main>
  );
};
