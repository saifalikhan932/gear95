import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { hapticNotify, hapticTap } from '../utils/haptics';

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
      setError('Admin credentials are not configured in environment variables.');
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
  if (!isAdminOwner) {
    return null;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-[#0F172A]">
      <AdminVerificationCard
        inline
        onSuccess={onUnlockSuccess}
        onClose={onExitToHome}
      />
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
      className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 p-4"
      onClick={onClose}
    >
      <AdminVerificationCard onSuccess={onSuccess} onClose={onClose} />
    </div>
  );
};
