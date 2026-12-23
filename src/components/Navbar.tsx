import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Crown,
  Download,
  FileEdit,
  Laptop,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Smartphone,
  Sun,
  TabletSmartphone,
  UserCircle2,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../contexts/AuthContext';
import { APP_DOWNLOADS, getDownloadAnchorProps, type DownloadPlatformId } from '../config/downloads';

interface NavbarProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onGoHome: () => void;
  onEditPdf: () => void;
  onOpenDownloadModal: (focus?: DownloadPlatformId | null) => void;
  isNative?: boolean;
  onOpenAdmin?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  darkMode,
  onToggleDarkMode,
  onGoHome,
  onEditPdf,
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
    requestSignOut,
  } = useAuth();
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoTaps, setLogoTaps] = useState(0);
  const navRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const cancelScheduledClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openDownloadOnHover = () => {
    cancelScheduledClose();
    setDownloadMenuOpen(true);
  };

  const scheduleCloseDownload = () => {
    cancelScheduledClose();
    closeTimerRef.current = window.setTimeout(() => {
      setDownloadMenuOpen(false);
      closeTimerRef.current = null;
    }, 150);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDownloadMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
      cancelScheduledClose();
    };
  }, []);

  const handleLogoTap = () => {
    setDownloadMenuOpen(false);
    setMobileOpen(false);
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

  const handleProClick = () => {
    setMobileOpen(false);
    if (!user) {
      openAuthModal(false);
      return;
    }
    if (!emailVerified) {
      openAuthModal(!isProActive && user.freeUsesRemaining <= 0);
      return;
    }
    setShowUpgradeModal(true);
  };

  return (
    <header
      ref={navRef}
      className={`sticky top-0 relative border-b border-indigo-100/90 bg-white/95 backdrop-blur-sm shadow-xs dark:border-slate-800 dark:bg-[#0F172A]/95 ${
        downloadMenuOpen || mobileOpen ? 'z-[60]' : 'z-40'
      }`}
    >
      <div
        className={`mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8 ${
          isNative ? 'h-14' : 'h-16'
        }`}
      >
        {/* 1. Gear95 Logo */}
        <button
          type="button"
          onClick={handleLogoTap}
          className="group flex shrink-0 items-center rounded-lg py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-label="Gear95 Home"
        >
          <BrandLogo size={isNative ? 'sm' : 'md'} />
        </button>

        {/* 2. Core Navigation (Edit PDF + Download Apps) */}
        {!isNative && (
          <nav className="hidden shrink-0 items-center gap-1.5 md:flex" aria-label="Main Navigation">
            <button
              type="button"
              onClick={() => {
                setDownloadMenuOpen(false);
                onEditPdf();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3.5 py-2 text-sm font-bold text-[#2563EB] transition-colors hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
            >
              <FileEdit className="h-4 w-4" />
              <span>Edit PDF</span>
            </button>

            <div
              className="relative py-2"
              onMouseEnter={openDownloadOnHover}
              onMouseLeave={scheduleCloseDownload}
            >
              <button
                type="button"
                onClick={() => {
                  cancelScheduledClose();
                  setDownloadMenuOpen((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
                  downloadMenuOpen
                    ? 'bg-slate-100 text-[#2563EB] dark:bg-slate-800 dark:text-blue-400'
                    : 'text-slate-700 hover:bg-slate-100/80 hover:text-[#2563EB] dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Download className="h-4 w-4" />
                <span>Download Apps</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    downloadMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {downloadMenuOpen && (
                <div className="absolute right-0 top-full z-[70] pt-1">
                  <div className="w-72 rounded-2xl border border-slate-200/90 bg-white p-2 shadow-2xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
                    <a
                      {...getDownloadAnchorProps(APP_DOWNLOADS.windows)}
                      onClick={() => setDownloadMenuOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-blue-50/70 dark:hover:bg-slate-800"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
                        <Monitor className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          Windows (.exe)
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {APP_DOWNLOADS.windows.badge}
                        </div>
                      </div>
                    </a>

                    <a
                      {...getDownloadAnchorProps(APP_DOWNLOADS.macos)}
                      onClick={() => setDownloadMenuOpen(false)}
                      className="mt-0.5 flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <Laptop className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          macOS (.dmg)
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {APP_DOWNLOADS.macos.badge}
                        </div>
                      </div>
                    </a>

                    <a
                      {...getDownloadAnchorProps(APP_DOWNLOADS.android)}
                      onClick={() => setDownloadMenuOpen(false)}
                      className="mt-0.5 flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-emerald-50/70 dark:hover:bg-slate-800"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400">
                        <Smartphone className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          Android Mobile (.apk)
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {APP_DOWNLOADS.android.badge}
                        </div>
                      </div>
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        setDownloadMenuOpen(false);
                        onOpenDownloadModal('ios');
                      }}
                      className="mt-0.5 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                        <TabletSmartphone className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          iOS App
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          iPhone &amp; iPad Setup
                        </div>
                      </div>
                    </button>

                    <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setDownloadMenuOpen(false);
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

        {/* 3. Right Controls: Pro ₹19 / ₹149 + User Profile/Sign In + Theme Toggle */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleProClick}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors ${
              isProActive
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            <Crown className="h-3.5 w-3.5 text-amber-500" />
            <span>{isProActive ? 'Pro Active' : 'Pro ₹19 / ₹149'}</span>
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleProClick}
                title={user.email}
                className="hidden max-w-[160px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <UserCircle2 className="h-4 w-4 shrink-0 text-[#2563EB]" />
                <span className="truncate">{user.displayName || user.email}</span>
              </button>
              <button
                type="button"
                onClick={() => requestSignOut()}
                title={`Sign out (${user.email})`}
                aria-label="Sign out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal(false)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#1D4ED8]"
            >
              <UserCircle2 className="h-4 w-4" />
              <span>Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={darkMode ? 'Light Mode' : 'Dark Mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>

          {!isNative && (
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-700 md:hidden dark:border-slate-700 dark:text-slate-200"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Minimal Mobile Drawer (Web only) */}
      {!isNative && mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3.5 md:hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onEditPdf();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs"
            >
              <FileEdit className="h-4 w-4" />
              <span>Edit PDF File</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenDownloadModal(null);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Download className="h-4 w-4 text-[#2563EB]" />
              <span>Download Gear95 Apps</span>
            </button>

            <button
              type="button"
              onClick={handleProClick}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <Crown className="h-4 w-4 text-amber-500" />
              <span>
                {isProActive ? 'Gear95 Pro Active' : 'Pro Plan (₹19/Month • ₹149/Year)'}
              </span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
