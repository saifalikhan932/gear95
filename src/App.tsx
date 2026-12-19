import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, FileUp, Loader2, ShieldCheck, Wand2 } from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { Footer } from './components/SeoSections';
import { PdfEditorWorkspace } from './components/PdfEditorWorkspace';
import { ToolWorkspace } from './components/ToolWorkspace';
import { DocumentScannerView } from './components/DocumentScannerView';
import { OcrToolView } from './components/OcrToolView';
import { IdCardPrintToolView } from './components/IdCardPrintToolView';
import { ExamResizerToolView } from './components/ExamResizerToolView';
import { ExamDopPhotoView } from './components/tools/ExamDopPhotoView';
import { PassportPhotoSheetView } from './components/tools/PassportPhotoSheetView';
import { QuestionPaperCertView } from './components/tools/QuestionPaperCertView';
import { BookletIndexView } from './components/tools/BookletIndexView';
import { ShopInvoiceBillView } from './components/tools/ShopInvoiceBillView';
import { VisitingCardQrPosterView } from './components/tools/VisitingCardQrPosterView';
import { GovCardA4SaverView } from './components/tools/GovCardA4SaverView';
import { EmiByajSalaryView } from './components/tools/EmiByajSalaryView';
import { FeeReceiptStudentIdView } from './components/tools/FeeReceiptStudentIdView';
import { BatchWatermarkStampView } from './components/tools/BatchWatermarkStampView';
import { ResumeBiodataView } from './components/tools/ResumeBiodataView';
import { LetterApplicationView } from './components/tools/LetterApplicationView';
import { HraRentReceiptView } from './components/tools/HraRentReceiptView';
import { VehicleSaleAgreementView } from './components/tools/VehicleSaleAgreementView';
import { DocumentRestorerView } from './components/tools/DocumentRestorerView';
import { ReferralModal } from './components/ReferralModal';
import { DownloadAppsModal } from './components/DownloadAppsModal';
import { NativeSaveModal } from './components/NativeSaveModal';
import { SaveAsModal } from './components/SaveAsModal';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { OnboardingTourModal } from './components/OnboardingTourModal';
import { MobileBottomNav, type MobileTab } from './components/MobileBottomNav';
import { MobileAboutView } from './components/MobileAboutView';
import { AuthModal } from './components/AuthModal';
import { SessionKickedModal } from './components/SessionKickedModal';
import { UpgradeProModal } from './components/UpgradeProModal';
import { AdminPinModal, AdminRouteGate } from './components/AdminPinModal';
import { AdminDashboardView } from './components/AdminDashboardView';
import {
  LEGAL_POLICY_LINKS,
  LegalPoliciesModal,
  resolveLegalPath,
  type LegalPolicyPage,
} from './components/LegalPoliciesModal';
import { useAuth } from './contexts/AuthContext';
import { ADMIN_OWNER_EMAIL, auth } from './lib/firebase';
import { ToolIcon } from './components/ToolIcon';
import { AdSlot } from './components/AdSlot';
import { getToolById } from './data/tools';
import { createSamplePdf } from './utils/pdfWorker';
import { hapticTap } from './utils/haptics';
import { isBiometricLockEnabled } from './utils/biometricLock';
import {
  isNativeAndroid,
  isNativeApp,
  registerSaveAsHandler,
  subscribeNativeFileSaved,
  type NativeSavedFileInfo,
} from './utils/nativeFile';
import type { EditorTab, EditorToolMode, ToolId } from './types/pdf';
import type { DownloadPlatformId } from './config/downloads';

const ONBOARDING_KEY = 'gear95-onboarding-done-v1';

function isAdminPath(pathname: string): boolean {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  return clean === '/admin';
}

type AppRoute =
  | { view: 'home' }
  | { view: 'scanner' }
  | { view: 'ocr' }
  | { view: 'custom-tool'; toolId: ToolId }
  | { view: 'tool'; toolId: ToolId }
  | {
      view: 'editor-picker';
      toolId: ToolId;
      initialTab: EditorTab;
      initialMode: EditorToolMode;
    }
  | {
      view: 'editor';
      pdfBytes: Uint8Array;
      fileName: string;
      initialTab: EditorTab;
      initialMode: EditorToolMode;
    };

