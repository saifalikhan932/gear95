import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, FileUp, Loader2, ShieldCheck, Wand2, X } from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Gear95Mark } from './components/BrandLogo';
import { Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { Footer } from './components/SeoSections';

const NativeMobileAppView = lazy(() =>
  import('./components/NativeMobileAppView').then((m) => ({ default: m.NativeMobileAppView }))
);

const PdfEditorWorkspace = lazy(() =>
  import('./components/PdfEditorWorkspace').then((m) => ({ default: m.PdfEditorWorkspace }))
);

const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);

import { ReferralModal } from './components/ReferralModal';
import { DownloadAppsModal } from './components/DownloadAppsModal';
import { NativeSaveModal } from './components/NativeSaveModal';
import { SaveAsModal } from './components/SaveAsModal';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { OnboardingTourModal } from './components/OnboardingTourModal';
import { MobileBottomNav, type MobileTab } from './components/MobileBottomNav';
import { AuthModal } from './components/AuthModal';
import { SessionKickedModal } from './components/SessionKickedModal';
import { UpgradeProModal } from './components/UpgradeProModal';
import { AdminPinModal, AdminRouteGate } from './components/AdminPinModal';

const LazyFallback = () => (
  <div className="flex min-h-[45vh] flex-col items-center justify-center gap-2 text-slate-600">
    <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
    <span className="text-xs font-bold">Loading Gear95 PDF Editor...</span>
  </div>
);

import {
  LEGAL_POLICY_LINKS,
  LegalPoliciesModal,
  resolveLegalPath,
  type LegalPolicyPage,
} from './components/LegalPoliciesModal';
import { useAuth } from './contexts/AuthContext';
import { ADMIN_OWNER_EMAIL, auth } from './lib/firebase';
import { createSamplePdf } from './utils/pdfWorker';
import { confirmLargeFileOnMobile } from './utils/pdfCanvasCore';
import { setTrackerContext } from './utils/systemErrorTracker';
import { hapticTap } from './utils/haptics';
import { GlobalErrorBoundary } from './components/GlobalErrorBoundary';
import { LogoutConfirmModal } from './components/LogoutConfirmModal';
import { isBiometricLockEnabled } from './utils/biometricLock';
import {
  isNativeAndroid,
  isNativeApp,
  registerSaveAsHandler,
  subscribeNativeFileSaved,
  type NativeSavedFileInfo,
} from './utils/nativeFile';
import type { EditorTab, EditorToolMode } from './types/pdf';
import {
  APP_DOWNLOADS,
  getDownloadAnchorProps,
  type DownloadPlatformId,
} from './config/downloads';

const ONBOARDING_KEY = 'gear95-onboarding-done-v1';

function isAdminPath(pathname: string): boolean {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  return clean === '/admin';
}

type AppRoute =
  | { view: 'home' }
  | { view: 'editor-picker' }
  | {
      view: 'editor';
      pdfBytes: Uint8Array;
      fileName: string;
      initialTab: EditorTab;
      initialMode: EditorToolMode;
    };

