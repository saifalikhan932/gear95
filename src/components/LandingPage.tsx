import React, { useMemo, useRef, useState } from 'react';
import {
  FileUp,
  Search,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  Wand2,
  Download,
  Laptop,
  Monitor,
  Smartphone,
  TabletSmartphone,
  Clock,
  Star,
  Gift,
  Share2,
  FileText,
  FolderOpen,
} from 'lucide-react';
import {
  FEATURED_UTILITY_IDS,
  SUPER_APP_PILLARS,
  TOOL_CATEGORIES,
  TOOLS,
  getToolById,
  toolMatchesSuperPillar,
} from '../data/tools';
import type { SuperAppPillarId, ToolCategory, ToolDefinition, ToolId } from '../types/pdf';
import { ToolIcon } from './ToolIcon';
import { SeoSections } from './SeoSections';
import { APP_DOWNLOADS, getDownloadAnchorProps, type DownloadPlatformId } from '../config/downloads';
import { useAuth } from '../contexts/AuthContext';
import { getFavoriteToolIds, toggleFavoriteToolId } from '../utils/favorites';
import { hapticTap } from '../utils/haptics';
import { confirmLargeFileOnMobile } from '../utils/pdfCanvasCore';
import {
  formatRelativeDate,
  getRecentFiles,
  readRecentFileBytes,
} from '../utils/recentFiles';
import { formatFileSize } from '../utils/pdfWorker';

interface LandingPageProps {
  onOpenPdfInEditor: (file: File) => void;
  onOpenPdfBytesInEditor?: (bytes: Uint8Array, fileName: string) => void;
  onTrySamplePdf: () => void;
  onSelectTool: (toolId: ToolId) => void;
  onOpenDownloadModal: (focus?: DownloadPlatformId | null) => void;
  isNative?: boolean;
  isMobileBrowser?: boolean;
  mobileTab?: 'home' | 'tools';
  onGoToToolsTab?: () => void;
  onGoToFilesTab?: () => void;
}

interface PdfGearThemeStyle {
  iconBoxClass: string;
  pastelCardClass: string;
  badgeClass: string;
}

function getPdfGearTheme(tool: ToolDefinition): PdfGearThemeStyle {
  if (
    tool.id === 'photo-bg-remover' ||
    tool.id === 'privacy-blur-exif' ||
    tool.id === 'collage-invite-thumb' ||
    tool.id === 'jpg-to-pdf' ||
    tool.id === 'png-to-pdf' ||
    tool.id === 'pdf-to-jpg' ||
    tool.id === 'pdf-to-png' ||
    tool.id === 'clean-scan' ||
    tool.id === 'passport-photo-sheet' ||
    tool.id === 'exam-dop-photo' ||
    tool.id === 'exam-resizer' ||
    tool.id === 'bulk-photo-grid-a4'
  ) {
    return {
      iconBoxClass: 'bg-gradient-to-br from-purple-500 to-violet-600 text-white shadow-xs',
      pastelCardClass: 'border-purple-200/80 bg-gradient-to-br from-white to-purple-50/45',
      badgeClass: 'bg-purple-100/90 text-purple-700',
    };
  }

  if (
    tool.id === 'edit-pdf' ||
    tool.id === 'sign-pdf' ||
    tool.id === 'annotate-pdf' ||
    tool.id === 'watermark-pdf' ||
    tool.id === 'page-numbers' ||
    tool.id === 'crop-pdf' ||
    tool.id === 'delete-pages' ||
    tool.id === 'extract-pages' ||
    tool.id === 'redact-pdf' ||
    tool.id === 'scan-pdf'
  ) {
    return {
      iconBoxClass: 'bg-gradient-to-br from-rose-500 to-red-500 text-white shadow-xs',
      pastelCardClass: 'border-rose-200/80 bg-gradient-to-br from-white to-rose-50/45',
      badgeClass: 'bg-rose-100/90 text-rose-700',
    };
  }

  if (
    tool.id === 'excel-xlsx-editor' ||
    tool.id === 'pdf-to-excel' ||
    tool.category === 'shop-business'
  ) {
    return {
      iconBoxClass: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs',
      pastelCardClass: 'border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/45',
      badgeClass: 'bg-emerald-100/90 text-emerald-700',
    };
  }

  if (
    tool.id === 'compress-pdf' ||
    tool.id === 'merge-pdf' ||
    tool.id === 'split-pdf' ||
    tool.id === 'rotate-pdf' ||
    tool.id === 'rearrange-pages' ||
    tool.id === 'pptx-slide-editor' ||
    tool.id === 'html-to-pdf' ||
    tool.id === 'pdf-to-text' ||
    tool.id === 'ocr-pdf' ||
    tool.id === 'protect-pdf' ||
    tool.id === 'unlock-pdf'
  ) {
    return {
      iconBoxClass: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-xs',
      pastelCardClass: 'border-amber-200/80 bg-gradient-to-br from-white to-amber-50/45',
      badgeClass: 'bg-amber-100/90 text-amber-800',
    };
  }

  return {
    iconBoxClass: 'bg-gradient-to-br from-[#2563EB] to-indigo-600 text-white shadow-xs',
    pastelCardClass: 'border-blue-200/80 bg-gradient-to-br from-white to-blue-50/45',
    badgeClass: 'bg-blue-100/90 text-[#2563EB]',
  };
}

