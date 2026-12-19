import React, { useEffect, useState } from 'react';
import { CheckCircle2, Crown, Gift, Loader2, ShieldCheck, Sparkles, WifiOff, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createRazorpayOrder,
  isRazorpayConfigured,
  loadRazorpayScript,
  RAZORPAY_KEY_ID,
  verifyRazorpayPayment,
  type RazorpayOptions,
} from '../utils/razorpay';
import { hapticNotify, hapticTap } from '../utils/haptics';

interface UpgradeProModalProps {
  onClose: () => void;
}

export const UpgradeProModal: React.FC<UpgradeProModalProps> = ({ onClose }) => {
  const { user, isOnline, activateProSubscription, setShowReferralModal } = useAuth();
  const [busy, setBusy] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOnline) {
      void loadRazorpayScript();
    }
  }, [isOnline]);

  const handleRazorpayPay = async () => {
    if (!user) return;
    if (!isOnline) {
      setErrorMsg(
        'Internet connection is required to complete Razorpay checkout. Your offline PDF tools remain available once subscribed.'
      );
      return;
    }
    hapticTap('medium');
    setBusy(true);
    setStatusLabel('Creating secure order...');
    setErrorMsg(null);

    if (!isRazorpayConfigured) {
      setErrorMsg('Razorpay key is not configured. Use Test / Demo Unlock below.');
      setStatusLabel(null);
      setBusy(false);
      return;
    }

    try {
      const [loaded, order] = await Promise.all([
        loadRazorpayScript(),
        createRazorpayOrder({ uid: user.uid, email: user.email }),
      ]);

      if (!loaded || !window.Razorpay) {
        setErrorMsg(
          'Unable to load Razorpay Checkout. Check your internet connection or use Test / Demo Unlock.'
        );
        setStatusLabel(null);
        setBusy(false);
        return;
      }

      setStatusLabel(null);

      const options: RazorpayOptions = {
        key: order.key || RAZORPAY_KEY_ID || 'rzp_live_UAIF2hVByPKZym',
        amount: order.amount || 1900,
        currency: order.currency || 'INR',
        name: 'Gear95',
        description: 'Gear95 Pro - 1 Year Subscription',
        order_id: order.orderId,
        prefill: {
          name: user?.displayName || '',
          email: user?.email || '',
        },
        theme: {
          color: '#2563EB',
        },
        handler: async (response) => {
          setBusy(true);
          setStatusLabel('Verifying payment & activating Pro...');
          setErrorMsg(null);
          try {
            const verifiedOrderId = response.razorpay_order_id || order.orderId;
            await verifyRazorpayPayment({
              razorpay_order_id: verifiedOrderId,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature || '',
            });
            await activateProSubscription(
              response.razorpay_payment_id,
              'razorpay',
              verifiedOrderId
            );
            hapticNotify('success');
          } catch (err) {
            setErrorMsg(
              err instanceof Error
                ? err.message
                : 'Payment verification failed. Please contact support.'
            );
          } finally {
            setStatusLabel(null);
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setStatusLabel(null);
            setBusy(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on?.('payment.failed', (resp) => {
        setErrorMsg(resp?.error?.description || 'Payment failed. Please try again.');
        setStatusLabel(null);
        setBusy(false);
      });
      rzp.open();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to initialize Razorpay Checkout.'
      );
      setStatusLabel(null);
      setBusy(false);
    }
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

          <div className="flex flex-wrap items-center gap-2 pr-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider">
              <Crown className="h-3.5 w-3.5 text-amber-300" />
              Gear95 Pro
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11px] font-bold text-emerald-100 ring-1 ring-emerald-300/35">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              140+ users upgraded to Gear95 Pro today
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-2">
            <span className="font-display text-4xl font-extrabold">₹19</span>
            <span className="text-sm font-semibold text-blue-100">/ Year</span>
            <span className="rounded-full bg-amber-300/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
              No Watermark • 365 Days
            </span>
          </div>
          <p className="mt-1.5 text-xs font-bold text-amber-200">
            ₹19 / Year (Only ₹1.58/month — cheaper than a cup of tea!)
          </p>
          <p className="mt-1 text-xs text-blue-100">
            Your high-res preview is ready! Unlock instant clean downloads across Web, Android, Windows, macOS &amp; iOS.
          </p>
        </div>

        <div className="p-6">
          <ul className="space-y-2.5">
            {[
              'No Watermark — Clean Official, Exam & Print-Ready Exports',
              'Unlimited Offline Tools & Custom Business Stamps (PAID / APPROVED / Custom Seal)',
              'ID Card A4 Print Sheet (85.6×54mm), Exam Photo/Sign KB Resizer & <100KB PDF Compress',
              '1-Click Scan Shadow Cleaner, Bank Statement PDF to Excel CSV & AES-256 Lock',
              'Unlimited Inline Text Editing, Signature Vault & OCR (1 Year Full Access)',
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

          {!isOnline && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                You are offline. Connect to the internet to complete your ₹19 / Year Razorpay checkout.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
              {errorMsg}
            </div>
          )}

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={handleRazorpayPay}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>{statusLabel || 'Subscribe with Razorpay — ₹19 / Year'}</span>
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

            <button
              type="button"
              onClick={() => {
                onClose();
                setShowReferralModal(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
            >
              <Gift className="h-4 w-4" />
              <span>Or Refer 3 Friends on WhatsApp → 1 Month Pro Free</span>
            </button>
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
