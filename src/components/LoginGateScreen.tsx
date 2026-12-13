import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  TabletSmartphone,
  User,
  Loader2,
  WifiOff,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../contexts/AuthContext';
import { hapticTap, hapticNotify } from '../utils/haptics';
import { isNativeApp } from '../utils/nativeFile';
import {
  APP_DOWNLOADS,
  getDownloadAnchorProps,
  type DownloadPlatformId,
} from '../config/downloads';
import { DownloadAppsModal } from './DownloadAppsModal';
import {
  LEGAL_POLICY_LINKS,
  LegalPoliciesModal,
  type LegalPolicyPage,
} from './LegalPoliciesModal';

interface LoginGateScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const LoginGateScreen: React.FC<LoginGateScreenProps> = ({
  darkMode,
  onToggleDarkMode,
}) => {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    isDemoMode,
    isOnline,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetSentMsg, setResetSentMsg] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<LegalPolicyPage | null>(null);
  const [downloadModal, setDownloadModal] = useState<{
    open: boolean;
    focus: DownloadPlatformId | null;
  }>({ open: false, focus: null });
  const isNative = isNativeApp();

  const handleGoogle = async () => {
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);
    setResetSentMsg(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);
    setResetSentMsg(null);
    try {
      if (mode === 'reset') {
        await sendPasswordReset(email);
        hapticNotify('success');
        setResetSentMsg(
          `Password reset link sent to ${email.trim()}. Check your inbox and spam folder to set a new password.`
        );
      } else if (mode === 'signup') {
        await signUpWithEmail(email, password, name);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 transition-colors dark:bg-[#0F172A]">
      {/* Subtle Royal Blue Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-0 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-blue-100/80 blur-3xl dark:bg-blue-900/20"
      />

      {/* Theme Toggle */}
      <button
        type="button"
        onClick={() => {
          hapticTap('light');
          onToggleDarkMode();
        }}
        aria-label="Toggle theme"
        className="fixed right-4 top-4 z-20 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
      >
        {darkMode ? <Sun className="h-5 w-5 text-amber-400" /> : <Moon className="h-5 w-5" />}
      </button>

      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="lg" />
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
            <Sparkles className="h-3 w-3" />
            <span>Includes 2 Free Trials • Then ₹19 / Year</span>
          </span>
          <h1 className="font-display mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">
            {mode === 'signin'
              ? 'Sign in to Gear95'
              : mode === 'signup'
                ? 'Create your Gear95 account'
                : 'Reset your password'}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {mode === 'reset'
              ? 'Enter your account email and we will send a password reset link'
              : '100% private client-side PDF editor • Single-device protected'}
          </p>
        </div>

        {!isOnline && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              You are offline. Internet connection is required for initial sign-in, registration, or password reset.
            </span>
          </div>
        )}

        {isDemoMode && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/80 px-3.5 py-2 text-[11px] font-medium text-blue-800 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300">
            Local Demo Auth active (add <code className="font-mono">VITE_FIREBASE_*</code> in <code className="font-mono">.env</code> for live cloud auth).
          </div>
        )}

        {resetSentMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{resetSentMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {mode !== 'reset' && (
          <>
            {/* Google Sign-In */}
            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={handleGoogle}
              className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-xs transition-all hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.5 12.27c0-.8-.07-1.56-.2-2.3H12v4.36h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.1 3.56-5.18 3.56-8.68Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.3A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.37-2.3V6.6H1.27A12 12 0 0 0 0 12c0 1.94.46 3.78 1.27 5.4l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.76 0 3.35.6 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.3 0 3.24 2.7 1.27 6.6l4 3.1C6.22 6.86 8.87 4.75 12 4.75Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span>or with email</span>
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>
          </>
        )}

        {/* Email / Password / Reset Form */}
        <form onSubmit={handleSubmit} className={mode === 'reset' ? 'mt-5 space-y-3.5' : 'space-y-3.5'}>
          {mode === 'signup' && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Morgan"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap('light');
                      setErrorMsg(null);
                      setResetSentMsg(null);
                      setMode('reset');
                    }}
                    className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !isOnline}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === 'reset' ? (
              <KeyRound className="h-4 w-4" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
            <span>
              {mode === 'signin'
                ? 'Sign In'
                : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Password Reset Link'}
            </span>
          </button>
        </form>

        <div className="mt-5 flex items-center justify-center text-xs">
          {mode === 'reset' ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setResetSentMsg(null);
                setMode('signin');
              }}
              className="inline-flex items-center gap-1.5 font-bold text-[#2563EB] hover:underline dark:text-blue-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Sign In</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setResetSentMsg(null);
                setMode(mode === 'signin' ? 'signup' : 'signin');
              }}
              className="font-bold text-[#2563EB] hover:underline dark:text-blue-400"
            >
              {mode === 'signin'
                ? 'New to Gear95? Create account'
                : 'Already have an account? Sign in'}
            </button>
          )}
        </div>
      </div>

      {/* Public Download Gear95 Native Apps Section (Website Pre-Login) */}
      {!isNative && (
        <section
          aria-label="Download Gear95 Native Apps"
          className="relative z-10 mt-5 w-full max-w-2xl rounded-3xl border border-slate-200 bg-white/95 p-5 shadow-lg shadow-slate-200/50 backdrop-blur sm:p-6 dark:border-slate-800 dark:bg-slate-900/95 dark:shadow-none"
        >
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Download className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                <span>Download Gear95 Native Apps</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Download directly for desktop or mobile before signing in
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDownloadModal({ open: true, focus: null })}
              className="self-start text-xs font-bold text-[#2563EB] hover:underline sm:self-auto dark:text-blue-400"
            >
              View Release Details →
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <a
              {...getDownloadAnchorProps(APP_DOWNLOADS.windows)}
              onClick={() => hapticTap('light')}
              className="group flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left transition-all hover:border-[#2563EB]/60 hover:bg-blue-50/70 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-blue-500/60 dark:hover:bg-blue-950/30"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-[#2563EB] dark:bg-blue-950 dark:text-blue-400">
                <Monitor className="h-4 w-4" />
              </span>
              <span className="mt-2 text-xs font-extrabold text-slate-900 dark:text-white">
                Windows
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
                <Download className="h-3 w-3" />
                <span>.exe Installer</span>
              </span>
            </a>

            <a
              {...getDownloadAnchorProps(APP_DOWNLOADS.macos)}
              onClick={() => hapticTap('light')}
              className="group flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left transition-all hover:border-[#2563EB]/60 hover:bg-blue-50/70 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-blue-500/60 dark:hover:bg-blue-950/30"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-200/80 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                <Laptop className="h-4 w-4" />
              </span>
              <span className="mt-2 text-xs font-extrabold text-slate-900 dark:text-white">
                macOS
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
                <Download className="h-3 w-3" />
                <span>.dmg Universal</span>
              </span>
            </a>

            <a
              {...getDownloadAnchorProps(APP_DOWNLOADS.android)}
              onClick={() => hapticTap('light')}
              className="group flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left transition-all hover:border-[#2563EB]/60 hover:bg-blue-50/70 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-blue-500/60 dark:hover:bg-blue-950/30"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                <Smartphone className="h-4 w-4" />
              </span>
              <span className="mt-2 text-xs font-extrabold text-slate-900 dark:text-white">
                Android
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
                <Download className="h-3 w-3" />
                <span>.apk Direct</span>
              </span>
            </a>

            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setDownloadModal({ open: true, focus: 'ios' });
              }}
              className="group flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left transition-all hover:border-[#2563EB]/60 hover:bg-blue-50/70 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-blue-500/60 dark:hover:bg-blue-950/30"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                <TabletSmartphone className="h-4 w-4" />
              </span>
              <span className="mt-2 text-xs font-extrabold text-slate-900 dark:text-white">
                iOS / iPad
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
                <Download className="h-3 w-3" />
                <span>Install App</span>
              </span>
            </button>
          </div>
        </section>
      )}

      <div className="relative z-10 mt-6 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <ShieldCheck className="h-4 w-4 text-emerald-500" />
        <span>Single-Device Session Protection Enabled</span>
      </div>

      {/* Public Policy Links (Razorpay KYC accessible on landing screen) */}
      <footer className="relative z-10 mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 px-4 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
        {LEGAL_POLICY_LINKS.map((link) => (
          <a
            key={link.id}
            href={link.path}
            onClick={(e) => {
              e.preventDefault();
              setLegalModal(link.id);
            }}
            className="transition-colors hover:text-[#2563EB] hover:underline dark:hover:text-blue-400"
          >
            {link.label}
          </a>
        ))}
      </footer>

      {legalModal && (
        <LegalPoliciesModal
          activePage={legalModal}
          onSelectPage={setLegalModal}
          onClose={() => setLegalModal(null)}
        />
      )}

      {downloadModal.open && (
        <DownloadAppsModal
          initialFocus={downloadModal.focus}
          onClose={() => setDownloadModal({ open: false, focus: null })}
        />
      )}
    </div>
  );
};
