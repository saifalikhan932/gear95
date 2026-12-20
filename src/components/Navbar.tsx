import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Crown,
  Download,
  Gift,
  Laptop,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  Smartphone,
  Sun,
  TabletSmartphone,
  X,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../contexts/AuthContext';
import { TOOL_CATEGORIES, TOOLS } from '../data/tools';
import type { ToolCategory, ToolId } from '../types/pdf';
import { ToolIcon } from './ToolIcon';
import { APP_DOWNLOADS, getDownloadAnchorProps, type DownloadPlatformId } from '../config/downloads';

interface NavbarProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onGoHome: () => void;
  onSelectTool: (toolId: ToolId) => void;
  onOpenDownloadModal: (focus?: DownloadPlatformId | null) => void;
  isNative?: boolean;
  onOpenAdmin?: () => void;
}

type MenuKey = 'edit' | 'convert' | 'organize' | 'all' | 'download' | null;

export const Navbar: React.FC<NavbarProps> = ({
  darkMode,
  onToggleDarkMode,
  onGoHome,
  onSelectTool,
  onOpenDownloadModal,
  isNative = false,
  onOpenAdmin,
}) => {
  const {
    user,
    emailVerified,
    isProActive,
    openAuthModal,
    setShowUpgradeModal,
    setShowReferralModal,
    requestSignOut,
  } = useAuth();
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [allToolsQuery, setAllToolsQuery] = useState('');
  const [allToolsCat, setAllToolsCat] = useState<'all' | ToolCategory>('all');
  const [logoTaps, setLogoTaps] = useState(0);
  const navRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const cancelScheduledClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openMenuOnHover = (key: Exclude<MenuKey, null>) => {
    cancelScheduledClose();
    setOpenMenu(key);
  };

  const scheduleCloseMenu = () => {
    cancelScheduledClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenMenu(null);
      closeTimerRef.current = null;
    }, 150);
  };

  const toggleMenuOnClick = (key: Exclude<MenuKey, null>) => {
    cancelScheduledClose();
    setOpenMenu((prev) => (prev === key ? null : key));
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleLogoTap = () => {
    setOpenMenu(null);
    onGoHome();
    if (!onOpenAdmin) return;
    const next = logoTaps + 1;
    if (next >= 5) {
      setLogoTaps(0);
      onOpenAdmin();
    } else {
      setLogoTaps(next);
      setTimeout(() => setLogoTaps(0), 1800);
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const editTools = TOOLS.filter((t) => t.coreGroup === 'edit-sign' || t.id === 'redact-pdf');
  const convertTools = TOOLS.filter(
    (t) => t.coreGroup === 'convert-from' || t.coreGroup === 'convert-to'
  );
  const organizeTools = TOOLS.filter(
    (t) => t.coreGroup === 'organize' || t.id === 'protect-pdf' || t.id === 'unlock-pdf'
  );

  const normalizedMenuQuery = allToolsQuery.trim().toLowerCase();
  const visibleMenuCategories = TOOL_CATEGORIES.filter(
    (c) => allToolsCat === 'all' || allToolsCat === c.id
  );

  const handlePick = (id: ToolId) => {
    setOpenMenu(null);
    setMobileOpen(false);
    onSelectTool(id);
  };

  return (
    <>
      <header
        ref={navRef}
        className={`sticky top-0 relative border-b border-indigo-100/90 bg-gradient-to-b from-white via-white to-blue-50/35 shadow-sm backdrop-blur-xl transition-colors dark:border-slate-800 dark:from-[#0F172A] dark:via-[#0F172A] dark:to-slate-900/95 ${
          openMenu || mobileOpen ? 'z-[60]' : 'z-40'
        }`}
      >
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-gradient-to-r from-[#2563EB] via-indigo-500 to-cyan-500"
      />
      <div
        className={`mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8 ${
          isNative ? 'h-14' : 'h-16'
        }`}
      >
        {/* Left: Custom SVG Logo */}
        <button
          type="button"
          onClick={handleLogoTap}
          className="group flex shrink-0 items-center rounded-lg py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-label="Gear95 Home"
        >
          <BrandLogo size={isNative ? 'sm' : 'md'} />
        </button>

        {/* Center/Left Navigation Dropdowns (Web / Desktop only — Hover + Touch Click) */}
        {!isNative && (
          <nav className="hidden shrink-0 items-center gap-0.5 md:flex lg:gap-1" aria-label="Main Navigation">
          {/* Edit PDF Dropdown */}
          <div
            className="relative py-2"
            onMouseEnter={() => openMenuOnHover('edit')}
            onMouseLeave={scheduleCloseMenu}
          >
            <button
              type="button"
              onClick={() => toggleMenuOnClick('edit')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold transition-all lg:px-3 ${
                openMenu === 'edit'
                  ? 'bg-blue-50/90 text-[#2563EB] shadow-2xs dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-700 hover:bg-slate-100/80 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-blue-400'
              }`}
            >
              <span>Edit PDF</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${openMenu === 'edit' ? 'rotate-180' : ''}`}
              />
            </button>
            {openMenu === 'edit' && (
              <div className="absolute left-0 top-full z-[70] pt-1">
                <div className="max-h-[75vh] w-72 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-2 shadow-2xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
                  {editTools.map((tool) => (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => handlePick(tool.id)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tool.accentBg} ${tool.accentText}`}
                      >
                        <ToolIcon name={tool.iconName} className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {tool.name}
                        </div>
                        <div className="line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                          {tool.shortDesc}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Convert Dropdown */}
          <div
            className="relative py-2"
            onMouseEnter={() => openMenuOnHover('convert')}
            onMouseLeave={scheduleCloseMenu}
          >
            <button
              type="button"
              onClick={() => toggleMenuOnClick('convert')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold transition-all lg:px-3 ${
                openMenu === 'convert'
                  ? 'bg-blue-50/90 text-[#2563EB] shadow-2xs dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-700 hover:bg-slate-100/80 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-blue-400'
              }`}
            >
              <span>Convert</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${openMenu === 'convert' ? 'rotate-180' : ''}`}
              />
            </button>
            {openMenu === 'convert' && (
              <div className="absolute left-0 top-full z-[70] pt-1">
                <div className="grid max-h-[75vh] w-[490px] grid-cols-2 gap-1 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
                  <div>
                    <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Convert from PDF
                    </div>
                    {convertTools
                      .filter((t) => t.coreGroup === 'convert-from')
                      .map((tool) => (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() => handlePick(tool.id)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tool.accentBg} ${tool.accentText}`}
                          >
                            <ToolIcon name={tool.iconName} className="h-4 w-4" />
                          </span>
                          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            {tool.name}
                          </span>
                        </button>
                      ))}
                  </div>
                  <div>
                    <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Convert to PDF
                    </div>
                    {convertTools
                      .filter((t) => t.coreGroup === 'convert-to')
                      .map((tool) => (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() => handlePick(tool.id)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tool.accentBg} ${tool.accentText}`}
                          >
                            <ToolIcon name={tool.iconName} className="h-4 w-4" />
                          </span>
                          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            {tool.name}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Organize Dropdown */}
          <div
            className="relative py-2"
            onMouseEnter={() => openMenuOnHover('organize')}
            onMouseLeave={scheduleCloseMenu}
          >
            <button
              type="button"
              onClick={() => toggleMenuOnClick('organize')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold transition-all lg:px-3 ${
                openMenu === 'organize'
                  ? 'bg-blue-50/90 text-[#2563EB] shadow-2xs dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-700 hover:bg-slate-100/80 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-blue-400'
              }`}
            >
              <span>Organize</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${openMenu === 'organize' ? 'rotate-180' : ''}`}
              />
            </button>
            {openMenu === 'organize' && (
              <div className="absolute left-0 top-full z-[70] pt-1">
                <div className="grid w-[440px] grid-cols-2 gap-1 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-2xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
                  {organizeTools.map((tool) => (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => handlePick(tool.id)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tool.accentBg} ${tool.accentText}`}
                      >
                        <ToolIcon name={tool.iconName} className="h-4 w-4" />
                      </span>
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        {tool.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* All Tools Mega Dropdown */}
          <div
            className="py-2"
            onMouseEnter={() => openMenuOnHover('all')}
            onMouseLeave={scheduleCloseMenu}
          >
            <button
              type="button"
              onClick={() => toggleMenuOnClick('all')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold transition-all lg:px-3 ${
                openMenu === 'all'
                  ? 'bg-blue-50/90 text-[#2563EB] shadow-2xs dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-700 hover:bg-slate-100/80 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-blue-400'
              }`}
            >
              <span>All Tools</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${openMenu === 'all' ? 'rotate-180' : ''}`}
              />
            </button>
            {openMenu === 'all' && (
              <div className="absolute inset-x-4 top-full z-[70] mx-auto max-w-7xl pt-1">
                <div className="max-h-[80vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAllToolsCat('all')}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                        allToolsCat === 'all'
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      All Tools ({TOOLS.length})
                    </button>
                    {TOOL_CATEGORIES.map((cat) => (
                      <button
                        key={`nav-tab-${cat.id}`}
                        type="button"
                        onClick={() => setAllToolsCat(cat.id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                          allToolsCat === cat.id
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {cat.title}
                      </button>
                    ))}
                  </div>

                  <div className="relative min-w-[240px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={allToolsQuery}
                      onChange={(e) => setAllToolsQuery(e.target.value)}
                      placeholder="Search invoice, DOP, byaj, resume..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs font-medium text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {visibleMenuCategories.flatMap((cat) =>
                    TOOLS.filter(
                      (t) =>
                        t.category === cat.id &&
                        (!normalizedMenuQuery ||
                          t.name.toLowerCase().includes(normalizedMenuQuery) ||
                          t.shortDesc.toLowerCase().includes(normalizedMenuQuery))
                    ).map((tool) => (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => handlePick(tool.id)}
                        className="group flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-left transition-all hover:border-blue-300 hover:bg-white hover:shadow-sm dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-blue-500/60 dark:hover:bg-slate-800"
                      >
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tool.accentBg} ${tool.accentText}`}
                        >
                          <ToolIcon name={tool.iconName} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="line-clamp-2 text-sm font-bold leading-snug text-slate-900 group-hover:text-[#2563EB] dark:text-white dark:group-hover:text-blue-400">
                            {tool.name}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                              {cat.title}
                            </span>
                            {tool.badge && (
                              <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#2563EB] dark:bg-blue-950 dark:text-blue-300">
                                {tool.badge}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
              </div>
            )}
          </div>

          {/* Download Apps Dropdown */}
          <div
            className="relative py-2"
            onMouseEnter={() => openMenuOnHover('download')}
            onMouseLeave={scheduleCloseMenu}
          >
            <button
              type="button"
              onClick={() => toggleMenuOnClick('download')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold transition-all lg:px-3 ${
                openMenu === 'download'
                  ? 'bg-blue-50/90 text-[#2563EB] shadow-2xs dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-700 hover:bg-slate-100/80 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-blue-400'
              }`}
            >
              <Download className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
              <span>Download Apps</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${openMenu === 'download' ? 'rotate-180' : ''}`}
              />
            </button>
            {openMenu === 'download' && (
              <div className="absolute right-0 top-full z-[70] pt-1">
                <div className="w-80 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-2xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
                <a
                  {...getDownloadAnchorProps(APP_DOWNLOADS.windows)}
                  onClick={() => setOpenMenu(null)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-blue-50/70 dark:hover:bg-slate-800"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
                    <Monitor className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Windows Desktop (.exe)
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {APP_DOWNLOADS.windows.fileName} • {APP_DOWNLOADS.windows.badge}
                    </div>
                  </div>
                </a>

                <a
                  {...getDownloadAnchorProps(APP_DOWNLOADS.macos)}
                  onClick={() => setOpenMenu(null)}
                  className="mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-indigo-50/70 dark:hover:bg-slate-800"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
                    <Laptop className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      macOS Desktop (.dmg)
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {APP_DOWNLOADS.macos.fileName} • {APP_DOWNLOADS.macos.badge}
                    </div>
                  </div>
                </a>

                {APP_DOWNLOADS.android.available ? (
                  <a
                    {...getDownloadAnchorProps(APP_DOWNLOADS.android)}
                    onClick={() => setOpenMenu(null)}
                    className="mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-emerald-50/70 dark:hover:bg-slate-800"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400">
                      <Smartphone className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        Android Mobile (.apk)
                      </div>
                      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {APP_DOWNLOADS.android.fileName} • {APP_DOWNLOADS.android.badge}
                      </div>
                    </div>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenDownloadModal('android');
                    }}
                    className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-amber-50/70 dark:hover:bg-slate-800"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      <Smartphone className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          Android Mobile
                        </span>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          Coming Soon
                        </span>
                      </div>
                      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                        Android App (APK) Coming Soon
                      </div>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenDownloadModal('ios');
                  }}
                  className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                    <TabletSmartphone className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Download for iOS
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      iPhone &amp; iPad • Add to Home Screen
                    </div>
                  </div>
                </button>

                <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenDownloadModal(null);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Open Download Center</span>
                  </button>
                </div>
                </div>
              </div>
            )}
          </div>
        </nav>
        )}

        {/* Right: Refer Free Pro + Plan Status + Quick Launch + Light/Dark Toggle */}
        <div className="flex shrink-0 items-center gap-1.5 lg:gap-2">
          <button
            type="button"
            onClick={() => setShowReferralModal(true)}
            title="Refer 3 Friends & Get 1 Month Pro Free"
            className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700 transition-colors hover:bg-emerald-100 xl:inline-flex"
          >
            <Gift className="h-3.5 w-3.5" />
            <span>Free Pro</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => {
                if (!emailVerified) {
                  openAuthModal(!isProActive && user.freeUsesRemaining <= 0);
                  return;
                }
                if (!isProActive) setShowUpgradeModal(true);
              }}
              title={
                !emailVerified
                  ? `Verify your email (${user.email})`
                  : isProActive
                    ? `Gear95 Pro Active (${user.email})`
                    : `${user.freeUsesRemaining} Free Trials Left — Click to Upgrade from ₹19/mo`
              }
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                isProActive
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              <Crown className="h-3.5 w-3.5" />
              <span>
                {!emailVerified
                  ? 'Verify Email'
                  : isProActive
                    ? 'Pro'
                    : `${user.freeUsesRemaining} Free`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal(false)}
              title="Sign In or Create Account for 2 Free PDF Trials • Pro ₹19/mo or ₹149/yr"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#2563EB] transition-colors hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
            >
              <Crown className="h-3.5 w-3.5 text-amber-500" />
              <span>Sign In / Pro ₹19</span>
              <span className="hidden rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] text-slate-700 xl:inline dark:bg-slate-900 dark:text-slate-200">
                2 Free Trials
              </span>
            </button>
          )}

          {isNative ? (
            <span className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#2563EB] sm:inline-flex dark:border-blue-800/70 dark:bg-blue-950/60 dark:text-blue-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>Offline</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => handlePick('edit-pdf')}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#2563EB] to-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/25 transition-all hover:from-[#1D4ED8] hover:to-indigo-700 active:scale-[0.98] sm:inline-flex"
            >
              <Sparkles className="h-4 w-4" />
              <span>Open PDF Editor</span>
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={() => requestSignOut()}
              title={`Sign out (${user.email})`}
              aria-label="Sign out"
              className={`h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400 ${
                isNative ? 'inline-flex' : 'hidden sm:inline-flex sm:h-10 sm:w-10'
              }`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={darkMode ? 'Light Mode' : 'Dark Mode'}
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-all hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500/60 dark:hover:bg-slate-700"
          >
            {darkMode ? <Sun className="h-5 w-5 text-amber-400" /> : <Moon className="h-5 w-5" />}
          </button>

          {!isNative && (
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="All Tools Menu"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-2.5 text-slate-700 md:hidden dark:border-slate-700 dark:text-slate-200"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              <span className="hidden text-xs font-bold min-[430px]:inline">All Tools</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Drawer (Web only) */}
      {!isNative && mobileOpen && (
        <div className="max-h-[78vh] overflow-y-auto border-t border-slate-200 bg-white px-4 py-4 md:hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setShowReferralModal(true);
              }}
              className="flex w-full items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-left text-xs font-extrabold text-emerald-800"
            >
              <span className="inline-flex items-center gap-1.5">
                <Gift className="h-4 w-4 text-emerald-600" />
                <span>Refer 3 Friends → 1 Month Pro Free</span>
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                Invite
              </span>
            </button>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={allToolsQuery}
                onChange={(e) => setAllToolsQuery(e.target.value)}
                placeholder="Search any tool (DOP, GST Bill, Byaj, Biodata...)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs font-medium text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAllToolsCat('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  allToolsCat === 'all' ? 'bg-[#2563EB] text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                All Tools
              </button>
              {TOOL_CATEGORIES.map((c) => (
                <button
                  key={`mob-cat-${c.id}`}
                  type="button"
                  onClick={() => setAllToolsCat(c.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    allToolsCat === c.id ? 'bg-[#2563EB] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {c.title}
                </button>
              ))}
            </div>

            {visibleMenuCategories.map((cat) => {
              const filtered = TOOLS.filter(
                (t) =>
                  t.category === cat.id &&
                  (!normalizedMenuQuery ||
                    t.name.toLowerCase().includes(normalizedMenuQuery) ||
                    t.shortDesc.toLowerCase().includes(normalizedMenuQuery))
              );
              if (filtered.length === 0) return null;
              return (
                <div key={cat.id}>
                  <div className="mb-1.5 text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    {cat.title}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 min-[380px]:grid-cols-2">
                    {filtered.map((tool) => (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => handlePick(tool.id)}
                        className="flex items-center gap-2 rounded-lg border border-slate-100 px-2.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <span className={`shrink-0 ${tool.accentText}`}>
                          <ToolIcon name={tool.iconName} className="h-4 w-4" />
                        </span>
                        <span className="truncate">{tool.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              {user ? (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="min-w-0">
                    <div className="truncate font-bold text-slate-900 dark:text-white">
                      {user.displayName}
                    </div>
                    <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {isProActive ? 'Gear95 Pro Active' : `${user.freeUsesRemaining} Free Left`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      requestSignOut();
                    }}
                    className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    openAuthModal(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-bold text-[#2563EB] dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Crown className="h-4 w-4 text-amber-500" />
                    <span>Sign In / Pro ₹19</span>
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    2 Free Trials
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenDownloadModal(null);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white"
              >
                <Download className="h-4 w-4" />
                <span>Download Gear95 Apps</span>
              </button>
            </div>
          </div>
        </div>
      )}
      </header>
    </>
  );
};
