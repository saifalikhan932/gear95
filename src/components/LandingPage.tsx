import React, { useRef, useState } from 'react';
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
} from 'lucide-react';
import { FEATURED_UTILITY_IDS, TOOL_CATEGORIES, TOOLS, getToolById } from '../data/tools';
import type { ToolCategory, ToolDefinition, ToolId } from '../types/pdf';
import { ToolIcon } from './ToolIcon';
import { SeoSections } from './SeoSections';
import { RecentFilesPanel } from './RecentFilesPanel';
import { APP_DOWNLOADS, getDownloadAnchorProps, type DownloadPlatformId } from '../config/downloads';
import { useAuth } from '../contexts/AuthContext';
import { getFavoriteToolIds, toggleFavoriteToolId } from '../utils/favorites';
import { hapticTap } from '../utils/haptics';
import { confirmLargeFileOnMobile } from '../utils/pdfCanvasCore';

interface LandingPageProps {
  onOpenPdfInEditor: (file: File) => void;
  onOpenPdfBytesInEditor?: (bytes: Uint8Array, fileName: string) => void;
  onTrySamplePdf: () => void;
  onSelectTool: (toolId: ToolId) => void;
  onOpenDownloadModal: (focus?: DownloadPlatformId | null) => void;
  isNative?: boolean;
  mobileTab?: 'home' | 'tools';
  onGoToToolsTab?: () => void;
}

interface ToolGridCardProps {
  tool: ToolDefinition;
  isFav: boolean;
  featured?: boolean;
  onSelect: (id: ToolId) => void;
  onToggleFavorite: (e: React.MouseEvent, id: ToolId) => void;
}

