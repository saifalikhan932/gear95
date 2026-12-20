import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, FolderCheck, Loader2, Share2, X } from 'lucide-react';
import {
  openNativeFile,
  openOrShareNativeFile,
  type NativeSavedFileInfo,
} from '../utils/nativeFile';

interface NativeSaveModalProps {
  fileInfo: NativeSavedFileInfo;
  onClose: () => void;
}

export const NativeSaveModal: React.FC<NativeSaveModalProps> = ({ fileInfo, onClose }) => {
  const [actionError, setActionError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [sharing, setSharing] = useState(false);

  const handleOpen = async () => {
    setActionError(null);
    setOpening(true);
    try {
      await openNativeFile(fileInfo);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/no application|activity not found|no apps|cannot be opened|open_failed/i.test(msg)) {
        setActionError('No PDF/document viewer app was found on this device. Use Share to send or open in another app.');
      } else if (msg) {
        setActionError(`Could not open directly (${msg}). File is saved in ${fileInfo.locationLabel}.`);
      } else {
        setActionError(`Could not open directly. File is safely saved in ${fileInfo.locationLabel}.`);
      }
    } finally {
      setOpening(false);
    }
  };

  const handleShare = async () => {
    setActionError(null);
    setSharing(true);
    try {
      await openOrShareNativeFile(fileInfo);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && !/cancel/i.test(msg)) {
        setActionError(`Could not launch share sheet. File is saved in ${fileInfo.locationLabel}.`);
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/65 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <div>
              <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                Saved to Downloads
              </h3>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Your file is ready in your phone Downloads folder
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
            <FolderCheck className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-blue-400" />
            <span className="truncate">{fileInfo.fileName}</span>
          </div>
          <p className="mt-1 break-all text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Location: {fileInfo.locationLabel}
          </p>
        </div>

        {actionError && (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            {actionError}
          </p>
        )}

        <div className="mt-5 grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={opening || sharing}
            onClick={handleOpen}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-3 text-sm font-extrabold text-white shadow-md shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-60"
          >
            {opening ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ExternalLink className="h-4 w-4" />
            )}
            <span>Open</span>
          </button>

          <button
            type="button"
            disabled={opening || sharing}
            onClick={handleShare}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-3 text-sm font-bold text-[#2563EB] transition-all hover:bg-blue-100 active:scale-[0.98] disabled:opacity-60 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
          >
            {sharing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Share2 className="h-4 w-4" />
            )}
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-3 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