const CATEGORY_CHIP_COLORS: Record<ToolCategory, string> = {
  'student-exam': 'bg-purple-500',
  'mp-online-csc': 'bg-[#2563EB]',
  'shop-business': 'bg-emerald-500',
  'forms-legal': 'bg-amber-500',
  'office-pdf-core': 'bg-rose-500',
};

interface MobileToolCardProps {
  tool: ToolDefinition;
  onSelect: (id: ToolId) => void;
}

const MobileToolCard = React.memo<MobileToolCardProps>(({ tool, onSelect }) => {
  const theme = getPdfGearTheme(tool);
  return (
    <button
      type="button"
      onClick={() => {
        hapticTap('light');
        onSelect(tool.id);
      }}
      className={`gpu-card flex flex-col items-start rounded-2xl border p-3.5 text-left shadow-xs transition-transform active:scale-[0.97] dark:border-slate-800 dark:bg-slate-900 ${theme.pastelCardClass}`}
    >
      <div className="mb-2.5 flex w-full items-center justify-between gap-1">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${theme.iconBoxClass}`}>
          <ToolIcon name={tool.iconName} className="h-5 w-5" />
        </span>
        {tool.badge && (
          <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-extrabold ${theme.badgeClass}`}>
            {tool.badge}
          </span>
        )}
      </div>
      <div className="line-clamp-2 font-display text-xs font-extrabold leading-snug text-slate-900 dark:text-white">
        {tool.name}
      </div>
      <div className="mt-1 truncate text-[10.5px] font-semibold text-slate-500">
        {tool.categoryLabel}
      </div>
    </button>
  );
});
MobileToolCard.displayName = 'MobileToolCard';

interface ToolGridCardProps {
  tool: ToolDefinition;
  isFav: boolean;
  featured?: boolean;
  onSelect: (id: ToolId) => void;
  onToggleFavorite: (e: React.MouseEvent, id: ToolId) => void;
}

