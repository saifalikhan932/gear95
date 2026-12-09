import React, { useState } from 'react';
import { FileEdit, FolderDown, X } from 'lucide-react';
import { hapticTap } from '../utils/haptics';

interface SaveAsModalProps {
  suggestedName: string;
  onConfirm: (finalFileName: string) => void;
  onCancel: () => void;
}

export const SaveAsModal: React.FC<SaveAsModalProps> = ({
  suggestedName,
  onConfirm,
  onCancel,
}) => {
  const extMatch = suggestedName.match(/(\.[a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1] : '.pdf';
  const baseDefault = extMatch ? suggestedName.slice(0, -ext.length) : suggestedName;

  const [baseName, setBaseName] = useState(baseDefault);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    hapticTap('medium');
    const clean = baseName.trim() || baseDefault;
    const finalName = /\.[a-z0-9]+$/i.test(clean) ? clean : `${clean}${ext}`;
    onConfirm(finalName);
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/65 p-4 backdrop-blur-sm sm:items-center"
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
              <FileEdit className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                Save As
              </h3>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Save to Documents/Gear95/
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel save"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5">
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
            File Name
          </label>
          <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-slate-50 focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950">
            <input
              type="text"
              autoFocus
              value={baseName}
              onChange={(e) => setBaseName(e.target.value)}
              placeholder="Enter file name..."
              className="w-full bg-transparent px-3.5 py-3 text-sm font-semibold text-slate-900 outline-none dark:text-white"
            />
            <span className="border-l border-slate-200 bg-slate-100 px-3 py-3 text-xs font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              {ext}
            </span>
          </div>
        </div>

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-slate-200 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-bold text-white shadow-md shadow-blue-600/25 hover:bg-[#1D4ED8] active:scale-[0.98]"
          >
            <FolderDown className="h-4 w-4" />
            <span>Save File</span>
          </button>
        </div>
      </form>
    </div>
  );
};
