import React, { useState } from 'react';
import { CheckCircle2, Crown, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isRazorpayConfigured, openRazorpayProCheckout } from '../utils/razorpay';
import { hapticNotify, hapticTap } from '../utils/haptics';

interface UpgradeProModalProps {
  onClose: () => void;
}

export const UpgradeProModal: React.FC<UpgradeProModalProps> = ({ onClose }) => {
  const { user, activateProSubscription } = useAuth();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRazorpayPay = async () => {
    if (!user) return;
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);

    await openRazorpayProCheckout({
      name: user.displayName,
      email: user.email,
      onSuccess: async (paymentId) => {
        try {
          await activateProSubscription(paymentId, 'razorpay');
          hapticNotify('success');
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to activate Pro.');
        } finally {
          setBusy(false);
        }
      },
      onDismiss: () => {
        setBusy(false);
      },
      onError: (msg) => {
        setErrorMsg(msg);
        setBusy(false);
      },
    });
  };

  const handleDemoUnlock = async () => {
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);
    try {
      await activateProSubscription(`demo_pay_${Date.now()}`, 'demo');
      hapticNotify('success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to unlock demo Pro.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-950/70 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Royal Blue Hero Header */}
        <div className="relative bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#1E40AF] px-6 pb-6 pt-7 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade modal"
            className="absolute right-4 top-4 rounded-xl bg-white/15 p-1.5 text-white hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider">
            <Crown className="h-3.5 w-3.5 text-amber-300" />
            Gear95 Pro
          </span>

          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-4xl font-extrabold">₹19</span>
            <span className="text-sm font-semibold text-blue-100">/ Year</span>
          </div>
          <p className="mt-1 text-xs text-blue-100">
            Your 2 free trials are complete. Upgrade for 1 Year Full Access (365 days) to unlimited PDF editing, conversions &amp; scans.
          </p>
        </div>

        <div className="p-6">
          <ul className="space-y-2.5">
            {[
              'Unlimited Inline Text Editing & Photo Replacement',
              'Unlimited PDF to Word, Excel CSV, JPG & PNG Exports',
              'Unlimited Camera Scans & Offline English/Hindi OCR',
              'Reusable Signatures Vault, Merge, Split & AES-256 Lock',
              'Zero Watermarks • 1 Year Full Access (365 Days)',
            ].map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-blue-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
              {errorMsg}
            </div>
          )}

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleRazorpayPay}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>Subscribe with Razorpay — ₹19 / Year</span>
            </button>

            {!isRazorpayConfigured && (
              <button
                type="button"
                disabled={busy}
                onClick={handleDemoUnlock}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 py-3 text-xs font-bold text-[#2563EB] hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
              >
                <Crown className="h-4 w-4" />
                <span>Test / Demo Unlock (1 Year Pro)</span>
              </button>
            )}
          </div>

          <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Secured by Razorpay • 1 Year Full Access</span>
          </div>
        </div>
      </div>
    </div>
  );
};