const ToolGridCard = React.memo<ToolGridCardProps>(({
  tool,
  isFav,
  featured = false,
  onSelect,
  onToggleFavorite,
}) => (
  <div
    role="button"
    tabIndex={0}
    onClick={() => {
      hapticTap('light');
      onSelect(tool.id);
    }}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(tool.id);
      }
    }}
    className={`gpu-card group relative flex cursor-pointer flex-col items-start rounded-2xl border text-left shadow-xs transition-transform hover:-translate-y-0.5 hover:border-blue-400 active:scale-[0.98] ${
      featured
        ? 'border-blue-200/90 bg-gradient-to-br from-white via-white to-blue-50/70 p-4 sm:p-6 dark:border-blue-900/70 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/30 dark:hover:border-blue-500'
        : 'border-slate-200/90 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-blue-500/70'
    }`}
  >
    <div className="mb-2.5 flex w-full items-start justify-between gap-1.5 sm:mb-3.5 sm:gap-2">
      <div
        className={`flex shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105 ${
          featured ? 'h-12 w-12 sm:h-14 sm:w-14 shadow-xs' : 'h-10 w-10 sm:h-12 sm:w-12'
        } ${tool.accentBg} ${tool.accentText}`}
      >
        <ToolIcon
          name={tool.iconName}
          className={featured ? 'h-6 w-6 sm:h-7 sm:w-7' : 'h-5 w-5 sm:h-6 sm:w-6'}
        />
      </div>

      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        {tool.badge && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-blue-600 sm:gap-1 sm:px-2.5 sm:text-[10px] dark:bg-blue-950 dark:text-blue-300">
            <Sparkles className="hidden h-2.5 w-2.5 sm:inline" />
            {tool.badge}
          </span>
        )}
        <button
          type="button"
          aria-label={isFav ? `Unpin ${tool.name}` : `Pin ${tool.name} to Home`}
          title={isFav ? 'Unpin from Home' : 'Pin to Home'}
          onClick={(e) => onToggleFavorite(e, tool.id)}
          className={`rounded-lg p-1 transition-colors sm:p-1.5 ${
            isFav
              ? 'bg-amber-50 text-amber-500 dark:bg-amber-950/50 dark:text-amber-400'
              : 'text-slate-300 hover:bg-slate-100 hover:text-amber-400 dark:text-slate-600 dark:hover:bg-slate-800'
          }`}
        >
          <Star className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
        </button>
      </div>
    </div>

    <h3
      className={`line-clamp-2 w-full font-display font-bold leading-snug text-slate-900 group-hover:text-[#2563EB] dark:text-white dark:group-hover:text-blue-400 ${
        featured ? 'text-sm font-extrabold sm:text-lg' : 'text-[13px] sm:text-base'
      }`}
    >
      {tool.name}
    </h3>
    <p className="mt-1 line-clamp-1 w-full text-[11px] text-slate-500 sm:mt-1.5 sm:text-xs dark:text-slate-400">
      {tool.shortDesc}
    </p>
    {featured && (
      <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] dark:text-blue-400">
        <span>Open Tool</span>
        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
      </span>
    )}
  </div>
));
ToolGridCard.displayName = 'ToolGridCard';

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenPdfInEditor,
  onOpenPdfBytesInEditor,
  onTrySamplePdf,
  onSelectTool,
  onOpenDownloadModal,
  isNative = false,
  isMobileBrowser = false,
  mobileTab = 'home',
  onGoToToolsTab,
  onGoToFilesTab,
}) => {
  const { user, requireAuthForAction, setShowReferralModal, openAuthModal } = useAuth();
  const [dragging, setDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activePillar, setActivePillar] = useState<SuperAppPillarId>('all');
  const [activeCategory, setActiveCategory] = useState<'all' | ToolCategory>('all');
  const [favoriteIds, setFavoriteIds] = useState<ToolId[]>(() => getFavoriteToolIds());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recentFiles = useMemo(() => (isNative ? getRecentFiles().slice(0, 6) : []), [isNative]);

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

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const showHero = !isNative || mobileTab === 'home';
  const showToolsGrid = !isNative || mobileTab === 'tools';
  const featuredTools = FEATURED_UTILITY_IDS.map((id) => getToolById(id));
  const quickMobileTools = TOOLS.filter((t) =>
    [
      'compress-pdf',
      'scan-pdf',
      'edit-pdf',
      'merge-pdf',
      'clean-scan',
      'pdf-to-excel',
    ].includes(t.id)
  );
  const favoriteTools = favoriteIds.map((id) => getToolById(id)).filter(Boolean);

  const handleToggleFavorite = (e: React.MouseEvent, toolId: ToolId) => {
    e.stopPropagation();
    hapticTap('light');
    setFavoriteIds(toggleFavoriteToolId(toolId));
  };

  const handleSelectPillar = (pillar: SuperAppPillarId) => {
    hapticTap('light');
    setActivePillar(pillar);
    setActiveCategory('all');
    if (!isNative && pillar !== 'all') {
      window.setTimeout(() => {
        document.getElementById('all-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    }
  };

  const renderSuperAppSwitcher = (compact = false) => (
    <div
      className={`rounded-2xl border border-slate-200/90 bg-slate-50/90 p-1.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/80 ${
        compact ? 'mb-3' : 'mx-auto mb-6 max-w-4xl'
      }`}
    >
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => handleSelectPillar('all')}
          className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-extrabold transition-all ${
            activePillar === 'all'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          All Tools ({TOOLS.length})
        </button>
        {SUPER_APP_PILLARS.map((p) => {
          const active = activePillar === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectPillar(p.id)}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                active
                  ? p.pillActiveClass
                  : 'bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {compact ? p.title : p.title}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <main className={isNative ? 'pb-24' : ''}>
      {/* Hero Section (Compact PDFgear-Style Multi-Color Studio on Mobile/Native, Full SaaS Hero on Desktop) */}
      {showHero && isNative && (
        <section className="mx-auto max-w-4xl px-4 pb-2 pt-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            {renderSuperAppSwitcher(true)}
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-rose-600">
                <Sparkles className="h-3 w-3" />
                <span>Offline PDF &amp; Photo Studio</span>
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                300 DPI Pro
              </span>
            </div>

            {/* 4 PDFgear-Style Multi-Color Quick Action Launchers */}
            <div className="mt-3.5 grid grid-cols-4 gap-2">
              {[
                {
                  id: 'edit-pdf' as ToolId,
                  label: 'Edit PDF',
                  icon: 'FileEdit',
                  bg: 'bg-gradient-to-br from-rose-500 to-red-500 text-white',
                  tile: 'bg-rose-50/70 border-rose-100',
                },
                {
                  id: 'photo-bg-remover' as ToolId,
                  label: 'BG Remover',
                  icon: 'Wand2',
                  bg: 'bg-gradient-to-br from-purple-500 to-violet-600 text-white',
                  tile: 'bg-purple-50/70 border-purple-100',
                },
                {
                  id: 'scan-pdf' as ToolId,
                  label: 'Scan PDF',
                  icon: 'ScanLine',
                  bg: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white',
                  tile: 'bg-amber-50/70 border-amber-100',
                },
                {
                  id: 'compress-pdf' as ToolId,
                  label: 'Compress',
                  icon: 'Minimize2',
                  bg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white',
                  tile: 'bg-emerald-50/70 border-emerald-100',
                },
              ].map((qa) => (
                <button
                  key={qa.id}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    onSelectTool(qa.id);
                  }}
                  className={`gpu-card flex flex-col items-center gap-1.5 rounded-2xl border px-1.5 py-2.5 text-center active:scale-95 ${qa.tile}`}
                >
                  <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${qa.bg}`}>
                    <ToolIcon name={qa.icon} className="h-5 w-5" />
                  </span>
                  <span className="line-clamp-1 text-[10.5px] font-extrabold text-slate-800">
                    {qa.label}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  hapticTap('medium');
                  if (!requireAuthForAction()) return;
                  fileInputRef.current?.click();
                }}
                className="gpu-card inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs active:scale-[0.98]"
              >
                <FileUp className="h-4 w-4" />
                <span>Open PDF from Device</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  if (!requireAuthForAction()) return;
                  onTrySamplePdf();
                }}
                className="gpu-card inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 active:scale-[0.98]"
              >
                <Wand2 className="h-3.5 w-3.5 text-purple-600" />
                <span>Sample</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {showHero && !isNative && (
      <section className="relative overflow-hidden bg-white pb-8 pt-10 transition-colors dark:bg-[#0F172A]">
        {/* Subtle Royal Blue radial accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 -z-0 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-gradient-to-b from-blue-100/70 via-blue-50/30 to-transparent blur-3xl dark:from-blue-900/25 dark:via-blue-950/10"
        />

        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          {renderSuperAppSwitcher(false)}
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/90 px-4 py-1.5 text-xs font-semibold text-blue-700 dark:border-blue-800/80 dark:bg-blue-950/70 dark:text-blue-300">
            <ShieldCheck className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
            <span>100% Browser-Based • Files Never Leave Your Device</span>
          </div>

          <h1 className="font-display text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-[54px] lg:leading-[1.12] dark:text-white">
            Free Online PDF Editor &amp;{' '}
            <span className="bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] bg-clip-text text-transparent dark:from-blue-400 dark:to-blue-500">
              All-in-One Tools
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-base text-slate-600 sm:text-lg dark:text-slate-300">
            Click existing PDF text to edit inline with automatic background color matching, sign documents, merge, split, compress, and convert—instantly and privately.
          </p>

          {/* Center Drag & Drop Upload Box */}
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
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                if (!requireAuthForAction()) return;
                fileInputRef.current?.click();
              }
            }}
            className={`group mx-auto mt-8 max-w-2xl cursor-pointer rounded-3xl border-2 border-dashed p-8 transition-all sm:p-10 ${
              dragging
                ? 'scale-[1.01] border-[#2563EB] bg-blue-50/90 shadow-xl shadow-blue-600/10 dark:border-blue-400 dark:bg-blue-950/40'
                : 'border-blue-300/90 bg-slate-50/70 shadow-lg shadow-slate-200/60 hover:border-[#2563EB] hover:bg-blue-50/40 dark:border-blue-800 dark:bg-slate-900/80 dark:shadow-none dark:hover:border-blue-500 dark:hover:bg-slate-900'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white shadow-lg shadow-blue-600/30 transition-transform group-hover:scale-105">
              <FileUp className="h-8 w-8" />
            </div>

            <div className="mt-5 flex flex-col items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-7 py-3.5 text-base font-bold text-white shadow-md shadow-blue-600/25 transition-colors group-hover:bg-[#1D4ED8]">
                <span>Select PDF File</span>
                <ArrowRight className="h-4 w-4" />
              </span>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                or drag and drop a PDF here to launch the interactive Gear95 Editor
              </p>
            </div>
          </div>

          {/* Mobile Web Browser Prominent APK Pill CTA Right Below Main Upload Button */}
          {!isNative && isMobileBrowser && (
            <div className="mt-4 flex justify-center">
              <a
                {...getDownloadAnchorProps(APP_DOWNLOADS.android)}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-md shadow-emerald-600/20 active:scale-95"
              >
                <Smartphone className="h-4 w-4" />
                <span>Get Android App (APK)</span>
                <Download className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => {
                if (!requireAuthForAction()) return;
                onTrySamplePdf();
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-1.5 font-semibold text-blue-600 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400 dark:hover:bg-slate-700"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>Try Sample PDF in Editor</span>
            </button>
            {!isNative && (
              <button
                type="button"
                onClick={() => onOpenDownloadModal(null)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-1.5 font-semibold text-slate-700 shadow-xs transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500"
              >
                <Download className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400" />
                <span>Get Desktop &amp; Mobile Apps</span>
              </button>
            )}
            <span className="hidden sm:inline">•</span>
            <span>Sign in for 2 free PDF trials</span>
            <span>•</span>
            <span>Zero file size limits</span>
          </div>
        </div>
      </section>
      )}

      {/* Dedicated PDFgear-Style Multi-Color Mobile App Home Layout */}
      {isNative && mobileTab === 'home' && (
        <>
          {/* Recent Files Quick Strip */}
          <section className="mx-auto max-w-4xl px-4 pb-2 pt-2">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-200">
                <Clock className="h-3.5 w-3.5 text-emerald-600" />
                <span>Recent Files</span>
              </span>
              {onGoToFilesTab && (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    onGoToFilesTab();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB]"
                >
                  <span>All Files</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>

            {recentFiles.length > 0 ? (
              <div className="no-scrollbar flex items-center gap-2.5 overflow-x-auto pb-1">
                {recentFiles.map((item) => {
                  const isPdf = item.fileName.toLowerCase().endsWith('.pdf');
                  return (
                    <button
                      key={`strip-${item.id}`}
                      type="button"
                      onClick={async () => {
                        hapticTap('light');
                        if (isPdf && onOpenPdfBytesInEditor) {
                          try {
                            const bytes = await readRecentFileBytes(item);
                            onOpenPdfBytesInEditor(bytes, item.fileName);
                            return;
                          } catch {
                            // fall through to Files tab
                          }
                        }
                        onGoToFilesTab?.();
                      }}
                      className="gpu-card flex w-44 shrink-0 items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 text-left shadow-xs active:scale-95"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[10px] font-extrabold text-white ${
                          isPdf ? 'bg-rose-500' : 'bg-purple-500'
                        }`}
                      >
                        <FileText className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-extrabold text-slate-900">
                          {item.fileName}
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {formatFileSize(item.sizeBytes)} • {formatRelativeDate(item.updatedAt)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onGoToFilesTab?.()}
                className="flex w-full items-center justify-between rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left"
              >
                <span className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-500">
                  <FolderOpen className="h-4 w-4 text-emerald-600" />
                  <span>Saved PDFs &amp; BG-removed photos appear here</span>
                </span>
                <span className="text-[11px] font-bold text-[#2563EB]">Files →</span>
              </button>
            )}
          </section>

          {/* Quick Search + Multi-Color Category Chips */}
          <section className="mx-auto max-w-4xl px-4 pb-4 pt-2">
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tools (BG Remover, Edit PDF, Invoice, DOP...)"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-xs font-semibold text-slate-900 outline-none focus:border-[#2563EB] focus:bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
                  activeCategory === 'all'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                All ({TOOLS.length})
              </button>
              {TOOL_CATEGORIES.map((cat) => (
                <button
                  key={`mobile-chip-${cat.id}`}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    activeCategory === cat.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${CATEGORY_CHIP_COLORS[cat.id]}`} />
                  <span>{cat.title}</span>
                </button>
              ))}
            </div>
          </section>

          {/* If Super-App Pillar, Category Chip or Search is active on Mobile Home, show instant 2-column native grid */}
          {(activePillar !== 'all' || activeCategory !== 'all' || normalizedQuery.length > 0) ? (
            <section className="mx-auto max-w-4xl px-4 pb-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  {activePillar !== 'all'
                    ? SUPER_APP_PILLARS.find((p) => p.id === activePillar)?.title
                    : activeCategory === 'all'
                      ? 'Search Results'
                      : TOOL_CATEGORIES.find((c) => c.id === activeCategory)?.title}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setActivePillar('all');
                    setActiveCategory('all');
                    setSearchQuery('');
                  }}
                  className="text-xs font-bold text-[#2563EB]"
                >
                  Reset
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {TOOLS.filter(
                  (t) =>
                    toolMatchesSuperPillar(t, activePillar) &&
                    (activeCategory === 'all' || t.category === activeCategory) &&
                    (!normalizedQuery ||
                      t.name.toLowerCase().includes(normalizedQuery) ||
                      t.shortDesc.toLowerCase().includes(normalizedQuery))
                ).map((tool) => (
                  <MobileToolCard key={`mob-cat-card-${tool.id}`} tool={tool} onSelect={onSelectTool} />
                ))}
              </div>
            </section>
          ) : (
            <>
              <section className="mx-auto max-w-4xl px-4 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-amber-50/70 p-4 shadow-xs">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                      <Gift className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        Refer 3 Friends &amp; Get 1 Month Pro Free
                      </div>
                      <div className="text-xs font-semibold text-emerald-700">
                        {user
                          ? `${user.referralCount || 0}/3 friends joined • Share invite link`
                          : 'Invite 3 friends on WhatsApp to unlock 30 days Pro'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap('medium');
                      if (!user) {
                        openAuthModal(false);
                        return;
                      }
                      setShowReferralModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share</span>
                  </button>
                </div>
              </section>

              <section className="mx-auto max-w-4xl px-4 pb-6">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="inline-flex items-center gap-1.5 font-display text-base font-extrabold text-slate-900 dark:text-white">
                    <Sparkles className="h-4 w-4 text-purple-600" />
                    <span>Popular Studio &amp; Student Tools</span>
                  </h2>
                  {onGoToToolsTab && (
                    <button
                      type="button"
                      onClick={() => {
                        hapticTap('light');
                        onGoToToolsTab();
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] dark:text-blue-400"
                    >
                      <span>All {TOOLS.length}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {featuredTools.map((tool) => (
                    <MobileToolCard key={`native-featured-${tool.id}`} tool={tool} onSelect={onSelectTool} />
                  ))}
                </div>
              </section>
            </>
          )}

          {favoriteTools.length > 0 && (
            <section className="mx-auto max-w-4xl px-4 pb-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="inline-flex items-center gap-1.5 font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  <span>Pinned Favorites</span>
                </h2>
                {onGoToToolsTab && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap('light');
                      onGoToToolsTab();
                    }}
                    className="text-xs font-bold text-[#2563EB] dark:text-blue-400"
                  >
                    Manage ★
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {favoriteTools.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      hapticTap('light');
                      onSelectTool(tool.id);
                    }}
                    className="flex items-start gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3.5 text-left shadow-xs active:scale-[0.98] dark:border-blue-900/60 dark:bg-blue-950/30"
                  >
                    <span
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tool.accentBg} ${tool.accentText}`}
                    >
                      <ToolIcon name={tool.iconName} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 font-display text-sm font-bold leading-snug text-slate-900 dark:text-white">
                        {tool.name}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {tool.categoryLabel}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="mx-auto max-w-4xl px-4 pb-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                Quick Actions
              </h2>
              {onGoToToolsTab && (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    onGoToToolsTab();
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] dark:text-blue-400"
                >
                  <span>All {TOOLS.length} Tools</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {quickMobileTools.map((tool) => (
                <MobileToolCard key={tool.id} tool={tool} onSelect={onSelectTool} />
              ))}
            </div>
          </section>
        </>
      )}

      {/* PDFgear-Style Categorized Tools Grid */}
      {showToolsGrid && (
      <section
        id="all-tools"
        className="mx-auto max-w-7xl px-4 pb-10 pt-2 sm:px-6 lg:px-8"
      >
        {/* Refer 3 Friends & Get 1 Month Pro Free Card (Desktop & Mobile) */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/90 via-white to-blue-50/70 p-4 shadow-xs sm:px-6">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
              <Gift className="h-6 w-6" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-extrabold text-slate-900 sm:text-lg">
                  Refer 3 Friends &amp; Get 1 Month Pro Free
                </h2>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-800">
                  {user ? `${user.referralCount || 0}/3 Joined` : '+30 Days Free'}
                </span>
              </div>
              <p className="text-xs font-medium text-slate-600">
                Share your unique invite link on WhatsApp — unlocks +30 days of Gear95 Pro automatically when 3 friends join!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticTap('medium');
              if (!user) {
                openAuthModal(false);
                return;
              }
              setShowReferralModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
          >
            <Share2 className="h-4 w-4" />
            <span>{user ? 'Share on WhatsApp' : 'Get Invite Link'}</span>
          </button>
        </div>

        {/* 4-in-1 Super-App Mode Switcher + Category Filter & Search */}
        {renderSuperAppSwitcher(true)}
        <div className="mb-8 flex flex-col-reverse items-stretch justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900/60">
          <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            <button
              type="button"
              onClick={() => {
                setActivePillar('all');
                setActiveCategory('all');
              }}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                activeCategory === 'all' && activePillar === 'all'
                  ? 'bg-gradient-to-r from-[#2563EB] to-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              All Tools ({TOOLS.length})
            </button>
            {TOOL_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  activeCategory === cat.id
                    ? 'bg-gradient-to-r from-[#2563EB] to-indigo-600 text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {cat.title}
              </button>
            ))}
          </div>

          <div className="relative min-w-[260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tools (DOP, Invoice, Byaj, Biodata, Merge...)"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none transition-colors focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        {/* Highlighted Featured Indian Utilities Strip Right at Top */}
        {activePillar === 'all' && activeCategory === 'all' && !normalizedQuery && (
          <div className="mb-10">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>TOP INDIA STUDENT, SHOP &amp; LEGAL TOOLS</span>
                </div>
                <h2 className="font-display mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                  Instant Print, Billing, Gov Card &amp; Legal Generators
                </h2>
              </div>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Preview free before download • 100% offline
              </span>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featuredTools.map((tool) => (
                <ToolGridCard
                  key={`spotlight-${tool.id}`}
                  tool={tool}
                  featured
                  isFav={favoriteIds.includes(tool.id)}
                  onSelect={onSelectTool}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          </div>
        )}

        {/* Categories */}
        <div className="space-y-12">
          {TOOL_CATEGORIES.filter(
            (cat) => activeCategory === 'all' || activeCategory === cat.id
          ).map((cat) => {
            const catTools = TOOLS.filter(
              (t) =>
                t.category === cat.id &&
                toolMatchesSuperPillar(t, activePillar) &&
                (!normalizedQuery ||
                  t.name.toLowerCase().includes(normalizedQuery) ||
                  t.shortDesc.toLowerCase().includes(normalizedQuery))
            );
            if (catTools.length === 0) return null;

            return (
              <div key={cat.id}>
                <div className="mb-5 flex flex-col justify-between gap-1 sm:flex-row sm:items-end">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                      {cat.title}
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {cat.subtitle}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
                  {catTools.map((tool) =>
                    isNative ? (
                      <MobileToolCard key={tool.id} tool={tool} onSelect={onSelectTool} />
                    ) : (
                      <ToolGridCard
                        key={tool.id}
                        tool={tool}
                        isFav={favoriteIds.includes(tool.id)}
                        onSelect={onSelectTool}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* Native Desktop & Mobile Download Section (Web only) */}
      {!isNative && (
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 via-white to-slate-50 p-6 shadow-sm sm:p-10 dark:border-blue-900/50 dark:from-slate-900 dark:via-[#0F172A] dark:to-slate-900">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100/80 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#2563EB] dark:bg-blue-950 dark:text-blue-400">
                <Download className="h-3.5 w-3.5" />
                Offline Native Apps
              </span>
              <h2 className="font-display mt-3 text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
                Take Gear95 Offline on Windows, macOS, Android &amp; iOS
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Prefer a dedicated desktop window or mobile PDF toolkit? Get Gear95 for Windows, macOS, Android, or install it directly onto your iPhone &amp; iPad Home Screen.
              </p>
            </div>

            <div className="grid flex-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
                    <Monitor className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {APP_DOWNLOADS.windows.version}
                  </span>
                </div>
                <div className="mt-3">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {APP_DOWNLOADS.windows.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {APP_DOWNLOADS.windows.requirements}
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <a
                    {...getDownloadAnchorProps(APP_DOWNLOADS.windows)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download .exe</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onOpenDownloadModal('windows')}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Details
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
                    <Laptop className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {APP_DOWNLOADS.macos.version}
                  </span>
                </div>
                <div className="mt-3">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {APP_DOWNLOADS.macos.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {APP_DOWNLOADS.macos.requirements}
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <a
                    {...getDownloadAnchorProps(APP_DOWNLOADS.macos)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download .dmg</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onOpenDownloadModal('macos')}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Details
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                      APP_DOWNLOADS.android.available
                        ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      APP_DOWNLOADS.android.available
                        ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-800'
                    }`}
                  >
                    {APP_DOWNLOADS.android.available
                      ? APP_DOWNLOADS.android.version
                      : APP_DOWNLOADS.android.badge}
                  </span>
                </div>
                <div className="mt-3">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {APP_DOWNLOADS.android.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {APP_DOWNLOADS.android.requirements}
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  {APP_DOWNLOADS.android.available ? (
                    <a
                      {...getDownloadAnchorProps(APP_DOWNLOADS.android)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download .apk</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenDownloadModal('android')}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>APK Coming Soon</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenDownloadModal('android')}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Details
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                    <TabletSmartphone className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    iOS / iPadOS
                  </span>
                </div>
                <div className="mt-3">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {APP_DOWNLOADS.ios.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {APP_DOWNLOADS.ios.requirements}
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDownloadModal('ios')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download for iOS</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* SEO Sections (Web only) */}
      {!isNative && <SeoSections />}
    </main>
  );
};
