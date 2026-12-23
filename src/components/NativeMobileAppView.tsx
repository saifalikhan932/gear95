import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Crown,
  FileEdit,
  FileText,
  FileUp,
  FolderOpen,
  Gift,
  Globe,
  Info,
  LogOut,
  Mail,
  MessageSquareHeart,
  Moon,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  UserCircle2,
  Wand2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ADMIN_OWNER_EMAIL } from '../lib/firebase';
import { hapticTap } from '../utils/haptics';
import { formatFileSize } from '../utils/pdfWorker';
import {
  deleteRecentFile,
  emptyTrashedRecentFiles,
  formatDateTime,
  getRecentFiles,
  moveRecentFileToTrash,
  readRecentFileBytes,
  renameRecentFile,
  restoreRecentFileFromTrash,
  shareRecentFile,
  subscribeRecentFiles,
  toggleFavoriteRecentFile,
  type RecentFileEntry,
} from '../utils/recentFiles';
import { Gear95Mark } from './BrandLogo';
import { MobileAboutView } from './MobileAboutView';
import type { MobileTab } from './MobileBottomNav';

interface NativeMobileAppViewProps {
  activeTab: MobileTab;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenPdfFile: (file: File) => void;
  onOpenPdfBytesInEditor: (bytes: Uint8Array, fileName: string) => void;
  onTrySamplePdf: () => void;
  onReplayOnboarding: () => void;
  onOpenAdmin?: () => void;
}

const LANGUAGE_KEY = 'gear95-language-pref';

