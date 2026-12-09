import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, FolderCheck, Share2, X } from 'lucide-react';
import { openOrShareNativeFile, type NativeSavedFileInfo } from '../utils/nativeFile';

interface NativeSaveModalProps {
  fileInfo: NativeSavedFileInfo;
  onClose: () => void;
}

export const NativeSaveModal: React.FC<NativeSaveModalProps> = ({ fileInfo, onClose }) => {
  const [shareError, setShareError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const handleOpenShare = async () => {
    setShareError(null);
    setSharing(true);
    try {
      await openOrShareNativeFile(fileInfo);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && !/cancel/i.test(msg)) {
        setShareError('Could not launch system share sheet. File is safely saved on device.');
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
                Saved to Device Storage
              </h3>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Your file is ready on this device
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

        {shareError && (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            {shareError}
          </p>
        )}

        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            disabled={sharing}
            onClick={handleOpenShare}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-bold text-white shadow-md shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-60"
          >
            <Share2 className="h-4 w-4" />
            <span>Open / Share File</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-80" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
