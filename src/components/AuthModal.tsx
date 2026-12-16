import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../contexts/AuthContext';
import { hapticNotify, hapticTap } from '../utils/haptics';
import {
  LEGAL_POLICY_LINKS,
  LegalPoliciesModal,
  type LegalPolicyPage,
} from './LegalPoliciesModal';

export const AuthModal: React.FC = () => {
  const {
    user,
    emailVerified,
    isProActive,
    isDemoMode,
    isOnline,
    guestTrialsRemaining,
    showAuthModal,
    setShowAuthModal,
    upgradeAfterAuth,
    setUpgradeAfterAuth,
    setShowUpgradeModal,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshEmailVerification,
    signOutUser,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<LegalPolicyPage | null>(null);

  // When auth succeeds and email is verified, close AuthModal and immediately open Pro upgrade if needed
  useEffect(() => {
    if (!showAuthModal || !user || !emailVerified) return;

    setShowAuthModal(false);
    const shouldOpenUpgrade = !isProActive && (upgradeAfterAuth || user.freeUsesRemaining <= 0);
    setUpgradeAfterAuth(false);
    if (shouldOpenUpgrade) {
      setShowUpgradeModal(true);
    }
  }, [
    showAuthModal,
    user,
    emailVerified,
    isProActive,
    upgradeAfterAuth,
    setShowAuthModal,
    setUpgradeAfterAuth,
    setShowUpgradeModal,
  ]);

  // Auto-check email verification when user switches back from inbox tab
  useEffect(() => {
    if (!showAuthModal || !user || emailVerified) return;
    const checkOnFocus = () => {
      if (document.visibilityState === 'visible' && isOnline) {
        void refreshEmailVerification().catch(() => undefined);
      }
    };
    window.addEventListener('focus', checkOnFocus);
    document.addEventListener('visibilitychange', checkOnFocus);
    return () => {
      window.removeEventListener('focus', checkOnFocus);
      document.removeEventListener('visibilitychange', checkOnFocus);
    };
  }, [showAuthModal, user, emailVerified, isOnline, refreshEmailVerification]);

  if (!showAuthModal) {
    return null;
  }

  const handleClose = () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setUpgradeAfterAuth(false);
    setShowAuthModal(false);
  };

  const handleGoogle = async () => {
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await signInWithGoogle();
      hapticNotify('success');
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
    setNoticeMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      setBusy(false);
      return;
    }

    if (mode !== 'reset' && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      setBusy(false);
      return;
    }

    try {
      if (mode === 'reset') {
        await sendPasswordReset(trimmedEmail);
        hapticNotify('success');
        setNoticeMsg(
          `Password reset link sent to ${trimmedEmail}. Check your inbox and spam folder.`
        );
      } else if (mode === 'signup') {
        await signUpWithEmail(trimmedEmail, password, name);
        hapticNotify('success');
      } else {
        await signInWithEmail(trimmedEmail, password);
        hapticNotify('success');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerified = async () => {
    hapticTap('medium');
    setCheckingVerify(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const ok = await refreshEmailVerification();
      if (ok) {
        hapticNotify('success');
      } else {
        setErrorMsg(
          'Your email is not verified yet. Please click the verification link in your inbox, then try again.'
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to check verification status.'
      );
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    hapticTap('medium');
    setResendingVerify(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await resendVerificationEmail();
      hapticNotify('success');
      setNoticeMsg(
        `Verification link resent to ${user?.email || 'your email'}. Please check your inbox and spam folder.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to resend verification email.'
      );
    } finally {
      setResendingVerify(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[82] flex items-end justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm sm:items-center"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-7 dark:border-slate-700 dark:bg-slate-900"
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close sign-in modal"
          className="absolute right-4 top-4 rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-5 w-5" />
        </button>

        {user && !emailVerified ? (
          <div>
            <div className="flex flex-col items-center text-center">
              <BrandLogo size="md" />
              <div className="mt-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
                <MailCheck className="h-6 w-6" />
              </div>
              <h2 className="font-display mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
                Verify your email
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                We sent a verification link to{' '}
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {user.email}
                </span>
                . Click the link in your inbox (or spam folder) to activate your account.
              </p>
            </div>

            {noticeMsg && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{noticeMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                disabled={checkingVerify || resendingVerify || !isOnline}
                onClick={handleCheckVerified}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {checkingVerify ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>I&apos;ve Verified — Continue</span>
              </button>

              <button
                type="button"
                disabled={checkingVerify || resendingVerify || !isOnline}
                onClick={handleResendVerification}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {resendingVerify ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Resend Verification Email</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setErrorMsg(null);
                  setNoticeMsg(null);
                  void signOutUser();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out or use another account</span>
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex flex-col items-center text-center">
              <BrandLogo size="md" />
              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
                <Sparkles className="h-3 w-3" />
                <span>
                  {guestTrialsRemaining <= 0
                    ? '2 Free Trials Used • Sign In for ₹19 / Year Pro'
                    : `${guestTrialsRemaining} Free Guest Trials Left • Pro ₹19 / Year`}
                </span>
              </span>
              <h2 className="font-display mt-2.5 text-xl font-extrabold text-slate-900 dark:text-white">
                {mode === 'signin'
                  ? 'Sign in to Gear95'
                  : mode === 'signup'
                    ? 'Create your Gear95 account'
                    : 'Reset your password'}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {mode === 'reset'
                  ? 'Enter your email and we will send a password reset link'
                  : guestTrialsRemaining <= 0
                    ? 'Sign in or create an account to continue to Gear95 Pro (₹19 / Year)'
                    : 'Save your account & unlock unlimited PDF tools for ₹19 / Year'}
              </p>
            </div>

            {!isOnline && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>
                  You are offline. Connect to the internet to sign in, register, or reset your password.
                </span>
              </div>
            )}

            {isDemoMode && (
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/80 px-3.5 py-2 text-[11px] font-medium text-blue-800 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300">
                Local Demo Auth active (configure <code className="font-mono">VITE_FIREBASE_*</code> for cloud auth).
              </div>
            )}

            {noticeMsg && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{noticeMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            {mode !== 'reset' && (
              <>
                <button
                  type="button"
                  disabled={busy || !isOnline}
                  onClick={handleGoogle}
                  className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-xs transition-all hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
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

                <div className="my-4 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span>or with email</span>
                  <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>
              </>
            )}

            <form
              onSubmit={handleSubmit}
              className={mode === 'reset' ? 'mt-4 space-y-3' : 'space-y-3'}
            >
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
                          setNoticeMsg(null);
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
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-50"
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

            <div className="mt-4 flex items-center justify-center text-xs">
              {mode === 'reset' ? (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setNoticeMsg(null);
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
                    setNoticeMsg(null);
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

            <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>Single-Device Protected • Syncs Trials &amp; Pro Status</span>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
              {LEGAL_POLICY_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={link.path}
                  onClick={(e) => {
                    e.preventDefault();
                    setLegalModal(link.id);
                  }}
                  className="hover:text-[#2563EB] hover:underline dark:hover:text-blue-400"
                >
                  {link.label}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      {legalModal && (
        <LegalPoliciesModal
          activePage={legalModal}
          onSelectPage={setLegalModal}
          onClose={() => setLegalModal(null)}
        />
      )}
    </div>
  );
};
