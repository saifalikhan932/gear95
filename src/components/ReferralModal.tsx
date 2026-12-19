import React, { useEffect, useState } from 'react';
import { Check, Copy, Crown, Gift, RefreshCw, Share2, Sparkles, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  buildReferralLink,
  REFERRAL_REWARD_DAYS,
  REFERRAL_TARGET_COUNT,
  shareReferralOnWhatsApp,
} from '../utils/referral';
import { hapticNotify, hapticTap } from '../utils/haptics';

interface ReferralModalProps {
  onClose: () => void;
}

export const ReferralModal: React.FC<ReferralModalProps> = ({ onClose }) => {
  const { user, openAuthModal, syncReferralProgress } = useAuth();
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const referralCount = user?.referralCount || 0;
  const rewardsEarned = user?.referralRewardsGranted || 0;
  const currentCycleCount = referralCount % REFERRAL_TARGET_COUNT;
  const displayProgress =
    referralCount > 0 && currentCycleCount === 0 ? REFERRAL_TARGET_COUNT : currentCycleCount;
  const remaining =
    displayProgress >= REFERRAL_TARGET_COUNT && rewardsEarned > 0
      ? 0
      : Math.max(0, REFERRAL_TARGET_COUNT - displayProgress);

  const referralLink = user ? buildReferralLink(user.uid) : '';

  useEffect(() => {
    if (!user) return;
    void syncReferralProgress().then((res) => {
      if (res.rewardGranted) {
        hapticNotify('success');
        setStatusMsg(
          `Congratulations! 3 friends joined — +${REFERRAL_REWARD_DAYS} days of Gear95 Pro unlocked automatically!`
        );
      }
    });
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCopy = async () => {
    if (!referralLink) return;
    hapticTap('light');
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setStatusMsg('Copy failed — please select and copy the link manually.');
    }
  };

  const handleWhatsAppShare = async () => {
    if (!user) {
      onClose();
      openAuthModal(false);
      return;
    }
    hapticTap('medium');
    await shareReferralOnWhatsApp(user.uid, user.displayName);
  };

  const handleRefresh = async () => {
    if (!user) return;
    hapticTap('light');
    setChecking(true);
    setStatusMsg(null);
    const res = await syncReferralProgress();
    setChecking(false);
    if (res.rewardGranted) {
      hapticNotify('success');
      setStatusMsg(
        `Awesome! +${REFERRAL_REWARD_DAYS} days of Gear95 Pro has been added to your account!`
      );
    } else {
      setStatusMsg(
        `Current verified referrals: ${res.referralCount}. Invite ${Math.max(
          1,
          REFERRAL_TARGET_COUNT - (res.referralCount % REFERRAL_TARGET_COUNT)
        )} more friend(s) for another month Pro!`
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-950/70 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="relative bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-indigo-800 px-6 pb-6 pt-7 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close referral dialog"
            className="absolute right-4 top-4 rounded-xl bg-white/15 p-1.5 text-white hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200 ring-1 ring-amber-300/35">
            <Gift className="h-3.5 w-3.5" />
            Refer &amp; Earn Pro Free
          </span>

          <h3 className="font-display mt-3 text-2xl font-extrabold leading-tight">
            Invite 3 Friends, Get 1 Month Pro Free!
          </h3>
          <p className="mt-1.5 text-xs text-blue-100">
            Share your unique Gear95 link on WhatsApp. As soon as 3 friends create their free account, +30 days of Gear95 Pro unlocks automatically!
          </p>
        </div>

        <div className="space-y-4 p-6">
          {!user ? (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-center">
              <Users className="mx-auto h-8 w-8 text-[#2563EB]" />
              <p className="mt-2 text-sm font-bold text-slate-900">
                Sign in to generate your unique invite link
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Your UID link tracks referrals in Firestore so your 30-day Pro reward never gets lost.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openAuthModal(false);
                }}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-xs font-bold text-white shadow-md hover:bg-[#1D4ED8]"
              >
                <Sparkles className="h-4 w-4" />
                <span>Sign In to Get Invite Link</span>
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-[#2563EB]" />
                    <span>Friends Joined</span>
                  </span>
                  <span className="text-[#2563EB]">
                    {referralCount} total ({displayProgress}/{REFERRAL_TARGET_COUNT} toward reward)
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {[1, 2, 3].map((step) => {
                    const done = displayProgress >= step;
                    return (
                      <div
                        key={step}
                        className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-extrabold ${
                          done
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-white text-slate-400'
                        }`}
                      >
                        <Crown className={`h-3.5 w-3.5 ${done ? 'text-emerald-600' : 'text-slate-300'}`} />
                        <span>Friend {step}</span>
                      </div>
                    );
                  })}
                </div>

                <p className="mt-2.5 text-[11px] font-semibold text-slate-600">
                  {rewardsEarned > 0
                    ? `Pro Reward Unlocked (${rewardsEarned} month${rewardsEarned > 1 ? 's' : ''} granted)! Keep inviting to earn extra months.`
                    : `Only ${remaining} more friend(s) needed to unlock +${REFERRAL_REWARD_DAYS} days of Gear95 Pro!`}
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Your Unique Referral Link
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5">
                  <input
                    type="text"
                    readOnly
                    value={referralLink}
                    className="min-w-0 flex-1 bg-transparent px-2 text-xs font-semibold text-slate-700 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-2xs ring-1 ring-slate-200 hover:bg-slate-100"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {statusMsg && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-800">
                  {statusMsg}
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleWhatsAppShare}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 active:scale-[0.98]"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share on WhatsApp</span>
                </button>

                <button
                  type="button"
                  disabled={checking}
                  onClick={handleRefresh}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                  <span>Check Referral Progress</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
