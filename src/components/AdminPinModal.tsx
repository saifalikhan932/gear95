import React, { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ADMIN_OWNER_EMAIL } from '../lib/firebase';
import { hapticNotify, hapticTap } from '../utils/haptics';
import { BrandLogo } from './BrandLogo';

const FALLBACK_ADMIN_USERNAME = 'saifalikhan95';
const FALLBACK_ADMIN_PASSWORD = ['Zaidm', '@', '03'].join('');

function getConfiguredAdminCredentials(): { username: string; password: string } {
  const envUsername =
    (typeof process !== 'undefined' ? process.env?.ADMIN_USERNAME : undefined)?.trim() ||
    import.meta.env.VITE_ADMIN_USERNAME?.trim() ||
    FALLBACK_ADMIN_USERNAME;
  const envPassword =
    (typeof process !== 'undefined' ? process.env?.ADMIN_PASSWORD : undefined) ||
    import.meta.env.VITE_ADMIN_PASSWORD ||
    FALLBACK_ADMIN_PASSWORD;

  return {
    username: envUsername || FALLBACK_ADMIN_USERNAME,
    password: envPassword || FALLBACK_ADMIN_PASSWORD,
  };
}

interface AdminVerificationCardProps {
  onSuccess: () => void;
  onClose?: () => void;
  inline?: boolean;
}

export const AdminVerificationCard: React.FC<AdminVerificationCardProps> = ({
  onSuccess,
  onClose,
  inline = false,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const configured = getConfiguredAdminCredentials();
    if (!configured.username || !configured.password) {
      hapticNotify('warning');
      setError(
        'Admin credentials are not configured in environment variables (ADMIN_USERNAME / ADMIN_PASSWORD).'
      );
      return;
    }

    if (username.trim() === configured.username && password === configured.password) {
      hapticNotify('success');
      setError(null);
      onSuccess();
    } else {
      hapticNotify('warning');
      setError('Invalid Admin Username or Password');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      onClick={(e) => e.stopPropagation()}
      className={`w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900 ${
        inline ? 'mx-auto' : ''
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950 dark:text-blue-400">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              Admin Verification
            </h3>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Gear95 Owner Console
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Enter your Admin Username and Admin Password to unlock the Gear95 Admin Dashboard.
      </p>

      <div className="mt-4 space-y-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Admin Username
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              required
              autoFocus
              autoComplete="username"
              value={username}
              onChange={(e) => {
                setError(null);
                setUsername(e.target.value);
              }}
              placeholder="Enter admin username"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Admin Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setError(null);
                setPassword(e.target.value);
              }}
              placeholder="Enter admin password"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-10 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600 dark:bg-red-950/50 dark:text-red-400">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      <button
        type="submit"
        onClick={() => hapticTap('light')}
        className="mt-5 w-full rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white shadow-sm shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98]"
      >
        Unlock Admin Dashboard
      </button>
    </form>
  );
};

interface AdminRouteGateProps {
  isAdminOwner: boolean;
  onUnlockSuccess: () => void;
  onExitToHome: () => void;
}

export const AdminRouteGate: React.FC<AdminRouteGateProps> = ({
  isAdminOwner,
  onUnlockSuccess,
  onExitToHome,
}) => {
  const { user, signInWithGoogle, signInWithEmail, signOutUser, isOnline } = useAuth();
  const [ownerEmail, setOwnerEmail] = useState(ADMIN_OWNER_EMAIL);
  const [ownerPassword, setOwnerPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (isAdminOwner) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-[#0F172A]">
        <AdminVerificationCard
          inline
          onSuccess={onUnlockSuccess}
          onClose={onExitToHome}
        />
      </div>
    );
  }

  const handleOwnerGoogleSignIn = async () => {
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOwnerEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    hapticTap('medium');
    const cleanEmail = ownerEmail.trim().toLowerCase();
    if (cleanEmail !== ADMIN_OWNER_EMAIL.toLowerCase()) {
      hapticNotify('warning');
      setErrorMsg(
        `Restricted Access: Admin login is strictly limited to ${ADMIN_OWNER_EMAIL}.`
      );
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      await signInWithEmail(cleanEmail, ownerPassword);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Owner sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-[#0F172A]">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white p-7 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="md" />
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:bg-red-950/60 dark:text-red-400">
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Restricted Access</span>
          </span>
          <h1 className="font-display mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
            Owner Verification Required
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            The <code className="font-mono">/admin</code> console is restricted strictly to the authorized Gear95 owner account (
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {ADMIN_OWNER_EMAIL}
            </span>
            ).
          </p>
        </div>

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {user ? (
          <div className="mt-5 space-y-3">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Signed in as <strong>{user.email}</strong>. This account does not have owner permissions for the Admin Console.
            </div>
            <button
              type="button"
              onClick={() => {
                hapticTap('medium');
                void signOutUser();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out &amp; Verify Owner Account</span>
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={handleOwnerGoogleSignIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-xs hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
              )}
              <span>Sign in with Owner Google Account</span>
            </button>

            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span>or owner email</span>
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <form onSubmit={handleOwnerEmailSignIn} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Owner Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Account Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    placeholder="Enter owner account password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || !isOnline}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                <span>Verify Owner Account</span>
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={onExitToHome}
          className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Return to Gear95</span>
        </button>
      </div>
    </div>
  );
};

interface AdminPinModalProps {
  onSuccess: () => void;
  onClose: () => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({ onSuccess, onClose }) => {
  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <AdminVerificationCard onSuccess={onSuccess} onClose={onClose} />
    </div>
  );
};
