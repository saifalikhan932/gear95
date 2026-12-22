import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Download, FileUp, Loader2, ShieldCheck, Wand2, X } from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Gear95Mark } from './components/BrandLogo';
import { Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { Footer } from './components/SeoSections';
import { RecentFilesPanel } from './components/RecentFilesPanel';

const PdfEditorWorkspace = lazy(() =>
  import('./components/PdfEditorWorkspace').then((m) => ({ default: m.PdfEditorWorkspace }))
);
const ToolWorkspace = lazy(() =>
  import('./components/ToolWorkspace').then((m) => ({ default: m.ToolWorkspace }))
);
const DocumentScannerView = lazy(() =>
  import('./components/DocumentScannerView').then((m) => ({ default: m.DocumentScannerView }))
);
const OcrToolView = lazy(() =>
  import('./components/OcrToolView').then((m) => ({ default: m.OcrToolView }))
);
const ExamResizerToolView = lazy(() =>
  import('./components/ExamResizerToolView').then((m) => ({ default: m.ExamResizerToolView }))
);
const ExamDopPhotoView = lazy(() =>
  import('./components/tools/ExamDopPhotoView').then((m) => ({ default: m.ExamDopPhotoView }))
);
const PassportPhotoSheetView = lazy(() =>
  import('./components/tools/PassportPhotoSheetView').then((m) => ({
    default: m.PassportPhotoSheetView,
  }))
);
const QuestionPaperCertView = lazy(() =>
  import('./components/tools/QuestionPaperCertView').then((m) => ({
    default: m.QuestionPaperCertView,
  }))
);
const PocketCheatPracticalView = lazy(() =>
  import('./components/tools/PocketCheatPracticalView').then((m) => ({
    default: m.PocketCheatPracticalView,
  }))
);
const BookletIndexView = lazy(() =>
  import('./components/tools/BookletIndexView').then((m) => ({ default: m.BookletIndexView }))
);
const MpesbVyapamView = lazy(() =>
  import('./components/tools/MpesbVyapamView').then((m) => ({ default: m.MpesbVyapamView }))
);
const EdistrictBundleView = lazy(() =>
  import('./components/tools/EdistrictBundleView').then((m) => ({ default: m.EdistrictBundleView }))
);
const SamagraRationView = lazy(() =>
  import('./components/tools/SamagraRationView').then((m) => ({ default: m.SamagraRationView }))
);
const MaskedAadhaarView = lazy(() =>
  import('./components/tools/MaskedAadhaarView').then((m) => ({ default: m.MaskedAadhaarView }))
);
const BankDbtKycView = lazy(() =>
  import('./components/tools/BankDbtKycView').then((m) => ({ default: m.BankDbtKycView }))
);
const ShopInvoiceBillView = lazy(() =>
  import('./components/tools/ShopInvoiceBillView').then((m) => ({ default: m.ShopInvoiceBillView }))
);
const VisitingCardQrPosterView = lazy(() =>
  import('./components/tools/VisitingCardQrPosterView').then((m) => ({
    default: m.VisitingCardQrPosterView,
  }))
);
const GovCardA4SaverView = lazy(() =>
  import('./components/tools/GovCardA4SaverView').then((m) => ({ default: m.GovCardA4SaverView }))
);
const EmiByajSalaryView = lazy(() =>
  import('./components/tools/EmiByajSalaryView').then((m) => ({ default: m.EmiByajSalaryView }))
);
const FeeReceiptStudentIdView = lazy(() =>
  import('./components/tools/FeeReceiptStudentIdView').then((m) => ({
    default: m.FeeReceiptStudentIdView,
  }))
);
const ThermalDuplexView = lazy(() =>
  import('./components/tools/ThermalDuplexView').then((m) => ({ default: m.ThermalDuplexView }))
);
const EcommerceLabelView = lazy(() =>
  import('./components/tools/EcommerceLabelView').then((m) => ({ default: m.EcommerceLabelView }))
);
const ChequeDdAlignerView = lazy(() =>
  import('./components/tools/ChequeDdAlignerView').then((m) => ({ default: m.ChequeDdAlignerView }))
);
const BulkPhotoGridView = lazy(() =>
  import('./components/tools/BulkPhotoGridView').then((m) => ({ default: m.BulkPhotoGridView }))
);
const BatchWatermarkStampView = lazy(() =>
  import('./components/tools/BatchWatermarkStampView').then((m) => ({
    default: m.BatchWatermarkStampView,
  }))
);
const ResumeBiodataView = lazy(() =>
  import('./components/tools/ResumeBiodataView').then((m) => ({ default: m.ResumeBiodataView }))
);
const LetterApplicationView = lazy(() =>
  import('./components/tools/LetterApplicationView').then((m) => ({
    default: m.LetterApplicationView,
  }))
);
const HraRentReceiptView = lazy(() =>
  import('./components/tools/HraRentReceiptView').then((m) => ({ default: m.HraRentReceiptView }))
);
const VehicleSaleAgreementView = lazy(() =>
  import('./components/tools/VehicleSaleAgreementView').then((m) => ({
    default: m.VehicleSaleAgreementView,
  }))
);
const DocumentRestorerView = lazy(() =>
  import('./components/tools/DocumentRestorerView').then((m) => ({
    default: m.DocumentRestorerView,
  }))
);
const NameMismatchAffidavitView = lazy(() =>
  import('./components/tools/NameMismatchAffidavitView').then((m) => ({
    default: m.NameMismatchAffidavitView,
  }))
);
const LandlordNocView = lazy(() =>
  import('./components/tools/LandlordNocView').then((m) => ({ default: m.LandlordNocView }))
);
const MunicipalVitalView = lazy(() =>
  import('./components/tools/MunicipalVitalView').then((m) => ({ default: m.MunicipalVitalView }))
);
const FamilyDocCardView = lazy(() =>
  import('./components/tools/FamilyDocCardView').then((m) => ({ default: m.FamilyDocCardView }))
);
const PhotoBgRemoverView = lazy(() =>
  import('./components/tools/PhotoBgRemoverView').then((m) => ({
    default: m.PhotoBgRemoverView,
  }))
);
const WordDocxEditorView = lazy(() =>
  import('./components/tools/WordDocxEditorView').then((m) => ({ default: m.WordDocxEditorView }))
);
const ExcelSheetEditorView = lazy(() =>
  import('./components/tools/ExcelSheetEditorView').then((m) => ({ default: m.ExcelSheetEditorView }))
);
const PptxSlideEditorView = lazy(() =>
  import('./components/tools/PptxSlideEditorView').then((m) => ({ default: m.PptxSlideEditorView }))
);
const AttendancePredictorView = lazy(() =>
  import('./components/tools/AttendancePredictorView').then((m) => ({
    default: m.AttendancePredictorView,
  }))
);
const CgpaTimetableView = lazy(() =>
  import('./components/tools/CgpaTimetableView').then((m) => ({ default: m.CgpaTimetableView }))
);
const ProfitQuotationView = lazy(() =>
  import('./components/tools/ProfitQuotationView').then((m) => ({
    default: m.ProfitQuotationView,
  }))
);
const ExcelDataChartsView = lazy(() =>
  import('./components/tools/ExcelDataChartsView').then((m) => ({
    default: m.ExcelDataChartsView,
  }))
);
const QrBarcodeStudioView = lazy(() =>
  import('./components/tools/QrBarcodeStudioView').then((m) => ({
    default: m.QrBarcodeStudioView,
  }))
);
const PrivacyBlurExifView = lazy(() =>
  import('./components/tools/PrivacyBlurExifView').then((m) => ({
    default: m.PrivacyBlurExifView,
  }))
);
const CollageInviteThumbnailView = lazy(() =>
  import('./components/tools/CollageInviteThumbnailView').then((m) => ({
    default: m.CollageInviteThumbnailView,
  }))
);
const TextDiffCheckerView = lazy(() =>
  import('./components/tools/TextDiffCheckerView').then((m) => ({
    default: m.TextDiffCheckerView,
  }))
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
import { MobileAboutView } from './components/MobileAboutView';
import { AuthModal } from './components/AuthModal';
import { SessionKickedModal } from './components/SessionKickedModal';
import { UpgradeProModal } from './components/UpgradeProModal';
import { AdminPinModal, AdminRouteGate } from './components/AdminPinModal';

const LazyFallback = () => (
  <div className="flex min-h-[45vh] flex-col items-center justify-center gap-2 text-slate-600">
    <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
    <span className="text-xs font-bold">Loading tool cleanly...</span>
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
import { ToolIcon } from './components/ToolIcon';
import { getToolById } from './data/tools';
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
import type { EditorTab, EditorToolMode, ToolId } from './types/pdf';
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
  'pocket-cheat-practical',
  'handwriting-to-text',
  'booklet-index-maker',
  'mpesb-vyapam-template',
  'edistrict-bundle-formatter',
  'samagra-ration-card',
  'masked-aadhaar-pan',
  'bank-kyc-dbt-form',
  'shop-invoice-bill',
  'visiting-card-qr',
  'gov-card-a4-print',
  'emi-byaj-salary',
  'fee-receipt-student-id',
  'thermal-duplex-helper',
  'ecommerce-label-cropper',
  'cheque-dd-aligner',
  'bulk-photo-grid-a4',
  'batch-watermark-stamp',
  'resume-biodata-maker',
  'letter-application-maker',
  'hra-rent-receipt',
  'vehicle-sale-agreement',
  'document-restorer',
  'name-mismatch-affidavit',
  'landlord-noc-pack',
  'municipal-vital-pack',
  'family-doc-card',
  'photo-bg-remover',
  'word-docx-editor',
  'excel-xlsx-editor',
  'pptx-slide-editor',
  'attendance-predictor',
  'cgpa-timetable',
  'profit-quotation',
  'excel-data-charts',
  'qr-barcode-studio',
  'privacy-blur-exif',
  'collage-invite-thumb',
  'text-diff-checker',
]);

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
    if (
      route.view === 'scanner' ||
      route.view === 'ocr' ||
      route.view === 'custom-tool'
    ) {
      setRoute({ view: 'home' });
      if (isMobileUi) {
        setMobileTab(lastEditorReturnTabRef.current);
      }
      return true;
    }
    if (route.view === 'tool') {
      setRoute({ view: 'home' });
      if (isMobileUi) setMobileTab('tools');
      return true;
    }
    if (route.view === 'editor-picker') {
      setRoute({ view: 'home' });
      if (isMobileUi) setMobileTab('home');
      return true;
    }
    if (isMobileUi && mobileTab !== 'home') {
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
    isMobileUi,
    mobileTab,
  ]);

  // Update automated error tracker context whenever the active route/tool changes
  useEffect(() => {
    const label =
      isAdminRoute || showAdminDashboard
        ? 'Admin Dashboard'
        : route.view === 'editor'
          ? 'PDF Editor'
          : route.view === 'scanner'
            ? 'Document Scanner'
            : route.view === 'ocr'
              ? 'OCR Tool'
              : route.view === 'custom-tool' || route.view === 'tool'
                ? getToolById(route.toolId).name
                : route.view === 'editor-picker'
                  ? getToolById(route.toolId).name
                  : 'Gear95 Home';
    setTrackerContext({ toolName: label });
  }, [route, isAdminRoute, showAdminDashboard]);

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

          <Navbar
            darkMode={darkMode}
            onToggleDarkMode={() => {
              hapticTap('light');
              setDarkMode((d) => !d);
            }}
            onGoHome={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              setRoute({ view: 'home' });
              if (isMobileUi) setMobileTab('home');
            }}
            onSelectTool={handleSelectTool}
            onOpenDownloadModal={(focus = null) => setDownloadModal({ open: true, focus })}
            isNative={isMobileUi}
            onOpenAdmin={openAdminIfOwner}
          />

          {/* Smart App Banner exclusively on Mobile Web Browsers (!Capacitor.isNativePlatform() && isMobileViewport) */}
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
                      Gear95 Android App
                    </div>
                    <div className="line-clamp-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Faster offline PDF, Word, Excel &amp; MP Online tools
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <a
                    {...getDownloadAnchorProps(APP_DOWNLOADS.android)}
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
            {route.view === 'home' && isMobileUi && mobileTab === 'account' && (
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

            {route.view === 'home' && isMobileUi && mobileTab === 'files' && (
              <section className="mx-auto max-w-4xl space-y-4 px-4 pb-24 pt-4">
                <div className="flex items-center justify-between rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
                  <div>
                    <h1 className="font-display text-lg font-extrabold text-slate-900">
                      Saved Device Files
                    </h1>
                    <p className="text-xs font-medium text-slate-600">
                      All exported PDFs, photos &amp; scans saved in your Downloads folder
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectTool('scan-pdf')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Scan New</span>
                  </button>
                </div>
                <RecentFilesPanel onOpenPdfBytes={openBytesInEditor} />
              </section>
            )}

            {route.view === 'home' && (!isMobileUi || mobileTab === 'home' || mobileTab === 'tools') && (
              <LandingPage
                onOpenPdfInEditor={(file) => openFileInEditor(file, 'edit', 'edit-text')}
                onOpenPdfBytesInEditor={openBytesInEditor}
                onTrySamplePdf={() => openSampleInEditor('edit', 'edit-text')}
                onSelectTool={handleSelectTool}
                onOpenDownloadModal={(focus = null) => setDownloadModal({ open: true, focus })}
                isNative={isMobileUi}
                isMobileBrowser={isMobileBrowser}
                mobileTab={mobileTab === 'tools' ? 'tools' : 'home'}
                onGoToToolsTab={() => handleMobileTabChange('tools')}
                onGoToFilesTab={() => handleMobileTabChange('files')}
              />
            )}

            {route.view === 'scanner' && (
              <Suspense fallback={<LazyFallback />}>
                <DocumentScannerView
                  onBack={() => {
                    setRoute({ view: 'home' });
                    if (isMobileUi) {
                      setMobileTab(lastEditorReturnTabRef.current);
                    }
                  }}
                  onOpenInEditor={openBytesInEditor}
                />
              </Suspense>
            )}

            {route.view === 'ocr' && (
              <Suspense fallback={<LazyFallback />}>
                <OcrToolView
                  onBack={() => {
                    setRoute({ view: 'home' });
                    if (isMobileUi) {
                      setMobileTab(lastEditorReturnTabRef.current);
                    }
                  }}
                  onOpenInEditor={openBytesInEditor}
                />
              </Suspense>
            )}

            {route.view === 'custom-tool' && (() => {
              const handleCustomBack = () => {
                setRoute({ view: 'home' });
                if (isMobileUi) {
                  setMobileTab(lastEditorReturnTabRef.current);
                }
              };
              const renderCustom = () => {
                switch (route.toolId) {
                  case 'id-card-print':
                  case 'gov-card-a4-print':
                    return <GovCardA4SaverView onBack={handleCustomBack} />;
                  case 'exam-resizer':
                    return <ExamResizerToolView onBack={handleCustomBack} />;
                  case 'exam-dop-photo':
                    return <ExamDopPhotoView onBack={handleCustomBack} />;
                  case 'passport-photo-sheet':
                    return <PassportPhotoSheetView onBack={handleCustomBack} />;
                  case 'question-paper-cert':
                    return <QuestionPaperCertView onBack={handleCustomBack} />;
                  case 'pocket-cheat-practical':
                    return <PocketCheatPracticalView onBack={handleCustomBack} />;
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
                  case 'mpesb-vyapam-template':
                    return <MpesbVyapamView onBack={handleCustomBack} />;
                  case 'edistrict-bundle-formatter':
                    return <EdistrictBundleView onBack={handleCustomBack} />;
                  case 'samagra-ration-card':
                    return <SamagraRationView onBack={handleCustomBack} />;
                  case 'masked-aadhaar-pan':
                    return <MaskedAadhaarView onBack={handleCustomBack} />;
                  case 'bank-kyc-dbt-form':
                    return <BankDbtKycView onBack={handleCustomBack} />;
                  case 'shop-invoice-bill':
                    return <ShopInvoiceBillView onBack={handleCustomBack} />;
                  case 'visiting-card-qr':
                    return <VisitingCardQrPosterView onBack={handleCustomBack} />;
                  case 'emi-byaj-salary':
                    return <EmiByajSalaryView onBack={handleCustomBack} />;
                  case 'fee-receipt-student-id':
                    return <FeeReceiptStudentIdView onBack={handleCustomBack} />;
                  case 'thermal-duplex-helper':
                    return <ThermalDuplexView onBack={handleCustomBack} />;
                  case 'ecommerce-label-cropper':
                    return <EcommerceLabelView onBack={handleCustomBack} />;
                  case 'cheque-dd-aligner':
                    return <ChequeDdAlignerView onBack={handleCustomBack} />;
                  case 'bulk-photo-grid-a4':
                    return <BulkPhotoGridView onBack={handleCustomBack} />;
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
                  case 'name-mismatch-affidavit':
                    return <NameMismatchAffidavitView onBack={handleCustomBack} />;
                  case 'landlord-noc-pack':
                    return <LandlordNocView onBack={handleCustomBack} />;
                  case 'municipal-vital-pack':
                    return <MunicipalVitalView onBack={handleCustomBack} />;
                  case 'family-doc-card':
                    return <FamilyDocCardView onBack={handleCustomBack} />;
                  case 'photo-bg-remover':
                    return <PhotoBgRemoverView onBack={handleCustomBack} />;
                  case 'word-docx-editor':
                    return <WordDocxEditorView onBack={handleCustomBack} />;
                  case 'excel-xlsx-editor':
                    return <ExcelSheetEditorView onBack={handleCustomBack} />;
                  case 'pptx-slide-editor':
                    return <PptxSlideEditorView onBack={handleCustomBack} />;
                  case 'attendance-predictor':
                    return <AttendancePredictorView onBack={handleCustomBack} />;
                  case 'cgpa-timetable':
                    return <CgpaTimetableView onBack={handleCustomBack} />;
                  case 'profit-quotation':
                    return <ProfitQuotationView onBack={handleCustomBack} />;
                  case 'excel-data-charts':
                    return <ExcelDataChartsView onBack={handleCustomBack} />;
                  case 'qr-barcode-studio':
                    return <QrBarcodeStudioView onBack={handleCustomBack} />;
                  case 'privacy-blur-exif':
                    return <PrivacyBlurExifView onBack={handleCustomBack} />;
                  case 'collage-invite-thumb':
                    return <CollageInviteThumbnailView onBack={handleCustomBack} />;
                  case 'text-diff-checker':
                    return <TextDiffCheckerView onBack={handleCustomBack} />;
                  default:
                    return null;
                }
              };
              return (
                <GlobalErrorBoundary
                  activeToolName={getToolById(route.toolId).name}
                  onReturnHome={() => setRoute({ view: 'home' })}
                >
                  <Suspense fallback={<LazyFallback />}>{renderCustom()}</Suspense>
                </GlobalErrorBoundary>
              );
            })()}

            {route.view === 'tool' && (
              <GlobalErrorBoundary
                activeToolName={getToolById(route.toolId).name}
                onReturnHome={() => setRoute({ view: 'home' })}
              >
                <Suspense fallback={<LazyFallback />}>
                  <ToolWorkspace
                    tool={getToolById(route.toolId)}
                    onBack={() => {
                      setRoute({ view: 'home' });
                      if (isMobileUi) setMobileTab('tools');
                    }}
                    onOpenInEditor={openBytesInEditor}
                  />
                </Suspense>
              </GlobalErrorBoundary>
            )}

            {route.view === 'editor-picker' && (() => {
              const tool = getToolById(route.toolId);
              return (
                <main className={`mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 ${isMobileUi ? 'pb-24' : ''}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setRoute({ view: 'home' });
                      if (isMobileUi) setMobileTab('home');
                    }}
                    className="mb-6 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>{isMobileUi ? 'Back' : 'All PDF Tools'}</span>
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
                </main>
              );
            })()}
          </div>

          {!isMobileUi && (
            <Footer
              onGoHome={() => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                setRoute({ view: 'home' });
              }}
              onOpenAdmin={openAdminIfOwner}
              onSelectTool={handleSelectTool}
            />
          )}

          {/* Prominent "Scan Document" Floating Action Button on Mobile */}
          {isMobileUi && route.view === 'home' && (mobileTab === 'home' || mobileTab === 'tools') && (
            <button
              type="button"
              onClick={() => {
                hapticTap('medium');
                handleSelectTool('scan-pdf');
              }}
              aria-label="Scan Document"
              className="gpu-card fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 px-4 py-3 text-xs font-extrabold text-white shadow-lg shadow-rose-500/30 transition-transform active:scale-95"
            >
              <Camera className="h-4 w-4" />
              <span>Scan PDF</span>
            </button>
          )}

          {isMobileUi && (
            <MobileBottomNav
              activeTab={
                route.view === 'scanner' ||
                route.view === 'tool' ||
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