export function App() {
  const isNative = isNativeApp();
  const isMobileUi = isNative;
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const isMobileBrowser = !isNative && isMobileViewport;
  const [dismissedAppBanner, setDismissedAppBanner] = useState(false);

  const {
    user,
    loading: authLoading,
    emailVerified,
    completingGoogleAuth,
    sessionKickedReason,
    clearSessionKickedReason,
    showUpgradeModal,
    setShowUpgradeModal,
    showReferralModal,
    setShowReferralModal,
    showLogoutConfirm,
    setShowLogoutConfirm,
    signOutUser,
    siteAnnouncement,
    requireAuthForAction,
  } = useAuth();

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('gear95-theme');
      return saved === 'dark';
    } catch {
      return false;
    }
  });

  const [isLocked, setIsLocked] = useState<boolean>(() => isBiometricLockEnabled());
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    if (!isNativeApp()) return false;
    try {
      return localStorage.getItem(ONBOARDING_KEY) !== 'true';
    } catch {
      return false;
    }
  });

  const [route, setRoute] = useState<AppRoute>({ view: 'home' });
  const [mobileTab, setMobileTab] = useState<MobileTab>('files');
  const [pickerDragging, setPickerDragging] = useState(false);
  const [downloadModal, setDownloadModal] = useState<{
    open: boolean;
    focus: DownloadPlatformId | null;
  }>({ open: false, focus: null });
  const [nativeSavedFile, setNativeSavedFile] = useState<NativeSavedFileInfo | null>(null);
  const [saveAsPrompt, setSaveAsPrompt] = useState<{
    suggestedName: string;
    resolve: (finalName: string | null) => void;
  } | null>(null);

  const isAdminOwner = Boolean(
    !authLoading &&
      user &&
      emailVerified &&
      user.email?.toLowerCase() === ADMIN_OWNER_EMAIL &&
      auth.currentUser?.email?.toLowerCase() === ADMIN_OWNER_EMAIL
  );

  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => {
    try {
      return isAdminPath(window.location.pathname);
    } catch {
      return false;
    }
  });
  const [showAdminPin, setShowAdminPin] = useState<boolean>(false);
  const [showAdminDashboard, setShowAdminDashboard] = useState<boolean>(false);
  const [adminVerified, setAdminVerified] = useState<boolean>(false);
  const [publicLegalPage, setPublicLegalPage] = useState<LegalPolicyPage | null>(() => {
    try {
      return resolveLegalPath(window.location.pathname);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const onPopState = () => {
      setPublicLegalPage(resolveLegalPath(window.location.pathname));
      setIsAdminRoute(isAdminPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isAdminOwner && (isAdminRoute || showAdminPin || showAdminDashboard || adminVerified)) {
      setIsAdminRoute(false);
      setShowAdminPin(false);
      setShowAdminDashboard(false);
      setAdminVerified(false);
      setRoute({ view: 'home' });
      try {
        if (isAdminPath(window.location.pathname)) {
          window.history.replaceState({}, '', '/');
        }
      } catch {
        // ignore
      }
    }
  }, [authLoading, isAdminOwner, isAdminRoute, showAdminPin, showAdminDashboard, adminVerified]);

  const exitAdmin = useCallback(() => {
    setIsAdminRoute(false);
    setShowAdminPin(false);
    setShowAdminDashboard(false);
    setAdminVerified(false);
    setRoute({ view: 'home' });
    try {
      if (isAdminPath(window.location.pathname)) {
        window.history.replaceState({}, '', '/');
      }
    } catch {
      // ignore
    }
  }, []);

  const openAdminIfOwner = isAdminOwner ? () => setShowAdminPin(true) : undefined;

  const pickerInputRef = useRef<HTMLInputElement>(null);
  const editorBackHandlerRef = useRef<(() => boolean) | null>(null);
  const lastEditorReturnTabRef = useRef<MobileTab>('files');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    try {
      localStorage.setItem('gear95-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [darkMode]);

  useEffect(() => {
    if (!isNativeApp()) return;
    if (isNativeAndroid()) {
      StatusBar.setBackgroundColor({ color: '#2563EB' }).catch(() => undefined);
    }
    StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
    SplashScreen.hide().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!isNative) return;
    let handle: { remove: () => Promise<void> } | null = null;
    let active = true;
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive && isBiometricLockEnabled()) {
        setIsLocked(true);
      }
    }).then((h) => {
      if (active) handle = h;
      else h.remove();
    });
    return () => {
      active = false;
      handle?.remove();
    };
  }, [isNative]);

  useEffect(() => {
    if (isNative) {
      registerSaveAsHandler(
        (suggestedName) =>
          new Promise<string | null>((resolve) => {
            setSaveAsPrompt({ suggestedName, resolve });
          })
      );
    }
    const unsub = subscribeNativeFileSaved((info) => {
      setNativeSavedFile(info);
    });
    return () => {
      registerSaveAsHandler(null);
      unsub();
    };
  }, [isNative]);

  const completeOnboarding = () => {
    try {
      localStorage.setItem(ONBOARDING_KEY, 'true');
    } catch {
      // ignore
    }
    setShowOnboarding(false);
  };

  const openFileInEditor = async (
    file: File,
    initialTab: EditorTab = 'edit',
    initialMode: EditorToolMode = 'edit-text'
  ) => {
    if (!requireAuthForAction()) return;
    if (!confirmLargeFileOnMobile(file)) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    setRoute({
      view: 'editor',
      pdfBytes: bytes,
      fileName: file.name,
      initialTab,
      initialMode,
    });
  };

  const openBytesInEditor = (bytes: Uint8Array, fileName: string) => {
    if (!requireAuthForAction()) return;
    setRoute({
      view: 'editor',
      pdfBytes: bytes,
      fileName,
      initialTab: 'edit',
      initialMode: 'edit-text',
    });
  };

  const openSampleInEditor = async (
    initialTab: EditorTab = 'edit',
    initialMode: EditorToolMode = 'edit-text'
  ) => {
    if (!requireAuthForAction()) return;
    const bytes = await createSamplePdf();
    setRoute({
      view: 'editor',
      pdfBytes: bytes,
      fileName: 'gear95-sample-proposal.pdf',
      initialTab,
      initialMode,
    });
  };

  const openEditPdfFlow = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    lastEditorReturnTabRef.current = mobileTab;
    setRoute({ view: 'editor-picker' });
  };

  const handleMobileTabChange = (tab: MobileTab) => {
    hapticTap('light');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setMobileTab(tab);
    setRoute({ view: 'home' });
  };

  const handleGoBack = useCallback(() => {
    if (showReferralModal) {
      setShowReferralModal(false);
      return true;
    }
    if (showAdminPin) {
      setShowAdminPin(false);
      return true;
    }
    if (showAdminDashboard) {
      setShowAdminDashboard(false);
      return true;
    }
    if (showOnboarding) {
      completeOnboarding();
      return true;
    }
    if (saveAsPrompt) {
      saveAsPrompt.resolve(null);
      setSaveAsPrompt(null);
      return true;
    }
    if (nativeSavedFile) {
      setNativeSavedFile(null);
      return true;
    }
    if (downloadModal.open) {
      setDownloadModal({ open: false, focus: null });
      return true;
    }
    if (route.view === 'editor') {
      if (editorBackHandlerRef.current && editorBackHandlerRef.current()) {
        return true;
      }
      setRoute({ view: 'home' });
      if (isMobileUi) {
        setMobileTab(lastEditorReturnTabRef.current);
      }
      return true;
    }
    if (route.view === 'editor-picker') {
      setRoute({ view: 'home' });
      if (isMobileUi) setMobileTab('files');
      return true;
    }
    if (isMobileUi && mobileTab !== 'files') {
      setMobileTab('files');
      return true;
    }
    return false;
  }, [
    showReferralModal,
    setShowReferralModal,
    showAdminPin,
    showAdminDashboard,
    showOnboarding,
    saveAsPrompt,
    nativeSavedFile,
    downloadModal.open,
    route.view,
    isMobileUi,
    mobileTab,
  ]);

  useEffect(() => {
    const label =
      isAdminRoute || showAdminDashboard
        ? 'Admin Dashboard'
        : route.view === 'editor' || route.view === 'editor-picker'
          ? 'PDF Editor'
          : 'Gear95 Home';
    setTrackerContext({ toolName: label });
  }, [route, isAdminRoute, showAdminDashboard]);

  useEffect(() => {
    if (!isNative) return;
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    let active = true;

    CapApp.addListener('backButton', () => {
      const handled = handleGoBack();
      if (!handled) {
        CapApp.exitApp();
      }
    }).then((handle) => {
      if (active) listenerHandle = handle;
      else handle.remove();
    });

    return () => {
      active = false;
      listenerHandle?.remove();
    };
  }, [isNative, handleGoBack]);

  return (
    <>
      {publicLegalPage ? (
        <LegalPoliciesModal
          fullPage
          activePage={publicLegalPage}
          onSelectPage={(page) => {
            setPublicLegalPage(page);
            const target = LEGAL_POLICY_LINKS.find((l) => l.id === page);
            if (target) {
              try {
                window.history.pushState({}, '', target.path);
              } catch {
                // ignore
              }
            }
          }}
          onClose={() => {
            setPublicLegalPage(null);
            try {
              window.history.replaceState({}, '', '/');
            } catch {
              // ignore
            }
          }}
        />
      ) : authLoading && (isAdminRoute || showAdminDashboard) ? (
        <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 text-slate-700 dark:bg-[#0F172A] dark:text-slate-200">
          <Loader2 className="h-9 w-9 animate-spin text-[#2563EB]" />
          <p className="mt-3 text-sm font-semibold">Loading Gear95...</p>
        </div>
      ) : (isAdminRoute || showAdminDashboard) && isAdminOwner ? (
        adminVerified || showAdminDashboard ? (
          <Suspense fallback={<LazyFallback />}>
            <AdminDashboardView verified={adminVerified} onBack={exitAdmin} />
          </Suspense>
        ) : (
          <AdminRouteGate
            isAdminOwner={isAdminOwner}
            onUnlockSuccess={() => {
              setAdminVerified(true);
              setShowAdminDashboard(true);
            }}
            onExitToHome={exitAdmin}
          />
        )
      ) : route.view === 'editor' ? (
        <GlobalErrorBoundary
          activeToolName="PDF Editor"
          onReturnHome={() => setRoute({ view: 'home' })}
        >
          <Suspense fallback={<LazyFallback />}>
            <PdfEditorWorkspace
              pdfBytes={route.pdfBytes}
              fileName={route.fileName}
              initialTab={route.initialTab}
              initialMode={route.initialMode}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              onExit={() => {
                setRoute({ view: 'home' });
                if (isMobileUi) setMobileTab(lastEditorReturnTabRef.current);
              }}
              registerBackHandler={(fn) => {
                editorBackHandlerRef.current = fn;
              }}
            />
          </Suspense>
        </GlobalErrorBoundary>
      ) : (
        <div className="flex min-h-screen flex-col bg-white text-slate-900 dark:bg-[#0F172A] dark:text-slate-100">
          {siteAnnouncement.visible === true && siteAnnouncement.text.trim().length > 0 && (
            <div
              role="region"
              aria-label="Global Announcement"
              className={`relative z-50 w-full px-4 py-2 text-center text-xs font-semibold text-white shadow-xs ${
                siteAnnouncement.color === 'emerald'
                  ? 'bg-emerald-600'
                  : siteAnnouncement.color === 'amber'
                    ? 'bg-amber-600'
                    : siteAnnouncement.color === 'rose'
                      ? 'bg-rose-600'
                      : 'bg-[#2563EB]'
              }`}
            >
              <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-2">
                {siteAnnouncement.badge && (
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                    {siteAnnouncement.badge}
                  </span>
                )}
                <span className="leading-snug">{siteAnnouncement.text}</span>
              </div>
            </div>
          )}

          {!isMobileUi && (
            <Navbar
              darkMode={darkMode}
              onToggleDarkMode={() => {
                hapticTap('light');
                setDarkMode((d) => !d);
              }}
              onGoHome={() => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                setRoute({ view: 'home' });
              }}
              onEditPdf={openEditPdfFlow}
              onOpenDownloadModal={(focus = null) => setDownloadModal({ open: true, focus })}
              isNative={false}
              onOpenAdmin={openAdminIfOwner}
            />
          )}

          {/* Smart App Banner exclusively on Mobile Web Browsers */}
          {isMobileBrowser && !dismissedAppBanner && (
            <div
              role="region"
              aria-label="Download Gear95 Android App"
              className="border-b border-blue-200/80 bg-gradient-to-r from-blue-50 via-white to-indigo-50 px-3 py-2.5 shadow-xs dark:border-blue-900/60 dark:from-slate-900 dark:via-[#0F172A] dark:to-blue-950/40"
            >
              <div className="mx-auto flex max-w-4xl items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Gear95Mark className="h-10 w-10 shrink-0 rounded-xl shadow-xs" />
                  <div className="min-w-0">
                    <div className="truncate font-display text-xs font-extrabold text-slate-900 dark:text-white">
                      Gear95 Android App (APK)
                    </div>
                    <div className="line-clamp-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Fast offline PDF Editor on Android
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <a
                    {...getDownloadAnchorProps(APP_DOWNLOADS.android)}
                    aria-label="Download Gear95 Android App (APK)"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-indigo-600 px-3 py-2 text-[11px] font-extrabold text-white shadow-xs active:scale-95"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download APK</span>
                  </a>
                  <button
                    type="button"
                    aria-label="Dismiss app banner"
                    onClick={() => setDismissedAppBanner(true)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="flex-1">
            {route.view === 'home' && isMobileUi && (
              <Suspense fallback={<LazyFallback />}>
                <NativeMobileAppView
                  activeTab={mobileTab}
                  darkMode={darkMode}
                  onToggleDarkMode={() => {
                    hapticTap('light');
                    setDarkMode((d) => !d);
                  }}
                  onOpenPdfFile={(file) => openFileInEditor(file, 'edit', 'edit-text')}
                  onOpenPdfBytesInEditor={openBytesInEditor}
                  onTrySamplePdf={() => openSampleInEditor('edit', 'edit-text')}
                  onReplayOnboarding={() => setShowOnboarding(true)}
                  onOpenAdmin={openAdminIfOwner}
                />
              </Suspense>
            )}

            {route.view === 'home' && !isMobileUi && (
              <LandingPage
                onOpenPdfInEditor={(file) => openFileInEditor(file, 'edit', 'edit-text')}
                onOpenPdfBytesInEditor={openBytesInEditor}
                onTrySamplePdf={() => openSampleInEditor('edit', 'edit-text')}
                onOpenDownloadModal={(focus = null) => setDownloadModal({ open: true, focus })}
                isMobileBrowser={isMobileBrowser}
              />
            )}

            {route.view === 'editor-picker' && (
              <main
                className={`mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 ${
                  isMobileUi ? 'pb-28' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setRoute({ view: 'home' });
                    if (isMobileUi) setMobileTab('files');
                  }}
                  className="mb-6 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back Home</span>
                </button>

                <div className="text-center">
                  <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
                    Open PDF in Editor
                  </h1>
                  <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-400">
                    Edit text inline seamlessly, add signatures &amp; images, unlock password PDFs, and export crisp 300-DPI files.
                  </p>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPickerDragging(true);
                  }}
                  onDragLeave={() => setPickerDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setPickerDragging(false);
                    if (!requireAuthForAction()) return;
                    const f = e.dataTransfer.files?.[0];
                    if (f) openFileInEditor(f, 'edit', 'edit-text');
                  }}
                  onClick={() => {
                    if (!requireAuthForAction()) return;
                    pickerInputRef.current?.click();
                  }}
                  className={`mt-8 cursor-pointer rounded-3xl border-2 border-dashed p-12 text-center transition-all ${
                    pickerDragging
                      ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/40'
                      : 'border-blue-300 bg-slate-50/70 hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900/80'
                  }`}
                >
                  <input
                    ref={pickerInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) openFileInEditor(f, 'edit', 'edit-text');
                      e.target.value = '';
                    }}
                  />
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-lg shadow-blue-600/25">
                    <FileUp className="h-7 w-7" />
                  </div>
                  <span className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-3 text-sm font-bold text-white shadow">
                    Select PDF File to Edit
                  </span>
                  <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                    or drag &amp; drop a PDF here • opens directly in the Gear95 Editor
                  </p>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openSampleInEditor('edit', 'edit-text');
                    }}
                    className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-blue-600 shadow-xs hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Try Sample PDF</span>
                  </button>
                </div>

                <div className="mt-5 flex items-center justify-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="h-4 w-4" />
                  <span>100% Client-Side • Zero Uploads</span>
                </div>
              </main>
            )}
          </div>

          {!isMobileUi && (
            <Footer
              onGoHome={() => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                setRoute({ view: 'home' });
              }}
              onEditPdf={openEditPdfFlow}
              onOpenAdmin={openAdminIfOwner}
            />
          )}

          {isMobileUi && (
            <MobileBottomNav activeTab={mobileTab} onSelectTab={handleMobileTabChange} />
          )}

          {!isNative && downloadModal.open && (
            <DownloadAppsModal
              initialFocus={downloadModal.focus}
              onClose={() => setDownloadModal({ open: false, focus: null })}
            />
          )}
        </div>
      )}

      {saveAsPrompt && (
        <SaveAsModal
          suggestedName={saveAsPrompt.suggestedName}
          onConfirm={(finalName) => {
            saveAsPrompt.resolve(finalName);
            setSaveAsPrompt(null);
          }}
          onCancel={() => {
            saveAsPrompt.resolve(null);
            setSaveAsPrompt(null);
          }}
        />
      )}

      {nativeSavedFile && (
        <NativeSaveModal
          fileInfo={nativeSavedFile}
          onClose={() => setNativeSavedFile(null)}
        />
      )}

      {showOnboarding && !showAdminDashboard && (
        <OnboardingTourModal onComplete={completeOnboarding} />
      )}

      {isLocked && !showAdminDashboard && (
        <BiometricLockScreen onUnlocked={() => setIsLocked(false)} />
      )}

      <AuthModal />

      {completingGoogleAuth && (
        <div className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-slate-950/75 p-6 text-center backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#2563EB]" />
            <p className="mt-3 text-base font-bold text-slate-900 dark:text-white">
              Completing Google Sign-In...
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Setting up your Gear95 account and free trials.
            </p>
          </div>
        </div>
      )}

      {showUpgradeModal && <UpgradeProModal onClose={() => setShowUpgradeModal(false)} />}

      {showReferralModal && <ReferralModal onClose={() => setShowReferralModal(false)} />}

      {showLogoutConfirm && (
        <LogoutConfirmModal
          userEmail={user?.email}
          onCancel={() => setShowLogoutConfirm(false)}
          onConfirm={async () => {
            setShowLogoutConfirm(false);
            await signOutUser();
          }}
        />
      )}

      {sessionKickedReason && (
        <SessionKickedModal
          reason={sessionKickedReason}
          onDismiss={clearSessionKickedReason}
        />
      )}

      {showAdminPin && isAdminOwner && (
        <AdminPinModal
          onSuccess={() => {
            setShowAdminPin(false);
            setAdminVerified(true);
            setShowAdminDashboard(true);
          }}
          onClose={() => setShowAdminPin(false)}
        />
      )}
    </>
  );
}

export default App;
