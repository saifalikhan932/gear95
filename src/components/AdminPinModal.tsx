import React, { useState } from 'react';
import { KeyRound, ShieldAlert, X } from 'lucide-react';
import { hapticNotify, hapticTap } from '../utils/haptics';

interface AdminPinModalProps {
  onSuccess: () => void;
  onClose: () => void;
}

const SECRET_PIN = '9595';

export const AdminPinModal: React.FC<AdminPinModalProps> = ({ onSuccess, onClose }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.trim() === SECRET_PIN) {
      hapticNotify('success');
      onSuccess();
    } else {
      hapticNotify('warning');
      setError(true);
      setPin('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950 dark:text-blue-400">
              <KeyRound className="h-4 w-4" />
            </span>
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              Admin Access
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Enter the 4-digit Gear95 Admin PIN to manage users and subscriptions.
        </p>

        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          autoFocus
          value={pin}
          onChange={(e) => {
            setError(false);
            setPin(e.target.value);
          }}
          placeholder="••••"
          className="mt-4 w-full rounded-xl border border-slate-300 bg-slate-50 py-3 text-center font-mono text-lg font-bold tracking-[0.4em] text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        />

        {error && (
          <p className="mt-2 flex items-center justify-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Incorrect PIN</span>
          </p>
        )}

        <button
          type="submit"
          onClick={() => hapticTap('light')}
          className="mt-4 w-full rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white hover:bg-[#1D4ED8]"
        >
          Unlock Admin Dashboard
        </button>
      </form>
    </div>
  );
};