export const NativeMobileAppView: React.FC<NativeMobileAppViewProps> = ({
  activeTab,
  darkMode,
  onToggleDarkMode,
  onOpenPdfFile,
  onOpenPdfBytesInEditor,
  onTrySamplePdf,
  onReplayOnboarding,
  onOpenAdmin,
}) => {
  const {
    user,
    isProActive,
    openAuthModal,
    setShowUpgradeModal,
    setShowReferralModal,
    requestSignOut,
    requireAuthForAction,
  } = useAuth();

  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const [allFiles, setAllFiles] = useState<RecentFileEntry[]>(() => getRecentFiles());
  const [fileSearch, setFileSearch] = useState('');
  const [showTrashView, setShowTrashView] = useState(false);
  const [recentsSubTab, setRecentsSubTab] = useState<'recents' | 'favorites'>('recents');
  const [activeActionEntry, setActiveActionEntry] = useState<RecentFileEntry | null>(null);
  const [renamingEntry, setRenamingEntry] = useState<RecentFileEntry | null>(null);
  const [renameText, setRenameText] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);

  const [language, setLanguage] = useState<string>(() => {
    try {
      return localStorage.getItem(LANGUAGE_KEY) || 'English';
    } catch {
      return 'English';
    }
  });
  const [showLangModal, setShowLangModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [showAboutSubView, setShowAboutSubView] = useState(false);
  const [versionTaps, setVersionTaps] = useState(0);

  useEffect(() => {
    setAllFiles(getRecentFiles());
    return subscribeRecentFiles((items) => setAllFiles(items));
  }, []);

  useEffect(() => {
    if (activeTab !== 'settings' && showAboutSubView) {
      setShowAboutSubView(false);
    }
  }, [activeTab, showAboutSubView]);

  useEffect(() => {
    if (versionTaps === 0) return;
    const timer = window.setTimeout(() => setVersionTaps(0), 1800);
    return () => window.clearTimeout(timer);
  }, [versionTaps]);

  const pdfFiles = useMemo(
    () => allFiles.filter((f) => !f.isTrashed && f.fileName.toLowerCase().endsWith('.pdf')),
    [allFiles]
  );
  const trashedFiles = useMemo(() => allFiles.filter((f) => f.isTrashed), [allFiles]);
  const favoriteFiles = useMemo(() => pdfFiles.filter((f) => f.isFavorite), [pdfFiles]);

  const filteredSavedFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return pdfFiles;
    return pdfFiles.filter((f) => f.fileName.toLowerCase().includes(q));
  }, [pdfFiles, fileSearch]);

  const recentsList = useMemo(
    () => (recentsSubTab === 'favorites' ? favoriteFiles : pdfFiles),
    [recentsSubTab, favoriteFiles, pdfFiles]
  );

  const handleOpenEntry = async (entry: RecentFileEntry) => {
    hapticTap('medium');
    setFileError(null);
    setActiveActionEntry(null);
    if (!requireAuthForAction()) return;
    try {
      const bytes = await readRecentFileBytes(entry);
      onOpenPdfBytesInEditor(bytes, entry.fileName);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to open PDF from storage.');
    }
  };

  const handleShareEntry = async (entry: RecentFileEntry) => {
    hapticTap('light');
    setActiveActionEntry(null);
    try {
      await shareRecentFile(entry);
    } catch {
      setFileError('Could not open Share sheet for this file.');
    }
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingEntry || !renameText.trim()) return;
    await renameRecentFile(renamingEntry, renameText);
    setRenamingEntry(null);
  };

  const handleVersionTap = () => {
    if (!onOpenAdmin) return;
    const next = versionTaps + 1;
    if (next >= 5) {
      setVersionTaps(0);
      onOpenAdmin();
    } else {
      setVersionTaps(next);
    }
  };

  const tabTitle =
    activeTab === 'files'
      ? showTrashView
        ? 'Trash'
        : 'Gear95 PDF Editor'
      : activeTab === 'recents'
        ? 'Recent PDFs'
        : showAboutSubView
          ? 'About Gear95'
          : 'Settings';

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 dark:bg-[#0F172A] dark:text-slate-100">
      <input
        ref={filePickerRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onOpenPdfFile(f);
          e.target.value = '';
        }}
      />

      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white px-4 dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            {showTrashView || (activeTab === 'settings' && showAboutSubView) ? (
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  if (showTrashView) setShowTrashView(false);
                  if (showAboutSubView) setShowAboutSubView(false);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : (
              <Gear95Mark className="h-7 w-7 shrink-0 rounded-lg" />
            )}
            <h1 className="truncate font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              {tabTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setShowUpgradeModal(true);
                }}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                  isProActive
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                <Crown className="h-3 w-3 text-amber-500" />
                <span>{isProActive ? 'Pro' : `${user.freeUsesRemaining} Free`}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  openAuthModal(false);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#2563EB] px-3 py-1 text-[11px] font-bold text-white"
              >
                <UserCircle2 className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* TAB 1: EDIT PDF / FILES */}
      {activeTab === 'files' && (
        <main className="mx-auto max-w-2xl px-4 pb-28 pt-3.5">
          {!showTrashView && (
            <div className="mb-4 rounded-3xl border border-blue-200/80 bg-white p-5 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2563EB] to-indigo-600 text-white shadow-md shadow-blue-600/20">
                <FileUp className="h-7 w-7" />
              </div>
              <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Open &amp; Edit Any PDF Offline
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Edit text inline with seamless background matching, add signatures &amp; unlock password PDFs.
              </p>

              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('medium');
                    if (!requireAuthForAction()) return;
                    filePickerRef.current?.click();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3 text-sm font-extrabold text-white shadow-sm active:scale-[0.99]"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>Select PDF File to Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    onTrySamplePdf();
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>Try Sample PDF</span>
                </button>
              </div>
            </div>
          )}

          {!showTrashView && (
            <div className="mb-3 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  placeholder="Search saved PDFs..."
                  className="w-full rounded-xl border border-slate-200/90 bg-white py-2 pl-9 pr-3 text-xs font-medium text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setShowTrashView(true);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                <span>Trash ({trashedFiles.length})</span>
              </button>
            </div>
          )}

          {fileError && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
              {fileError}
            </div>
          )}

          {showTrashView ? (
            <div>
              {trashedFiles.length > 0 && (
                <div className="mb-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap('medium');
                      emptyTrashedRecentFiles();
                    }}
                    className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600"
                  >
                    Empty Trash
                  </button>
                </div>
              )}

              {trashedFiles.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <Trash2 className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-300">
                    Trash is empty
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {trashedFiles.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {item.fileName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatFileSize(item.sizeBytes)} • {formatDateTime(item.updatedAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => restoreRecentFileFromTrash(item.id)}
                          className="rounded-lg bg-blue-50 p-2 text-[#2563EB]"
                          title="Restore"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteRecentFile(item)}
                          className="rounded-lg bg-rose-50 p-2 text-rose-600"
                          title="Delete permanently"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Saved PDFs ({filteredSavedFiles.length})
                </h2>
              </div>

              {filteredSavedFiles.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-7 text-center dark:border-slate-800 dark:bg-slate-900">
                  <FileText className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-200">
                    No saved PDFs yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Tap Select PDF File above to edit text, add signatures, or export at 300 DPI.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {filteredSavedFiles.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenEntry(item)}
                        className="flex items-start gap-2.5 text-left"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-500 dark:bg-rose-950/60 dark:text-rose-400">
                          <FileText className="h-4.5 w-4.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 dark:text-white">
                            {item.fileName}
                          </p>
                        </div>
                      </button>

                      <div className="mt-2.5 flex items-center justify-between gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
                        <span className="truncate text-[10px] font-medium text-slate-500">
                          {formatDateTime(item.updatedAt)}
                        </span>
                        <button
                          type="button"
                          aria-label="More options"
                          onClick={() => {
                            hapticTap('light');
                            setActiveActionEntry(item);
                          }}
                          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      )}

      {/* TAB 2: RECENTS */}
      {activeTab === 'recents' && (
        <main className="mx-auto max-w-2xl px-4 pb-28 pt-3.5">
          <div className="mb-4 flex rounded-xl bg-slate-200/75 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setRecentsSubTab('recents');
              }}
              className={`flex-1 rounded-lg py-2 text-xs font-extrabold ${
                recentsSubTab === 'recents'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Recents ({pdfFiles.length})
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setRecentsSubTab('favorites');
              }}
              className={`flex-1 rounded-lg py-2 text-xs font-extrabold ${
                recentsSubTab === 'favorites'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Favorites ({favoriteFiles.length})
            </button>
          </div>

          {fileError && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
              {fileError}
            </div>
          )}

          {recentsList.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <Clock className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
              <p className="mt-2.5 text-sm font-bold text-slate-800 dark:text-slate-200">
                {recentsSubTab === 'favorites' ? 'No favorite PDFs yet' : 'No recent PDFs yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {recentsSubTab === 'favorites'
                  ? 'Tap "..." on any recent PDF and choose Favorite to pin it here.'
                  : 'PDFs you open or export will appear here for quick editing.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {recentsList.map((item) => (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => void handleOpenEntry(item)}
                    className="relative flex h-28 w-full items-center justify-center border-b border-slate-100 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950"
                  >
                    {item.thumbnailDataUrl ? (
                      <img
                        src={item.thumbnailDataUrl}
                        alt={item.fileName}
                        className="h-full w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-20 w-16 flex-col justify-between rounded-lg border border-slate-200 bg-white p-2 shadow-2xs dark:border-slate-700 dark:bg-slate-800">
                        <span className="inline-block w-fit rounded bg-rose-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                          PDF
                        </span>
                        <div className="space-y-1">
                          <div className="h-1 w-full rounded bg-slate-200 dark:bg-slate-700" />
                          <div className="h-1 w-4/5 rounded bg-slate-200 dark:bg-slate-700" />
                        </div>
                      </div>
                    )}
                    {item.isFavorite && (
                      <Star className="absolute right-2 top-2 h-4 w-4 fill-amber-400 text-amber-400" />
                    )}
                  </button>

                  <div className="p-2.5">
                    <button
                      type="button"
                      onClick={() => void handleOpenEntry(item)}
                      className="block w-full truncate text-left text-xs font-bold text-slate-900 dark:text-white"
                    >
                      {item.fileName}
                    </button>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] text-slate-500">
                        {formatDateTime(item.updatedAt)}
                      </span>
                      <button
                        type="button"
                        aria-label="More options"
                        onClick={() => {
                          hapticTap('light');
                          setActiveActionEntry(item);
                        }}
                        className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      )}

      {/* TAB 3: SETTINGS */}
      {activeTab === 'settings' && (
        showAboutSubView ? (
          <MobileAboutView
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode}
            onReplayOnboarding={onReplayOnboarding}
            onOpenAdmin={onOpenAdmin}
          />
        ) : (
          <main className="mx-auto max-w-2xl px-4 pb-28 pt-4">
            {user?.email?.toLowerCase() === ADMIN_OWNER_EMAIL && onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  hapticTap('medium');
                  onOpenAdmin();
                }}
                className="mb-3.5 flex w-full items-center justify-between rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-3.5 text-left text-white shadow-md shadow-indigo-600/20 active:scale-[0.99]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <ShieldCheck className="h-5 w-5 text-white" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold">Owner Admin Console</div>
                    <div className="truncate text-xs text-blue-100">
                      Manage users, Pro plans, alerts &amp; site banners
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4.5 w-4.5 shrink-0 text-white/90" />
              </button>
            )}

            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  if (!user) {
                    openAuthModal(false);
                  } else {
                    setShowUpgradeModal(true);
                  }
                }}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                    <Crown className="h-4.5 w-4.5 text-amber-500" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Account &amp; Pro Plan (₹19/mo &amp; ₹149/yr)
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {user
                        ? isProActive
                          ? `${user.email} • Pro Active`
                          : `${user.email} • ${user.freeUsesRemaining} Free Trials Left`
                        : 'Sign In for 2 Free Trials or Upgrade Pro'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  if (!user) {
                    openAuthModal(false);
                    return;
                  }
                  setShowReferralModal(true);
                }}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                    <Gift className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Refer &amp; Earn Free Pro
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {user
                        ? `${user.referralCount || 0}/3 Friends Joined • +30 Days Free`
                        : 'Invite 3 friends & get 1 Month Pro free'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setShowLangModal(true);
                }}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
                    <Globe className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Language
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {language}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              <div className="flex items-center justify-between px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                    {darkMode ? <Moon className="h-4.5 w-4.5" /> : <Sun className="h-4.5 w-4.5" />}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Theme (Light / Dark)
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {darkMode ? 'Dark Mode Active' : 'Crisp Light Mode'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={darkMode}
                  aria-label="Toggle Light or Dark Theme"
                  onClick={() => {
                    hapticTap('light');
                    onToggleDarkMode();
                  }}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                    darkMode ? 'bg-[#2563EB]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      darkMode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setFeedbackSent(false);
                  setShowFeedbackModal(true);
                }}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                    <MessageSquareHeart className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Feedback
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Share suggestions or report an issue
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setShowAboutSubView(true);
                }}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <Info className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      About
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Biometric Lock, Privacy Policy &amp; Terms
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    requestSignOut();
                  }}
                  className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-rose-50/60"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                      <LogOut className="h-4.5 w-4.5" />
                    </span>
                    <span className="text-sm font-bold text-rose-600 dark:text-rose-400">
                      Sign Out
                    </span>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-rose-400" />
                </button>
              )}
            </div>

            <div className="mt-8 flex flex-col items-center justify-center text-center">
              <Gear95Mark className="h-14 w-14 rounded-2xl shadow-xs" />
              <div className="mt-2 font-display text-sm font-extrabold text-slate-900 dark:text-white">
                Gear95
              </div>
              <button
                type="button"
                onClick={handleVersionTap}
                className="mt-0.5 text-xs font-semibold text-slate-400"
              >
                Version 1.0.0
              </button>
            </div>
          </main>
        )
      )}

      {/* Action Menu Bottom Sheet */}
      {activeActionEntry && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-3"
          onClick={() => setActiveActionEntry(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="min-w-0 pr-3">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {activeActionEntry.fileName}
                </p>
                <p className="text-[11px] text-slate-500">
                  {formatDateTime(activeActionEntry.updatedAt)} •{' '}
                  {formatFileSize(activeActionEntry.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveActionEntry(null)}
                className="rounded-lg p-1.5 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <button
                type="button"
                onClick={() => void handleOpenEntry(activeActionEntry)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileEdit className="h-4 w-4 text-[#2563EB]" />
                <span>Open in PDF Editor</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShareEntry(activeActionEntry)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Share2 className="h-4 w-4 text-emerald-600" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  toggleFavoriteRecentFile(activeActionEntry.id);
                  setActiveActionEntry(null);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Star
                  className={`h-4 w-4 ${
                    activeActionEntry.isFavorite
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-amber-500'
                  }`}
                />
                <span>{activeActionEntry.isFavorite ? 'Remove Favorite' : 'Favorite'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setRenamingEntry(activeActionEntry);
                  setRenameText(activeActionEntry.fileName.replace(/(\.[a-z0-9]+)$/i, ''));
                  setActiveActionEntry(null);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Pencil className="h-4 w-4 text-slate-600" />
                <span>Rename</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticTap('medium');
                  moveRecentFileToTrash(activeActionEntry.id);
                  setActiveActionEntry(null);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-4 w-4" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename File Modal */}
      {renamingEntry && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setRenamingEntry(null)}
        >
          <form
            onSubmit={handleConfirmRename}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              Rename File
            </h3>
            <input
              type="text"
              autoFocus
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingEntry(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white"
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Language Picker Modal */}
      {showLangModal && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setShowLangModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              App Language
            </h3>
            <div className="mt-3 space-y-1.5">
              {['English', 'हिन्दी (Hindi)', 'English + Hindi'].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => {
                    setLanguage(lang);
                    try {
                      localStorage.setItem(LANGUAGE_KEY, lang);
                    } catch {
                      // ignore
                    }
                    setShowLangModal(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                    language === lang
                      ? 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{lang}</span>
                  {language === lang && <Check className="h-4 w-4" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Feedback Modal */}
      {showFeedbackModal && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setShowFeedbackModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Send Feedback
              </h3>
              <button
                type="button"
                onClick={() => setShowFeedbackModal(false)}
                className="rounded-lg p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Reach Gear95 support directly at{' '}
              <span className="font-semibold text-[#2563EB]">computersaif932@gmail.com</span>
            </p>
            <textarea
              rows={4}
              value={feedbackMsg}
              onChange={(e) => setFeedbackMsg(e.target.value)}
              placeholder="Write your suggestion or issue details..."
              className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {feedbackSent && (
              <p className="mt-2 text-xs font-bold text-emerald-600">
                Feedback ready — thank you for helping improve Gear95!
              </p>
            )}
            <div className="mt-3 flex justify-end gap-2">
              <a
                href={`mailto:computersaif932@gmail.com?subject=${encodeURIComponent(
                  'Gear95 PDF Editor App Feedback'
                )}&body=${encodeURIComponent(feedbackMsg)}`}
                onClick={() => setFeedbackSent(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Send Email</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
