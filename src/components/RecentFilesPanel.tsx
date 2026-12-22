import React, { useEffect, useState } from 'react';
import {
  FileEdit,
  FileText,
  MoreVertical,
  Pencil,
  Share2,
  Trash2,
  X,
  FolderOpen,
} from 'lucide-react';
import {
  deleteRecentFile,
  formatRelativeDate,
  getRecentFiles,
  readRecentFileBytes,
  renameRecentFile,
  shareRecentFile,
  subscribeRecentFiles,
  type RecentFileEntry,
} from '../utils/recentFiles';
import { formatFileSize } from '../utils/pdfWorker';
import { hapticTap } from '../utils/haptics';

interface RecentFilesPanelProps {
  onOpenPdfBytes: (bytes: Uint8Array, fileName: string) => void;
}

export const RecentFilesPanel: React.FC<RecentFilesPanelProps> = ({ onOpenPdfBytes }) => {
  const [files, setFiles] = useState<RecentFileEntry[]>(() =>
    getRecentFiles().filter((f) => !f.isTrashed)
  );
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingItem, setRenamingItem] = useState<RecentFileEntry | null>(null);
  const [renameText, setRenameText] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setFiles(getRecentFiles().filter((f) => !f.isTrashed));
    return subscribeRecentFiles((items) => setFiles(items.filter((f) => !f.isTrashed)));
  }, []);

  const handleOpenInEditor = async (item: RecentFileEntry) => {
    hapticTap('light');
    setOpenMenuId(null);
    setActionError(null);
    try {
      const bytes = await readRecentFileBytes(item);
      onOpenPdfBytes(bytes, item.fileName);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to open file from device storage.'
      );
    }
  };

  const handleShare = async (item: RecentFileEntry) => {
    hapticTap('light');
    setOpenMenuId(null);
    setActionError(null);
    try {
      await shareRecentFile(item);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && !/cancel/i.test(msg)) {
        setActionError('Unable to share this file.');
      }
    }
  };

  const handleStartRename = (item: RecentFileEntry) => {
    hapticTap('light');
    setOpenMenuId(null);
    setRenamingItem(item);
    setRenameText(item.fileName.replace(/(\.[a-z0-9]+)$/i, ''));
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingItem || !renameText.trim()) return;
    hapticTap('medium');
    await renameRecentFile(renamingItem, renameText.trim());
    setRenamingItem(null);
  };

  const handleDelete = async (item: RecentFileEntry) => {
    hapticTap('medium');
    setOpenMenuId(null);
    await deleteRecentFile(item);
  };

  return (
    <section className="mx-auto max-w-4xl px-4 pb-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
          Recent &amp; Saved Files
        </h2>
        {files.length > 0 && (
          <span className="text-xs font-semibold text-slate-400">
            {files.length} {files.length === 1 ? 'file' : 'files'}
          </span>
        )}
      </div>

      {actionError && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {actionError}
        </div>
      )}

      {files.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
            <FolderOpen className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              No saved files yet
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Edited, scanned, or converted PDFs saved to your device will appear here.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {files.map((item) => {
            const isPdf = item.fileName.toLowerCase().endsWith('.pdf');
            const menuOpen = openMenuId === item.id;
            return (
              <div
                key={item.id}
                className="relative flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() => (isPdf ? handleOpenInEditor(item) : handleShare(item))}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl text-[10px] font-extrabold uppercase ${
                      isPdf
                        ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                        : 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400'
                    }`}
                  >
                    <FileText className="h-4 w-4" />
                    <span>{isPdf ? 'PDF' : 'FILE'}</span>
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                      {item.fileName}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {formatFileSize(item.sizeBytes)} • {formatRelativeDate(item.updatedAt)}
                      {item.source ? ` • ${item.source}` : ''}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-label={`Actions for ${item.fileName}`}
                  onClick={() => {
                    hapticTap('light');
                    setOpenMenuId(menuOpen ? null : item.id);
                  }}
                  className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <MoreVertical className="h-4 w-4" />
                </button>

                {menuOpen && (
                  <div className="absolute right-3 top-14 z-30 w-48 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                    {isPdf && (
                      <button
                        type="button"
                        onClick={() => handleOpenInEditor(item)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <FileEdit className="h-3.5 w-3.5" />
                        <span>Open in Editor</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleShare(item)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Share</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartRename(item)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Rename Modal */}
      {renamingItem && (
        <div
          className="fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/65 p-4 sm:items-center"
          onClick={() => setRenamingItem(null)}
        >
          <form
            onSubmit={handleConfirmRename}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Rename File
              </h3>
              <button
                type="button"
                onClick={() => setRenamingItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              className="mt-4 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setRenamingItem(null)}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white"
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
