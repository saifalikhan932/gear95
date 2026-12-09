import React from 'react';
import { CheckCircle2, FileText, Lock, Moon, ShieldCheck, Smartphone, Sun, Zap } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface MobileAboutViewProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const MobileAboutView: React.FC<MobileAboutViewProps> = ({
  darkMode,
  onToggleDarkMode,
}) => {
  return (
    <main className="mx-auto max-w-xl px-4 pb-24 pt-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <BrandLogo size="lg" showTagline />
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
            v1.0.0
          </span>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Gear95 is a complete, 100% on-device PDF editor and all-in-one PDF toolkit. Edit text inline, sign contracts, merge, split, compress, convert, and protect PDFs with zero server uploads.
        </p>

        <div className="mt-5 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            {darkMode ? (
              <Moon className="h-5 w-5 text-blue-400" />
            ) : (
              <Sun className="h-5 w-5 text-amber-500" />
            )}
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Appearance
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {darkMode ? 'Dark Slate Mode' : 'Crisp Light Mode'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8]"
          >
            Switch
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-3">
        {[
          {
            icon: ShieldCheck,
            title: '100% Private & Offline',
            desc: 'All PDF processing runs inside local device memory. Documents are never transmitted anywhere.',
          },
          {
            icon: Zap,
            title: '25+ All-in-One PDF Tools',
            desc: 'Inline text editing, Draw/Type/Image signatures, PDF to Word/JPG/PNG/CSV, Merge, Split, Compress, and AES-256 lock.',
          },
          {
            icon: Smartphone,
            title: 'Native Device Storage',
            desc: 'Exported PDFs, Word docs, and images save directly to Documents/Gear95 with instant Open & Share.',
          },
          {
            icon: Lock,
            title: 'No Watermarks or Accounts',
            desc: 'Clean, print-ready exports with zero Gear95 branding added to your documents.',
          },
        ].map((item) => (
          <div
            key={item.title}
            className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
              <item.icon className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {item.desc}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 flex items-center justify-center gap-2 text-xs font-medium text-slate-400">
        <FileText className="h-3.5 w-3.5" />
        <span>Gear95 Mobile Edition • Powered by pdfjs-dist &amp; pdf-lib</span>
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
      </div>
    </main>
  );
};
