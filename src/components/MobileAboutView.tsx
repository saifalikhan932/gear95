import React, { useEffect, useState } from 'react';
import { Share } from '@capacitor/share';
import {
  CheckCircle2,
  ChevronRight,
  Crown,
  ExternalLink,
  FileText,
  Fingerprint,
  Gift,
  Lock,
  LogOut,
  Mail,
  Moon,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../contexts/AuthContext';
import {
  checkBiometricAvailable,
  isBiometricLockEnabled,
  setBiometricLockEnabled,
  verifyBiometricIdentity,
} from '../utils/biometricLock';
import { hapticNotify, hapticTap } from '../utils/haptics';
import { isNativeApp } from '../utils/nativeFile';

interface MobileAboutViewProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onReplayOnboarding: () => void;
  onOpenAdmin?: () => void;
}

export const MobileAboutView: React.FC<MobileAboutViewProps> = ({
  darkMode,
  onToggleDarkMode,
  onReplayOnboarding,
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
  const [bioEnabled, setBioEnabled] = useState<boolean>(() => isBiometricLockEnabled());
  const [bioAvailable, setBioAvailable] = useState<boolean>(true);
  const [bioMsg, setBioMsg] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [versionTaps, setVersionTaps] = useState(0);

  useEffect(() => {
    checkBiometricAvailable().then(setBioAvailable).catch(() => setBioAvailable(false));
  }, []);

  useEffect(() => {
    if (versionTaps === 0) return;
    const timer = setTimeout(() => setVersionTaps(0), 1800);
    return () => clearTimeout(timer);
  }, [versionTaps]);

  const handleVersionTap = () => {
    if (!onOpenAdmin) return;
    const next = versionTaps + 1;
    if (next >= 5) {
      hapticNotify('success');
      setVersionTaps(0);
      onOpenAdmin();
    } else {
      setVersionTaps(next);
    }
  };

  const handleToggleBiometric = async () => {
    hapticTap('medium');
    setBioMsg(null);
    if (!bioEnabled) {
      const check = await verifyBiometricIdentity();
      if (!check.ok) {
        setBioMsg(check.error || 'Could not enable biometric lock on this device.');
        return;
      }
      setBiometricLockEnabled(true);
      setBioEnabled(true);
      hapticNotify('success');
      setBioMsg('Biometric App Lock enabled.');
    } else {
      setBiometricLockEnabled(false);
      setBioEnabled(false);
      setBioMsg('Biometric App Lock disabled.');
    }
  };

  const handleShareApp = async () => {
    hapticTap('light');
    const playUrl = 'https://play.google.com/store/apps/details?id=com.gear95.app';
    try {
      if (isNativeApp()) {
        await Share.share({
          title: 'Gear95 — Free PDF Editor & Scanner',
          text: 'Edit PDF text inline, scan documents, sign, merge, and convert PDFs offline with Gear95!',
          url: playUrl,
          dialogTitle: 'Share Gear95 App',
        });
      } else if (navigator.share) {
        await navigator.share({
          title: 'Gear95 — Free PDF Editor & Scanner',
          text: 'Edit PDFs privately with Gear95!',
          url: playUrl,
        });
      } else {
        await navigator.clipboard.writeText(playUrl);
        setBioMsg('App Play Store link copied to clipboard.');
      }
    } catch {
      // ignore user cancel
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 pb-24 pt-6">
      {/* Brand Card */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <BrandLogo size="lg" showTagline />
          <button
            type="button"
            onClick={handleVersionTap}
            title="Version 1.0.0"
            className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#2563EB] active:scale-95 dark:bg-blue-950/70 dark:text-blue-400"
          >
            v1.0.0
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Gear95 is a 100% on-device PDF editor, document scanner, and offline OCR toolkit. Your files never leave your device.
        </p>

        {/* Account & Pro Subscription Card */}
        {user ? (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {user.displayName}
                </div>
                <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {user.email}
                </div>
              </div>
              {isProActive ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                  <Crown className="h-3.5 w-3.5" />
                  <span>Pro Active</span>
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                  {user.freeUsesRemaining} Free Left
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!emailVerified ? (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('medium');
                    openAuthModal(user.freeUsesRemaining <= 0);
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-600"
                >
                  <span>Verify Email</span>
                </button>
              ) : (
                !isProActive && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap('medium');
                      setShowUpgradeModal(true);
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-3 py-2 text-xs font-bold text-white shadow-sm hover:from-[#1D4ED8] hover:to-[#1E40AF]"
                  >
                    <Crown className="h-3.5 w-3.5" />
                    <span>Upgrade Pro (From ₹19/mo)</span>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  requestSignOut();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Sign In to Edit &amp; Export
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Unlock 2 free PDF trials after signing in, then ₹19 / Year Pro
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#2563EB] shadow-xs dark:bg-slate-900 dark:text-blue-400">
                2 Free Trials
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticTap('medium');
                openAuthModal(false);
              }}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:from-[#1D4ED8] hover:to-[#1E40AF]"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>Sign In / Pro ₹19</span>
            </button>
          </div>
        )}

        {/* Refer 3 Friends & Get 1 Month Pro Free */}
        <button
          type="button"
          onClick={() => {
            hapticTap('medium');
            setShowReferralModal(true);
          }}
          className="mt-4 flex w-full items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-left transition-colors hover:bg-emerald-100/70"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <Gift className="h-5 w-5" />
            </span>
            <div>
              <div className="text-xs font-extrabold text-emerald-950">
                Refer 3 Friends &amp; Get 1 Month Pro Free
              </div>
              <div className="text-[11px] font-semibold text-emerald-700">
                {user
                  ? `${user.referralCount || 0} referred • Share on WhatsApp`
                  : 'Get unique invite link & unlock Pro free'}
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-emerald-700" />
        </button>

        {/* Appearance Toggle */}
        <div className="mt-5 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            {darkMode ? (
              <Moon className="h-5 w-5 text-blue-400" />
            ) : (
              <Sun className="h-5 w-5 text-amber-500" />
            )}
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">Appearance</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {darkMode ? 'Dark Slate Mode' : 'Crisp Light Mode'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticTap('light');
              onToggleDarkMode();
            }}
            className="rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8]"
          >
            Switch
          </button>
        </div>

        {/* Biometric App Lock Toggle */}
        <div className="mt-3 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            <Fingerprint className="h-5 w-5 text-[#2563EB] dark:text-blue-400" />
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Biometric App Lock
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {bioAvailable
                  ? 'Require Fingerprint / Face to open'
                  : 'Device lock not configured'}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={bioEnabled}
            onClick={handleToggleBiometric}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              bioEnabled ? 'bg-[#2563EB]' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                bioEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {bioMsg && (
          <p className="mt-2.5 rounded-xl bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            {bioMsg}
          </p>
        )}
      </div>

      {/* Play Store & Support Actions */}
      <div className="mt-5 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-3 text-xs font-bold uppercase tracking-wider text-slate-400 dark:border-slate-800">
          App Settings &amp; Legal
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          <button
            type="button"
            onClick={() => {
              hapticTap('light');
              setLegalModal('privacy');
            }}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
              <span>Privacy Policy</span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => {
              hapticTap('light');
              setLegalModal('terms');
            }}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <Lock className="h-4 w-4 text-indigo-500" />
              <span>Terms of Service</span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <a
            href="mailto:computersaif932@gmail.com"
            onClick={() => hapticTap('light')}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <Mail className="h-4 w-4 text-[#2563EB]" />
              <span>Support: computersaif932@gmail.com</span>
            </span>
            <ExternalLink className="h-4 w-4 text-slate-400" />
          </a>

          <a
            href="https://play.google.com/store/apps/details?id=com.gear95.app"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => hapticTap('light')}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <Star className="h-4 w-4 text-amber-500" />
              <span>Rate Us on Play Store</span>
            </span>
            <ExternalLink className="h-4 w-4 text-slate-400" />
          </a>

          <button
            type="button"
            onClick={handleShareApp}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <Share2 className="h-4 w-4 text-emerald-600" />
              <span>Share Gear95 App</span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => {
              hapticTap('light');
              onReplayOnboarding();
            }}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <Sparkles className="h-4 w-4 text-[#2563EB]" />
              <span>Replay Welcome Tour</span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-center gap-2 text-xs font-medium text-slate-400">
        <FileText className="h-3.5 w-3.5" />
        <span>Gear95 • Package com.gear95.app</span>
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
      </div>

      {/* Privacy Policy & Terms Viewer Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/65 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setLegalModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                {legalModal === 'privacy' ? 'Gear95 Privacy Policy' : 'Gear95 Terms of Service'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {legalModal === 'privacy' ? (
              <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <p>
                  <strong>1. 100% On-Device Processing:</strong> Gear95 processes all PDF edits, photo replacements, camera scans, OCR text recognition, signatures, conversions, and AES-256 encryption locally on your device. No document contents or personal files are uploaded to external servers.
                </p>
                <p>
                  <strong>2. Camera, Storage &amp; Biometric Permissions:</strong> Camera access is used exclusively when you capture document photos or OCR images. Storage access is used only to save exported PDFs/images into your device Downloads folder or open files you choose. Biometric authentication (Fingerprint / Face) is handled directly by your Android/iOS OS hardware prompt and biometric data never leaves your device.
                </p>
                <p>
                  <strong>3. Local Preferences &amp; Support:</strong> Gear95 stores only local preferences (theme, pinned favorite tools, recent file metadata, and your Signatures Vault) on your device. For privacy or account support, email{' '}
                  <a
                    href="mailto:computersaif932@gmail.com"
                    className="font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                  >
                    computersaif932@gmail.com
                  </a>
                  .
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <p>
                  <strong>1. License &amp; Permitted Use:</strong> Gear95 is provided free of charge for personal, academic, and business document workflows without watermarks.
                </p>
                <p>
                  <strong>2. Document Responsibility:</strong> Because all editing, redaction, and password encryption occurs locally on your device, you retain full ownership and responsibility for keeping backups of important files prior to applying permanent redactions or password locks.
                </p>
                <p>
                  <strong>3. Support &amp; No Warranty:</strong> The software is provided &ldquo;as is&rdquo; without warranties of any kind. Contact{' '}
                  <a
                    href="mailto:computersaif932@gmail.com"
                    className="font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                  >
                    computersaif932@gmail.com
                  </a>{' '}
                  for support.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setLegalModal(null)}
              className="mt-5 w-full rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </main>
  );
};