const ToolGridCard: React.FC<ToolGridCardProps> = ({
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
    className={`group relative flex cursor-pointer flex-col items-start rounded-2xl border text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-lg hover:shadow-blue-600/5 ${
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
);

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenPdfInEditor,
  onOpenPdfBytesInEditor,
  onTrySamplePdf,
  onSelectTool,
  onOpenDownloadModal,
  isNative = false,
  mobileTab = 'home',
  onGoToToolsTab,
}) => {
  const { user, requireAuthForAction, setShowReferralModal, openAuthModal } = useAuth();
  const [dragging, setDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | ToolCategory>('all');
  const [favoriteIds, setFavoriteIds] = useState<ToolId[]>(() => getFavoriteToolIds());
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  return (
    <main className={isNative ? 'pb-24' : ''}>
      {/* Hero Section (Compact Mobile App Header Card on Mobile/Native, Full SaaS Hero on Desktop) */}
      {showHero && isNative && (
        <section className="mx-auto max-w-4xl px-4 pb-2 pt-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#1D4ED8] via-[#2563EB] to-indigo-600 p-4 text-white shadow-lg shadow-blue-600/20">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-50 backdrop-blur-xs">
                <ShieldCheck className="h-3 w-3" />
                <span>100% Offline • Instant PDF Studio</span>
              </span>
              <span className="text-[10px] font-bold text-blue-100">300 DPI Pro</span>
            </div>
            <h1 className="font-display mt-2.5 text-lg font-extrabold leading-snug text-white">
              Edit, Scan &amp; Create Print-Grade PDFs
            </h1>
            <p className="mt-0.5 text-[11px] font-medium text-blue-100/90">
              Open any PDF to edit exact matching text, signatures &amp; ID cards offline.
            </p>
            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  hapticTap('medium');
                  if (!requireAuthForAction()) return;
                  fileInputRef.current?.click();
                }}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs font-extrabold text-[#1D4ED8] shadow-sm active:scale-[0.98]"
              >
                <FileUp className="h-4 w-4" />
                <span>Open PDF to Edit</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  if (!requireAuthForAction()) return;
                  onTrySamplePdf();
                }}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-white/30 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white backdrop-blur-xs active:scale-[0.98]"
              >
                <Wand2 className="h-3.5 w-3.5" />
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

      {/* Dedicated Native Mobile App Home Layout (Distinct App Experience) */}
      {isNative && mobileTab === 'home' && (
        <>
          {/* Quick Search + Horizontal Scrollable Category Chips */}
          <section className="mx-auto max-w-4xl px-4 pb-4 pt-3">
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tools (Train Card, DP Fit, PDF Edit...)"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-xs font-semibold text-slate-900 outline-none focus:border-[#2563EB] focus:bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-all ${
                  activeCategory === 'all'
                    ? 'bg-gradient-to-r from-[#2563EB] to-indigo-600 text-white shadow-xs'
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
                  className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                    activeCategory === cat.id
                      ? 'bg-gradient-to-r from-[#2563EB] to-indigo-600 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  {cat.title}
                </button>
              ))}
            </div>
          </section>

          {/* If Category Chip or Search is active on Mobile Home, show instant 2-column native grid */}
          {(activeCategory !== 'all' || normalizedQuery.length > 0) ? (
            <section className="mx-auto max-w-4xl px-4 pb-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  {activeCategory === 'all'
                    ? 'Search Results'
                    : TOOL_CATEGORIES.find((c) => c.id === activeCategory)?.title}
                </h2>
                <button
                  type="button"
                  onClick={() => {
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
                    (activeCategory === 'all' || t.category === activeCategory) &&
                    (!normalizedQuery ||
                      t.name.toLowerCase().includes(normalizedQuery) ||
                      t.shortDesc.toLowerCase().includes(normalizedQuery))
                ).map((tool) => (
                  <button
                    key={`mob-cat-card-${tool.id}`}
                    type="button"
                    onClick={() => {
                      hapticTap('light');
                      onSelectTool(tool.id);
                    }}
                    className="flex flex-col items-start rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-xs transition-transform active:scale-[0.97] dark:border-slate-800 dark:bg-slate-900"
                  >
                    <span
                      className={`mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl ${tool.accentBg} ${tool.accentText}`}
                    >
                      <ToolIcon name={tool.iconName} className="h-5 w-5" />
                    </span>
                    <div className="line-clamp-2 font-display text-xs font-extrabold leading-snug text-slate-900 dark:text-white">
                      {tool.name}
                    </div>
                    <div className="mt-1 truncate text-[10.5px] font-semibold text-slate-500">
                      {tool.categoryLabel}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <>
              <section className="mx-auto max-w-4xl px-4 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-blue-50 p-4 shadow-xs">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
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
                    <Sparkles className="h-4 w-4 text-[#2563EB]" />
                    <span>Life Hacks &amp; Popular Tools</span>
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
                    <button
                      key={`native-featured-${tool.id}`}
                      type="button"
                      onClick={() => {
                        hapticTap('light');
                        onSelectTool(tool.id);
                      }}
                      className="flex flex-col items-start rounded-2xl border border-blue-200/80 bg-gradient-to-br from-white to-blue-50/40 p-3.5 text-left shadow-xs transition-transform active:scale-[0.97] dark:border-blue-900/60 dark:from-slate-900 dark:to-blue-950/30"
                    >
                      <div className="mb-2.5 flex w-full items-center justify-between gap-1">
                        <span
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ${tool.accentBg} ${tool.accentText}`}
                        >
                          <ToolIcon name={tool.iconName} className="h-5 w-5" />
                        </span>
                        {tool.badge && (
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[9.5px] font-bold text-[#2563EB]">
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
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    onSelectTool(tool.id);
                  }}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs active:scale-[0.98] dark:border-slate-800 dark:bg-slate-900"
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

          {onOpenPdfBytesInEditor && (
            <RecentFilesPanel onOpenPdfBytes={onOpenPdfBytesInEditor} />
          )}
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

        {/* Filter & Search Bar Right Above Tool Grid */}
        <div className="mb-8 flex flex-col-reverse items-stretch justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900/60">
          <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                activeCategory === 'all'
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
        {activeCategory === 'all' && !normalizedQuery && (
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
                  {catTools.map((tool) => (
                    <ToolGridCard
                      key={tool.id}
                      tool={tool}
                      isFav={favoriteIds.includes(tool.id)}
                      onSelect={onSelectTool}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  ))}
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
