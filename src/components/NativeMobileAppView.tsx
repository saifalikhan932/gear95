import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Share } from '@capacitor/share';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Crown,
  FileEdit,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Gift,
  Globe,
  Image as ImageIcon,
  Info,
  LogOut,
  Mail,
  MessageSquareHeart,
  Moon,
  MoreHorizontal,
  Pencil,
  Plus,
  Presentation,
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
import { TOOLS } from '../data/tools';
import type { ToolDefinition, ToolId } from '../types/pdf';
import { hapticTap } from '../utils/haptics';
import { imagesToPdf } from '../utils/pdfTools';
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
import { ToolIcon } from './ToolIcon';

interface NativeMobileAppViewProps {
  activeTab: MobileTab;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenPdfFile: (file: File) => void;
  onOpenPdfBytesInEditor: (bytes: Uint8Array, fileName: string) => void;
  onTrySamplePdf: () => void;
  onSelectTool: (toolId: ToolId) => void;
  onReplayOnboarding: () => void;
  onOpenAdmin?: () => void;
}

const LANGUAGE_KEY = 'gear95-language-pref';

const CONVERT_FROM_PDF_IDS: ToolId[] = [
  'pdf-to-word',
  'pdf-to-jpg',
  'pdf-to-png',
  'pdf-to-excel',
  'pdf-to-text',
  'ocr-pdf',
];

const CONVERT_TO_PDF_IDS: ToolId[] = [
  'scan-pdf',
  'word-to-pdf',
  'jpg-to-pdf',
  'png-to-pdf',
  'html-to-pdf',
  'bulk-photo-grid-a4',
];

const STUDENT_EXAM_IDS: ToolId[] = [
  'attendance-predictor',
  'cgpa-timetable',
  'passport-photo-sheet',
  'exam-dop-photo',
  'exam-resizer',
  'pocket-cheat-practical',
  'question-paper-cert',
  'handwriting-to-text',
  'booklet-index-maker',
];

const DUKAAN_CSC_IDS: ToolId[] = [
  'profit-quotation',
  'excel-data-charts',
  'qr-barcode-studio',
  'shop-invoice-bill',
  'visiting-card-qr',
  'mpesb-vyapam-template',
  'edistrict-bundle-formatter',
  'samagra-ration-card',
  'masked-aadhaar-pan',
  'bank-kyc-dbt-form',
  'gov-card-a4-print',
  'emi-byaj-salary',
  'fee-receipt-student-id',
  'thermal-duplex-helper',
  'ecommerce-label-cropper',
  'cheque-dd-aligner',
];

const PHOTO_STUDIO_IDS: ToolId[] = [
  'photo-bg-remover',
  'privacy-blur-exif',
  'collage-invite-thumb',
  'clean-scan',
  'document-restorer',
  'text-diff-checker',
];

