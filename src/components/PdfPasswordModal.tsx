import React, { useState } from 'react';
import { Eye, EyeOff, Info, KeyRound, Loader2, Lock, X } from 'lucide-react';

interface PdfPasswordModalProps {
  fileName: string;
  incorrectPassword?: boolean;
  busy?: boolean;
  errorMessage?: string | null;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}

export const PdfPasswordModal: React.FC<PdfPasswordModalProps> = ({
  fileName,
  incorrectPassword = false,
  busy = false,
  errorMessage = null,
  onSubmit,
  onCancel,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || busy) return;
    onSubmit(password);
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/70 p-4 sm:items-center"
      onClick={onCancel}
    >
      <form
        onSubmit={handleFormSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <Lock className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                Enter PDF Password
              </h3>
              <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                {fileName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel password dialog"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {(incorrectPassword || errorMessage) && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            {errorMessage || 'Incorrect password. Please check carefully and try again.'}
          </div>
        )}

        <div className="mt-4">
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
            Document Password
          </label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type={showPassword ? 'text' : 'password'}
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter PDF password..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-11 text-sm font-bold text-slate-900 outline-none focus:border-[#2563EB] focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Helpful e-Aadhaar & Bank Statement Format Hint */}
        <div className="mt-4 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-3.5 text-xs text-slate-700 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-300">
          <div className="mb-1 flex items-center gap-1.5 font-extrabold text-[#2563EB] dark:text-blue-400">
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span>e-Aadhaar / Govt PDF Password Hint</span>
          </div>
          <p className="leading-relaxed">
            For <strong>e-Aadhaar</strong>, enter the{' '}
            <strong>first 4 letters of your Name in CAPITAL + Year of Birth (YYYY)</strong>.
            <br />
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Example: Name <strong>ANIS KHAN</strong>, Birth Year <strong>1989</strong> →{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-slate-900 dark:bg-slate-800 dark:text-white">
                ANIS1989
              </code>
            </span>
          </p>
        </div>

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!password.trim() || busy}
            className="inline-flex flex-[1.4] items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{busy ? 'Unlocking...' : 'Unlock & Open'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
