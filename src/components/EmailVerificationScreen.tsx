import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  LogOut,
  MailCheck,
  Moon,
  RefreshCw,
  Send,
  ShieldCheck,
  Sun,
  WifiOff,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../contexts/AuthContext';
import { hapticNotify, hapticTap } from '../utils/haptics';

interface EmailVerificationScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const EmailVerificationScreen: React.FC<EmailVerificationScreenProps> = ({
  darkMode,
  onToggleDarkMode,
}) => {
  const {
    user,
    isOnline,
    resendVerificationEmail,
    refreshEmailVerification,
    signOutUser,
  } = useAuth();

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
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
  }, [isOnline, refreshEmailVerification]);

  const handleCheckVerified = async () => {
    hapticTap('medium');
    setChecking(true);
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
      setChecking(false);
    }
  };

  const handleResend = async () => {
    hapticTap('medium');
    setResending(true);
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
      setResending(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 transition-colors dark:bg-[#0F172A]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-0 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-blue-100/80 blur-3xl dark:bg-blue-900/20"
      />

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
          <BrandLogo size="md" />
          <div className="mt-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
            <MailCheck className="h-7 w-7" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-extrabold text-slate-900 dark:text-white">
            Verify your email
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            We sent a verification link to{' '}
            <span className="font-bold text-slate-800 dark:text-slate-200">
              {user?.email}
            </span>
            . Open your inbox (or spam folder) and click the link to activate your Gear95 account.
          </p>
        </div>

        {!isOnline && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>You are offline. Connect to the internet to verify or resend.</span>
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

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            disabled={checking || resending || !isOnline}
            onClick={handleCheckVerified}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-50"
          >
            {checking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            <span>I&apos;ve Verified — Continue</span>
          </button>

          <button
            type="button"
            disabled={checking || resending || !isOnline}
            onClick={handleResend}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {resending ? (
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
              void signOutUser();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out or use another account</span>
          </button>
        </div>
      </div>

      <div className="relative z-10 mt-6 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <ShieldCheck className="h-4 w-4 text-emerald-500" />
        <span>Google Sign-In users get instant access without email verification</span>
      </div>
    </div>
  );
};