export const NativeMobileAppView: React.FC<NativeMobileAppViewProps> = ({
  activeTab,
  darkMode,
  onToggleDarkMode,
  onOpenPdfFile,
  onOpenPdfBytesInEditor,
  onTrySamplePdf,
  onSelectTool,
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
  const photoPickerRef = useRef<HTMLInputElement | null>(null);

  // Shared file list state synced from persistent device recents store
  const [allFiles, setAllFiles] = useState<RecentFileEntry[]>(() => getRecentFiles());
  const [fileSearch, setFileSearch] = useState('');
  const [showTrashView, setShowTrashView] = useState(false);
  const [recentsSubTab, setRecentsSubTab] = useState<'recents' | 'favorites'>('recents');
  const [activeActionEntry, setActiveActionEntry] = useState<RecentFileEntry | null>(null);
  const [renamingEntry, setRenamingEntry] = useState<RecentFileEntry | null>(null);
  const [renameText, setRenameText] = useState('');
  const [showPlusSheet, setShowPlusSheet] = useState(false);
  const [pickedPhotos, setPickedPhotos] = useState<File[] | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  // Tools filter state
  const [toolsSearch, setToolsSearch] = useState('');

  // Settings subviews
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

  const activeFiles = useMemo(() => allFiles.filter((f) => !f.isTrashed), [allFiles]);
  const trashedFiles = useMemo(() => allFiles.filter((f) => f.isTrashed), [allFiles]);
  const favoriteFiles = useMemo(
    () => activeFiles.filter((f) => f.isFavorite),
    [activeFiles]
  );

  const filteredSavedFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return activeFiles;
    return activeFiles.filter((f) => f.fileName.toLowerCase().includes(q));
  }, [activeFiles, fileSearch]);

  const recentsList = useMemo(
    () => (recentsSubTab === 'favorites' ? favoriteFiles : activeFiles),
    [activeFiles, favoriteFiles, recentsSubTab]
  );

  const toolSections = useMemo(() => {
    const q = toolsSearch.trim().toLowerCase();
    const assignedIds = new Set<ToolId>([
      ...CONVERT_FROM_PDF_IDS,
      ...CONVERT_TO_PDF_IDS,
      ...STUDENT_EXAM_IDS,
      ...DUKAAN_CSC_IDS,
      ...PHOTO_STUDIO_IDS,
    ]);
    const pickList = (ids: ToolId[]): ToolDefinition[] =>
      ids
        .map((id) => TOOLS.find((t) => t.id === id))
        .filter((t): t is ToolDefinition => Boolean(t));

    const otherTools = TOOLS.filter((t) => !assignedIds.has(t.id));

    const rawSections: Array<{ title: string; items: ToolDefinition[] }> = [
      { title: 'Convert from PDF', items: pickList(CONVERT_FROM_PDF_IDS) },
      { title: 'Convert to PDF', items: pickList(CONVERT_TO_PDF_IDS) },
      { title: 'Student & Exam', items: pickList(STUDENT_EXAM_IDS) },
      { title: 'Dukaan & CSC', items: pickList(DUKAAN_CSC_IDS) },
      { title: 'Photo Studio', items: pickList(PHOTO_STUDIO_IDS) },
      { title: 'Others', items: otherTools },
    ];

    if (!q) return rawSections;
    return rawSections
      .map((sec) => ({
        ...sec,
        items: sec.items.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            t.shortDesc.toLowerCase().includes(q)
        ),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [toolsSearch]);

  const handleFileInputPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.docx')) {
      onSelectTool('word-docx-editor');
      return;
    }
    if (lower.endsWith('.xlsx') || lower.endsWith('.csv')) {
      onSelectTool('excel-xlsx-editor');
      return;
    }
    if (lower.endsWith('.pptx')) {
      onSelectTool('pptx-slide-editor');
      return;
    }
    onOpenPdfFile(file);
  };

  const handlePhotoInputPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    const arr = list ? Array.from(list) : [];
    e.target.value = '';
    if (arr.length === 0) return;
    setPickedPhotos(arr);
  };

  const handleConvertPickedPhotosToPdf = async () => {
    if (!pickedPhotos || pickedPhotos.length === 0) return;
    if (!requireAuthForAction()) return;
    const files = pickedPhotos;
    setPickedPhotos(null);
    setFileError(null);
    try {
      const pdfBytes = await imagesToPdf(files, 'fit');
      const baseName = files[0].name.replace(/\.[^.]+$/, '') || 'Photos';
      onOpenPdfBytesInEditor(pdfBytes, `${baseName}.pdf`);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to convert selected photos to PDF.');
    }
  };

  const handleOpenEntry = async (entry: RecentFileEntry) => {
    hapticTap('light');
    setActiveActionEntry(null);
    setFileError(null);
    const isPdf = entry.fileName.toLowerCase().endsWith('.pdf');
    try {
      if (isPdf) {
        const bytes = await readRecentFileBytes(entry);
        onOpenPdfBytesInEditor(bytes, entry.fileName);
      } else {
        await shareRecentFile(entry);
      }
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : 'Unable to open file from device storage.'
      );
    }
  };

  const handleShareEntry = async (entry: RecentFileEntry) => {
    hapticTap('light');
    setActiveActionEntry(null);
    try {
      await shareRecentFile(entry);
    } catch {
      // ignore cancelled share sheet
    }
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingEntry || !renameText.trim()) return;
    hapticTap('medium');
    await renameRecentFile(renamingEntry, renameText.trim());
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

  const headerTitle =
    activeTab === 'files'
      ? showTrashView
        ? 'Trash'
        : 'Files'
      : activeTab === 'recents'
        ? 'Recents'
        : activeTab === 'tools'
          ? 'Tools'
          : showAboutSubView
            ? 'About'
            : 'Settings';

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Hidden native document / photo pickers */}
      <input
        ref={filePickerRef}
        type="file"
        accept=".pdf,application/pdf,.docx,.xlsx,.csv,.pptx"
        onChange={handleFileInputPicked}
        className="hidden"
      />
      <input
        ref={photoPickerRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handlePhotoInputPicked}
        className="hidden"
      />

      {/* Minimal, Lightweight Top App Bar (Zero Clutter) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/80 bg-white px-4 dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="flex items-center gap-2.5">
          {(showTrashView && activeTab === 'files') || (showAboutSubView && activeTab === 'settings') ? (
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setShowTrashView(false);
                setShowAboutSubView(false);
              }}
              aria-label="Back"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <Gear95Mark className="h-8 w-8 rounded-lg" />
          )}
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
            {headerTitle}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {user ? (
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                if (!isProActive) setShowUpgradeModal(true);
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
                isProActive
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300'
              }`}
            >
              <Crown className="h-3.5 w-3.5 text-amber-500" />
              <span>{isProActive ? 'Pro Active' : `Pro • ${user.freeUsesRemaining} Left`}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                openAuthModal(false);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300"
            >
              <UserCircle2 className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </header>

      {/* TAB 1: FILES TAB */}
      {activeTab === 'files' && (
        <main className="mx-auto max-w-2xl px-4 pb-24 pt-3.5">
          {showTrashView ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {trashedFiles.length} {trashedFiles.length === 1 ? 'item' : 'items'} in Trash
                </p>
                {trashedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap('medium');
                      void emptyTrashedRecentFiles();
                    }}
                    className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600 dark:bg-rose-950/60 dark:text-rose-400"
                  >
                    Empty Trash
                  </button>
                )}
              </div>

              {trashedFiles.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <Trash2 className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">
                    Trash is empty
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {trashedFiles.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800">
                          <FileText className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {item.fileName}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {formatDateTime(item.trashedAt || item.updatedAt)}
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            hapticTap('light');
                            restoreRecentFileFromTrash(item.id);
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-blue-50 py-1.5 text-[11px] font-bold text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            hapticTap('medium');
                            void deleteRecentFile(item);
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-rose-50 py-1.5 text-[11px] font-bold text-rose-600 dark:bg-rose-950/60 dark:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top Search Bar */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  placeholder="Search files & folders..."
                  className="w-full rounded-2xl border border-slate-200/80 bg-white py-2.5 pl-10 pr-9 text-xs font-semibold text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                />
                {fileSearch && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setFileSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {fileError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                  {fileError}
                </div>
              )}

              {/* 2-Column Storage Grid Cards: Files | Photos | Trash + Saved Local Files */}
              <div className="grid grid-cols-2 gap-3">
                {/* Files Picker Card */}
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    filePickerRef.current?.click();
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left active:bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                    <FolderOpen className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">Files</div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Open PDF / Docs
                    </div>
                  </div>
                </button>

                {/* Photos Gallery Picker Card */}
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    photoPickerRef.current?.click();
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left active:bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
                    <ImageIcon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">Photos</div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Gallery &amp; Images
                    </div>
                  </div>
                </button>

                {/* Trash Folder Card */}
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setShowTrashView(true);
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left active:bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                    <Trash2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">Trash</div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {trashedFiles.length} {trashedFiles.length === 1 ? 'item' : 'items'}
                    </div>
                  </div>
                </button>

                {/* Quick Scan Shortcut Card inside grid so 2-col row balances cleanly */}
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    onSelectTool('scan-pdf');
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left active:bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                    <Camera className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">Scanner</div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Camera to PDF
                    </div>
                  </div>
                </button>

                {/* Saved Local Files in 2-Column Grid */}
                {filteredSavedFiles.map((item) => {
                  const isPdf = item.fileName.toLowerCase().endsWith('.pdf');
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenEntry(item)}
                        className="text-left"
                      >
                        <div className="mb-2.5 flex items-center justify-between">
                          {item.thumbnailDataUrl ? (
                            <img
                              src={item.thumbnailDataUrl}
                              alt=""
                              className="h-10 w-10 rounded-lg border border-slate-100 object-cover"
                            />
                          ) : (
                            <span
                              className={`flex h-10 w-10 items-center justify-center rounded-xl text-[10px] font-extrabold ${
                                isPdf
                                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                                  : 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400'
                              }`}
                            >
                              {isPdf ? 'PDF' : 'FILE'}
                            </span>
                          )}
                          {item.isFavorite && (
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          )}
                        </div>
                        <p className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 dark:text-white">
                          {item.fileName}
                        </p>
                      </button>

                      <div className="mt-2 flex items-center justify-between gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
                        <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {formatDateTime(item.updatedAt)}
                        </span>
                        <button
                          type="button"
                          aria-label={`More actions for ${item.fileName}`}
                          onClick={() => {
                            hapticTap('light');
                            setActiveActionEntry(item);
                          }}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredSavedFiles.length === 0 && (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {fileSearch ? 'No matching files found' : 'No saved local files yet'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Tap the blue &ldquo;+&rdquo; button or open a PDF to begin editing cleanly.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Floating Blue "+" Button */}
          {!showTrashView && (
            <button
              type="button"
              aria-label="Open or Create File"
              onClick={() => {
                hapticTap('medium');
                setShowPlusSheet(true);
              }}
              className="fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-lg shadow-blue-600/30 active:scale-95"
            >
              <Plus className="h-7 w-7" />
            </button>
          )}
        </main>
      )}

      {/* TAB 2: RECENTS TAB */}
      {activeTab === 'recents' && (
        <main className="mx-auto max-w-2xl px-4 pb-24 pt-3.5">
          {/* Top Toggle ("Recents" | "Favorites") */}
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
              Recents ({activeFiles.length})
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
                {recentsSubTab === 'favorites' ? 'No favorite files yet' : 'No recent files yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {recentsSubTab === 'favorites'
                  ? 'Tap "..." on any recent file and choose Favorite to pin it here.'
                  : 'Files you edit, scan, or convert will appear here with quick previews.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {recentsList.map((item) => {
                const isPdf = item.fileName.toLowerCase().endsWith('.pdf');
                return (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900"
                  >
                    {/* Thumbnail Preview Area */}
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
                          <span
                            className={`inline-block w-fit rounded px-1.5 py-0.5 text-[9px] font-extrabold text-white ${
                              isPdf ? 'bg-rose-500' : 'bg-[#2563EB]'
                            }`}
                          >
                            {isPdf ? 'PDF' : 'DOC'}
                          </span>
                          <div className="space-y-1">
                            <div className="h-1 w-full rounded bg-slate-200 dark:bg-slate-600" />
                            <div className="h-1 w-4/5 rounded bg-slate-200 dark:bg-slate-600" />
                            <div className="h-1 w-3/5 rounded bg-slate-100 dark:bg-slate-700" />
                          </div>
                        </div>
                      )}
                      {item.isFavorite && (
                        <span className="absolute right-2 top-2 rounded-full bg-white/95 p-1 shadow-2xs dark:bg-slate-900">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        </span>
                      )}
                    </button>

                    {/* Footer Meta + "..." Menu Button */}
                    <div className="p-3">
                      <button
                        type="button"
                        onClick={() => void handleOpenEntry(item)}
                        className="w-full text-left"
                      >
                        <p className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 dark:text-white">
                          {item.fileName}
                        </p>
                      </button>
                      <div className="mt-2 flex items-center justify-between gap-1">
                        <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {formatDateTime(item.updatedAt)} • {formatFileSize(item.sizeBytes)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Actions for ${item.fileName}`}
                          onClick={() => {
                            hapticTap('light');
                            setActiveActionEntry(item);
                          }}
                          className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* TAB 3: TOOLS TAB (Clean, Fast 4-Column Flat Icon Grid Grouped into 6 Sections) */}
      {activeTab === 'tools' && (
        <main className="mx-auto max-w-2xl px-4 pb-24 pt-3.5 space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={toolsSearch}
              onChange={(e) => setToolsSearch(e.target.value)}
              placeholder="Search tools (PDF to Word, BG Remover, DOP...)"
              className="w-full rounded-2xl border border-slate-200/80 bg-white py-2.5 pl-10 pr-9 text-xs font-semibold text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-800 dark:bg-slate-900 dark:text-white"
            />
            {toolsSearch && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setToolsSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {toolSections.map((section) => (
            <section
              key={section.title}
              className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="mb-3 px-0.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {section.title}
              </h2>
              <div className="grid grid-cols-4 gap-x-2 gap-y-4">
                {section.items.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      hapticTap('light');
                      onSelectTool(tool.id);
                    }}
                    className="flex flex-col items-center gap-1.5 text-center active:opacity-75"
                  >
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl ${tool.accentBg} ${tool.accentText}`}
                    >
                      <ToolIcon name={tool.iconName} className="h-5 w-5" />
                    </span>
                    <span className="line-clamp-2 text-[10.5px] font-semibold leading-tight text-slate-800 dark:text-slate-200">
                      {tool.name}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </main>
      )}

      {/* TAB 4: SETTINGS TAB */}
      {activeTab === 'settings' && (
        showAboutSubView ? (
          <MobileAboutView
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode}
            onReplayOnboarding={onReplayOnboarding}
            onOpenAdmin={onOpenAdmin}
          />
        ) : (
          <main className="mx-auto max-w-2xl px-4 pb-24 pt-4">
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

            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
              {/* Row 1: Account & Pro Plan (₹19/mo & ₹149/yr) */}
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
                <div className="flex items-center gap-3 min-w-0">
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

              {/* Row 2: Refer & Earn Free Pro */}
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

              {/* Row 3: Language */}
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

              {/* Row 4: Theme (Light / Dark) */}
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

              {/* Row 5: Feedback */}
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

              {/* Row 6: About */}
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

              {/* Sign Out Row (when logged in) */}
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

            {/* Centered Gear95 App Icon & Version Number Below */}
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

      {/* Action Menu Bottom Sheet ("..." on Files & Recents cards) */}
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
                  {formatDateTime(activeActionEntry.updatedAt)} • {formatFileSize(activeActionEntry.sizeBytes)}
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
                <span>Open</span>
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
              className="mt-3 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setRenamingEntry(null)}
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

      {/* Floating "+" Quick Open / Create Sheet */}
      {showPlusSheet && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-3"
          onClick={() => setShowPlusSheet(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <span className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                Open or Create Document
              </span>
              <button
                type="button"
                onClick={() => setShowPlusSheet(false)}
                className="rounded-lg p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowPlusSheet(false);
                  filePickerRef.current?.click();
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left dark:border-slate-800 dark:bg-slate-800/60"
              >
                <FolderOpen className="h-5 w-5 text-[#2563EB]" />
                <span className="text-xs font-bold text-slate-800 dark:text-white">Open PDF / Doc</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusSheet(false);
                  onSelectTool('scan-pdf');
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left dark:border-slate-800 dark:bg-slate-800/60"
              >
                <Camera className="h-5 w-5 text-emerald-600" />
                <span className="text-xs font-bold text-slate-800 dark:text-white">Scan Document</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusSheet(false);
                  photoPickerRef.current?.click();
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left dark:border-slate-800 dark:bg-slate-800/60"
              >
                <ImageIcon className="h-5 w-5 text-purple-600" />
                <span className="text-xs font-bold text-slate-800 dark:text-white">Photos to PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusSheet(false);
                  onTrySamplePdf();
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left dark:border-slate-800 dark:bg-slate-800/60"
              >
                <Wand2 className="h-5 w-5 text-amber-600" />
                <span className="text-xs font-bold text-slate-800 dark:text-white">Sample PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusSheet(false);
                  onSelectTool('word-docx-editor');
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left dark:border-slate-800 dark:bg-slate-800/60"
              >
                <FileText className="h-5 w-5 text-blue-600" />
                <span className="text-xs font-bold text-slate-800 dark:text-white">Word (.docx)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusSheet(false);
                  onSelectTool('excel-xlsx-editor');
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left dark:border-slate-800 dark:bg-slate-800/60"
              >
                <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                <span className="text-xs font-bold text-slate-800 dark:text-white">Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusSheet(false);
                  onSelectTool('pptx-slide-editor');
                }}
                className="col-span-2 flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left dark:border-slate-800 dark:bg-slate-800/60"
              >
                <Presentation className="h-5 w-5 text-orange-600" />
                <span className="text-xs font-bold text-slate-800 dark:text-white">New PowerPoint (.pptx) Presentation</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photos Picked Action Sheet */}
      {pickedPhotos && pickedPhotos.length > 0 && (
        <div
          className="fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/55 p-3"
          onClick={() => setPickedPhotos(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                {pickedPhotos.length} Photo(s) Selected
              </span>
              <button
                type="button"
                onClick={() => setPickedPhotos(null)}
                className="rounded-lg p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleConvertPickedPhotosToPdf()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] py-3 text-xs font-extrabold text-white"
              >
                <FileText className="h-4 w-4" />
                <span>Convert to PDF &amp; Open in Editor</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickedPhotos(null);
                  onSelectTool('photo-bg-remover');
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-3 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <Wand2 className="h-4 w-4 text-purple-600" />
                <span>Open AI Background Remover</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickedPhotos(null);
                  onSelectTool('gov-card-a4-print');
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-3 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <span>Open ID Card A4 Print Sheet</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Language Picker Modal */}
      {showLangModal && (
        <div
          className="fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/55 p-3"
          onClick={() => setShowLangModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="mb-3 text-sm font-extrabold text-slate-900 dark:text-white">
              Select Language
            </h3>
            <div className="space-y-1.5">
              {['English', 'हिन्दी (Hindi)', 'Hinglish'].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setLanguage(lang);
                    try {
                      localStorage.setItem(LANGUAGE_KEY, lang);
                    } catch {
                      // ignore
                    }
                    setShowLangModal(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span>{lang}</span>
                  {language === lang && <Check className="h-4 w-4 text-[#2563EB]" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Feedback Modal */}
      {showFeedbackModal && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setShowFeedbackModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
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

            {feedbackSent ? (
              <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-center text-xs font-bold text-emerald-700">
                Thank you! Your feedback helps make Gear95 even better.
              </div>
            ) : (
              <>
                <textarea
                  rows={4}
                  value={feedbackMsg}
                  onChange={(e) => setFeedbackMsg(e.target.value)}
                  placeholder="Tell us what tool or improvement you'd like next..."
                  className="mt-3 w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <div className="mt-3 flex gap-2">
                  <a
                    href={`mailto:computersaif932@gmail.com?subject=${encodeURIComponent(
                      'Gear95 App Feedback'
                    )}&body=${encodeURIComponent(feedbackMsg)}`}
                    onClick={() => setFeedbackSent(true)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>Email Support</span>
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await Share.share({
                          title: 'Gear95 Feedback',
                          text: feedbackMsg || 'Loving Gear95 offline PDF & utility tools!',
                        });
                      } catch {
                        // ignore
                      }
                      setFeedbackSent(true);
                    }}
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    Share
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
export default NativeMobileAppView;
