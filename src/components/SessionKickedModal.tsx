import React from 'react';
import { AlertTriangle, Ban, LogIn } from 'lucide-react';
import type { SessionKickReason } from '../contexts/AuthContext';

interface SessionKickedModalProps {
  reason: Exclude<SessionKickReason, null>;
  onDismiss: () => void;
}

export const SessionKickedModal: React.FC<SessionKickedModalProps> = ({
  reason,
  onDismiss,
}) => {
  const isBlocked = reason === 'blocked';

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div
          className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl ${
            isBlocked
              ? 'bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400'
              : 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
          }`}
        >
          {isBlocked ? <Ban className="h-7 w-7" /> : <AlertTriangle className="h-7 w-7" />}
        </div>

        <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
          {isBlocked
            ? 'Account Blocked'
            : 'Logged out: Your account was signed in on another device.'}
        </h2>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {isBlocked
            ? 'Your Gear95 account access has been suspended by an administrator.'
            : 'Gear95 allows one active device session per account. Sign back in on this device to resume access.'}
        </p>

        <button
          type="button"
          onClick={onDismiss}
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] py-3 text-sm font-bold text-white shadow-md hover:bg-[#1D4ED8]"
        >
          <LogIn className="h-4 w-4" />
          <span>Return to Sign In</span>
        </button>
      </div>
    </div>
  );
};
