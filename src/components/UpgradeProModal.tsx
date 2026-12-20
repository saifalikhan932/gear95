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
  type SubscriptionPlanId,
} from '../utils/razorpay';
import { hapticNotify, hapticTap } from '../utils/haptics';
import { reportSystemError } from '../utils/systemErrorTracker';

interface UpgradeProModalProps {
  onClose: () => void;
}

const PLANS: Array<{
  id: SubscriptionPlanId;
  title: string;
  price: number;
  period: string;
  days: number;
  tag: string;
  sub: string;
  popular?: boolean;
}> = [
  {
    id: 'yearly_149',
    title: 'Annual Best-Value Plan',
    price: 149,
    period: 'Year',
    days: 365,
    tag: 'Most Popular • Save 35%',
    sub: 'Just ₹12.40/month • Full 365 days unlocked',
    popular: true,
  },
  {
    id: 'monthly_19',
    title: 'Monthly Starter Plan',
    price: 19,
    period: 'Month',
    days: 30,
    tag: '30 Days Access',
    sub: 'Cheaper than a cup of tea • Renew anytime',
  },
];

export const UpgradeProModal: React.FC<UpgradeProModalProps> = ({ onClose }) => {
  const { user, isOnline, activateProSubscription, setShowReferralModal } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanId>('yearly_149');
  const [busy, setBusy] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePlan = PLANS.find((p) => p.id === selectedPlan) || PLANS[0];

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
    setStatusLabel(`Creating ₹${activePlan.price} order...`);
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
        createRazorpayOrder({
          uid: user.uid,
          email: user.email,
          plan: selectedPlan,
        }),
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
        amount: order.amount || activePlan.price * 100,
        currency: order.currency || 'INR',
        name: 'Gear95',
        description: `Gear95 Pro - ${activePlan.title} (${activePlan.days} Days)`,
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
              verifiedOrderId,
              selectedPlan
            );
            hapticNotify('success');
          } catch (err) {
            const msg =
              err instanceof Error
                ? err.message
                : 'Payment verification failed. Please contact support.';
            setErrorMsg(msg);
            void reportSystemError(
              'Razorpay Checkout',
              `Payment verify failed (${selectedPlan}): ${msg}`,
              err instanceof Error ? err.stack : undefined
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
        const failMsg = resp?.error?.description || 'Payment failed. Please try again.';
        setErrorMsg(failMsg);
        void reportSystemError('Razorpay Checkout', `Razorpay failed: ${failMsg}`);
        setStatusLabel(null);
        setBusy(false);
      });
      rzp.open();
    } catch (err) {
      const initMsg =
        err instanceof Error ? err.message : 'Unable to initialize Razorpay Checkout.';
      setErrorMsg(initMsg);
      void reportSystemError(
        'Razorpay Checkout',
        initMsg,
        err instanceof Error ? err.stack : undefined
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
      await activateProSubscription(
        `demo_pay_${Date.now()}`,
        'demo',
        undefined,
        selectedPlan
      );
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
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Royal Blue Hero Header */}
        <div className="relative bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#1E40AF] px-6 pb-5 pt-6 text-white">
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
              140+ users upgraded today
            </span>
          </div>

          <h3 className="font-display mt-3 text-xl font-extrabold leading-tight">
            Choose Your Pro Plan — Unlock Everything
          </h3>
          <p className="mt-1 text-xs text-blue-100">
            Zero watermark across all 50+ Indian utility, CSC, Office (Word/Excel/PPT) &amp; PDF tools — 100% offline.
          </p>
        </div>

        <div className="p-5">
          {/* Dual Plan Selector: ₹149/Year vs ₹19/Month */}
          <div className="grid gap-2.5">
            {PLANS.map((plan) => {
              const isSelected = selectedPlan === plan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setSelectedPlan(plan.id);
                  }}
                  className={`relative flex items-center justify-between rounded-2xl border-2 p-3.5 text-left transition-all ${
                    isSelected
                      ? 'border-[#2563EB] bg-blue-50/70 shadow-sm dark:border-blue-500 dark:bg-blue-950/40'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/70'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {plan.title}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          plan.popular
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {plan.tag}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {plan.sub}
                    </p>
                  </div>
                  <div className="ml-3 text-right">
                    <div className="font-display text-2xl font-extrabold text-[#2563EB] dark:text-blue-400">
                      ₹{plan.price}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      /{plan.period}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <ul className="mt-4 space-y-2">
            {[
              'No Watermark — Official MPESB, e-District, GST Bills & Legal Drafts',
              'Unlimited Live Word (.docx), Excel (.xlsx) & PowerPoint (.pptx) Editors',
              'Unlimited ID Card / Gov Card A4 Savers, Thermal & Duplex Print Tools',
              'Custom Business Seals (PAID / APPROVED) & Offline PDF Compression <100KB',
            ].map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-blue-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {!isOnline && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Internet is required for Razorpay checkout.</span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              {errorMsg}
            </div>
          )}

          <div className="mt-4 space-y-2">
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
              <span>
                {statusLabel ||
                  `Pay ₹${activePlan.price} / ${activePlan.period} with Razorpay`}
              </span>
            </button>

            {!isRazorpayConfigured && (
              <button
                type="button"
                disabled={busy}
                onClick={handleDemoUnlock}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 py-2.5 text-xs font-bold text-[#2563EB]"
              >
                <Crown className="h-4 w-4" />
                <span>Test / Demo Unlock ({activePlan.days} Days)</span>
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

          <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Secured by Razorpay • Instant {activePlan.days}-Day Unlock</span>
          </div>
        </div>
      </div>
    </div>
  );
};