const CUSTOM_TOOL_IDS = new Set<ToolId>([
  'id-card-print',
  'exam-resizer',
  'exam-dop-photo',
  'passport-photo-sheet',
  'question-paper-cert',
  'handwriting-to-text',
  'booklet-index-maker',
  'shop-invoice-bill',
  'visiting-card-qr',
  'gov-card-a4-print',
  'emi-byaj-salary',
  'fee-receipt-student-id',
  'batch-watermark-stamp',
  'resume-biodata-maker',
  'letter-application-maker',
  'hra-rent-receipt',
  'vehicle-sale-agreement',
  'document-restorer',
]);

export function App() {
  const isNative = isNativeApp();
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
  const [mobileTab, setMobileTab] = useState<MobileTab>('home');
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
    if (!isAdminOwner && (showAdminPin || showAdminDashboard || adminVerified)) {
      setShowAdminPin(false);
      setShowAdminDashboard(false);
      setAdminVerified(false);
    }
  }, [authLoading, isAdminOwner, showAdminPin, showAdminDashboard, adminVerified]);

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
  const lastEditorReturnTabRef = useRef<MobileTab>('home');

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

  // Configure Native Status Bar & Splash Screen on startup (Android & iOS)
  useEffect(() => {
    if (!isNativeApp()) return;
    if (isNativeAndroid()) {
      StatusBar.setBackgroundColor({ color: '#2563EB' }).catch(() => undefined);
    }
    StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
    SplashScreen.hide().catch(() => undefined);
  }, []);

  // Re-lock when app goes to background if Biometric Lock is enabled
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

  // Register native Save As prompt handler + file saved notification modal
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

  const handleSelectTool = (toolId: ToolId) => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (toolId === 'scan-pdf') {
      lastEditorReturnTabRef.current = mobileTab;
      setRoute({ view: 'scanner' });
      return;
    }
    if (toolId === 'ocr-pdf') {
      lastEditorReturnTabRef.current = mobileTab;
      setRoute({ view: 'ocr' });
      return;
    }
    if (CUSTOM_TOOL_IDS.has(toolId)) {
      lastEditorReturnTabRef.current = mobileTab;
      setRoute({ view: 'custom-tool', toolId });
      return;
    }
    const tool = getToolById(toolId);
    if (tool.opensEditor) {
      lastEditorReturnTabRef.current = mobileTab;
      setRoute({
        view: 'editor-picker',
        toolId,
        initialTab: tool.initialEditorTab || 'edit',
        initialMode: tool.initialEditorMode || 'edit-text',
      });
    } else {
      setRoute({ view: 'tool', toolId });
    }
  };

  const handleMobileTabChange = (tab: MobileTab) => {
    hapticTap('light');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setMobileTab(tab);
    if (tab === 'editor') {
      lastEditorReturnTabRef.current = 'home';
      setRoute({
        view: 'editor-picker',
        toolId: 'edit-pdf',
        initialTab: 'edit',
        initialMode: 'edit-text',
      });
    } else {
      setRoute({ view: 'home' });
    }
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
      if (isNative) {
        setMobileTab(
          lastEditorReturnTabRef.current === 'editor' ? 'home' : lastEditorReturnTabRef.current
        );
      }
      return true;
    }
    if (
      route.view === 'scanner' ||
      route.view === 'ocr' ||
      route.view === 'custom-tool'
    ) {
      setRoute({ view: 'home' });
      if (isNative) {
        setMobileTab(
          lastEditorReturnTabRef.current === 'editor' ? 'home' : lastEditorReturnTabRef.current
        );
      }
      return true;
    }
    if (route.view === 'tool') {
      setRoute({ view: 'home' });
      if (isNative) setMobileTab('tools');
      return true;
    }
    if (route.view === 'editor-picker') {
      setRoute({ view: 'home' });
      if (isNative) setMobileTab('home');
      return true;
    }
    if (isNative && mobileTab !== 'home') {
      setMobileTab('home');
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
    isNative,
    mobileTab,
  ]);

  // Android hardware back button handling via @capacitor/app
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
      ) : isAdminRoute || showAdminDashboard ? (
        isAdminOwner && (adminVerified || showAdminDashboard) ? (
          <AdminDashboardView verified={adminVerified} onBack={exitAdmin} />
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
        <PdfEditorWorkspace
          pdfBytes={route.pdfBytes}
          fileName={route.fileName}
          initialTab={route.initialTab}
          initialMode={route.initialMode}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onExit={() => {
            setRoute({ view: 'home' });
            if (isNative && mobileTab === 'editor') setMobileTab('home');
          }}
          registerBackHandler={(fn) => {
            editorBackHandlerRef.current = fn;
          }}
        />
      ) : (
        <div className="flex min-h-screen flex-col bg-white text-slate-900 transition-colors dark:bg-[#0F172A] dark:text-slate-100">
          <Navbar
            darkMode={darkMode}
            onToggleDarkMode={() => {
              hapticTap('light');
              setDarkMode((d) => !d);
            }}
            onGoHome={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              setRoute({ view: 'home' });
              if (isNative) setMobileTab('home');
            }}
            onSelectTool={handleSelectTool}
            onOpenDownloadModal={(focus = null) => setDownloadModal({ open: true, focus })}
            isNative={isNative}
            onOpenAdmin={openAdminIfOwner}
          />

          <div className="flex-1">
            {route.view === 'home' && isNative && mobileTab === 'about' && (
              <MobileAboutView
                darkMode={darkMode}
                onToggleDarkMode={() => {
                  hapticTap('light');
                  setDarkMode((d) => !d);
                }}
                onReplayOnboarding={() => setShowOnboarding(true)}
                onOpenAdmin={openAdminIfOwner}
              />
            )}

            {route.view === 'home' && (!isNative || mobileTab === 'home' || mobileTab === 'tools') && (
              <LandingPage
                onOpenPdfInEditor={(file) => openFileInEditor(file, 'edit', 'edit-text')}
                onOpenPdfBytesInEditor={openBytesInEditor}
                onTrySamplePdf={() => openSampleInEditor('edit', 'edit-text')}
                onSelectTool={handleSelectTool}
                onOpenDownloadModal={(focus = null) => setDownloadModal({ open: true, focus })}
                isNative={isNative}
                mobileTab={mobileTab === 'tools' ? 'tools' : 'home'}
                onGoToToolsTab={() => handleMobileTabChange('tools')}
              />
            )}

            {route.view === 'scanner' && (
              <DocumentScannerView
                onBack={() => {
                  setRoute({ view: 'home' });
                  if (isNative) {
                    setMobileTab(
                      lastEditorReturnTabRef.current === 'editor'
                        ? 'home'
                        : lastEditorReturnTabRef.current
                    );
                  }
                }}
                onOpenInEditor={openBytesInEditor}
              />
            )}

            {route.view === 'ocr' && (
              <OcrToolView
                onBack={() => {
                  setRoute({ view: 'home' });
                  if (isNative) {
                    setMobileTab(
                      lastEditorReturnTabRef.current === 'editor'
                        ? 'home'
                        : lastEditorReturnTabRef.current
                    );
                  }
                }}
                onOpenInEditor={openBytesInEditor}
              />
            )}

            {route.view === 'custom-tool' && (() => {
              const handleCustomBack = () => {
                setRoute({ view: 'home' });
                if (isNative) {
                  setMobileTab(
                    lastEditorReturnTabRef.current === 'editor'
                      ? 'home'
                      : lastEditorReturnTabRef.current
                  );
                }
              };
              switch (route.toolId) {
                case 'id-card-print':
                  return <IdCardPrintToolView onBack={handleCustomBack} />;
                case 'exam-resizer':
                  return <ExamResizerToolView onBack={handleCustomBack} />;
                case 'exam-dop-photo':
                  return <ExamDopPhotoView onBack={handleCustomBack} />;
                case 'passport-photo-sheet':
                  return <PassportPhotoSheetView onBack={handleCustomBack} />;
                case 'question-paper-cert':
                  return <QuestionPaperCertView onBack={handleCustomBack} />;
                case 'handwriting-to-text':
                  return (
                    <OcrToolView
                      handwritingMode
                      onBack={handleCustomBack}
                      onOpenInEditor={openBytesInEditor}
                    />
                  );
                case 'booklet-index-maker':
                  return <BookletIndexView onBack={handleCustomBack} />;
                case 'shop-invoice-bill':
                  return <ShopInvoiceBillView onBack={handleCustomBack} />;
                case 'visiting-card-qr':
                  return <VisitingCardQrPosterView onBack={handleCustomBack} />;
                case 'gov-card-a4-print':
                  return <GovCardA4SaverView onBack={handleCustomBack} />;
                case 'emi-byaj-salary':
                  return <EmiByajSalaryView onBack={handleCustomBack} />;
                case 'fee-receipt-student-id':
                  return <FeeReceiptStudentIdView onBack={handleCustomBack} />;
                case 'batch-watermark-stamp':
                  return <BatchWatermarkStampView onBack={handleCustomBack} />;
                case 'resume-biodata-maker':
                  return <ResumeBiodataView onBack={handleCustomBack} />;
                case 'letter-application-maker':
                  return <LetterApplicationView onBack={handleCustomBack} />;
                case 'hra-rent-receipt':
                  return <HraRentReceiptView onBack={handleCustomBack} />;
                case 'vehicle-sale-agreement':
                  return <VehicleSaleAgreementView onBack={handleCustomBack} />;
                case 'document-restorer':
                  return <DocumentRestorerView onBack={handleCustomBack} />;
                default:
                  return null;
              }
            })()}

            {route.view === 'tool' && (
              <ToolWorkspace
                tool={getToolById(route.toolId)}
                onBack={() => {
                  setRoute({ view: 'home' });
                  if (isNative) setMobileTab('tools');
                }}
                onOpenInEditor={openBytesInEditor}
              />
            )}

            {route.view === 'editor-picker' && (() => {
              const tool = getToolById(route.toolId);
              return (
                <main className={`mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 ${isNative ? 'pb-24' : ''}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setRoute({ view: 'home' });
                      if (isNative) setMobileTab('home');
                    }}
                    className="mb-6 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>{isNative ? 'Back' : 'All PDF Tools'}</span>
                  </button>

                  <div className="text-center">
                    <div
                      className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl ${tool.accentBg} ${tool.accentText}`}
                    >
                      <ToolIcon name={tool.iconName} className="h-7 w-7" />
                    </div>
                    <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
                      {tool.name}
                    </h1>
                    <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-400">
                      {tool.shortDesc}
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
                      if (f) openFileInEditor(f, route.initialTab, route.initialMode);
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
                        if (f) openFileInEditor(f, route.initialTab, route.initialMode);
                        e.target.value = '';
                      }}
                    />
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-lg shadow-blue-600/25">
                      <FileUp className="h-7 w-7" />
                    </div>
                    <span className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-3 text-sm font-bold text-white shadow">
                      Select PDF File to {tool.name}
                    </span>
                    <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                      or drag &amp; drop a PDF here • opens directly in the Gear95 Editor
                    </p>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openSampleInEditor(route.initialTab, route.initialMode);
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

                  {!isNative && <AdSlot variant="bottom" className="mt-10" />}
                </main>
              );
            })()}
          </div>

          {!isNative && (
            <Footer
              onGoHome={() => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                setRoute({ view: 'home' });
              }}
              onOpenAdmin={openAdminIfOwner}
            />
          )}

          {/* Prominent "Scan Document" Floating Action Button on Mobile */}
          {isNative && route.view === 'home' && (mobileTab === 'home' || mobileTab === 'tools') && (
            <button
              type="button"
              onClick={() => {
                hapticTap('medium');
                handleSelectTool('scan-pdf');
              }}
              aria-label="Scan Document"
              className="fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-5 py-3.5 text-sm font-bold text-white shadow-xl shadow-blue-600/35 transition-transform active:scale-95"
            >
              <Camera className="h-5 w-5" />
              <span>Scan Document</span>
            </button>
          )}

          {isNative && (
            <MobileBottomNav
              activeTab={
                route.view === 'tool' ||
                route.view === 'scanner' ||
                route.view === 'ocr' ||
                route.view === 'custom-tool'
                  ? 'tools'
                  : mobileTab
              }
              onSelectTab={handleMobileTabChange}
            />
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
