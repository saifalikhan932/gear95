import React, { useEffect, useState } from 'react';
import { Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import { Gear95Mark } from './BrandLogo';
import { verifyBiometricIdentity } from '../utils/biometricLock';
import { hapticNotify, hapticTap } from '../utils/haptics';

interface BiometricLockScreenProps {
  onUnlocked: () => void;
}

export const BiometricLockScreen: React.FC<BiometricLockScreenProps> = ({ onUnlocked }) => {
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runUnlock = async () => {
    setChecking(true);
    setErrorMsg(null);
    const res = await verifyBiometricIdentity();
    setChecking(false);
    if (res.ok) {
      hapticNotify('success');
      onUnlocked();
    } else {
      setErrorMsg(res.error || 'Authentication failed. Tap below to try again.');
    }
  };

  useEffect(() => {
    runUnlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#1E40AF] p-6 text-white">
      <div className="flex w-full max-w-sm flex-col items-center rounded-3xl border border-white/20 bg-white/10 p-8 text-center shadow-2xl backdrop-blur-xl">
        <Gear95Mark className="h-20 w-20 drop-shadow-xl" />

        <h1 className="font-display mt-5 text-2xl font-extrabold tracking-tight">
          Gear95 Locked
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-blue-100">
          Your documents are protected. Verify with Fingerprint or Face Unlock to continue.
        </p>

        {errorMsg && (
          <div className="mt-4 w-full rounded-xl border border-red-300/40 bg-red-500/20 px-3.5 py-2.5 text-xs font-medium text-red-100">
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          disabled={checking}
          onClick={() => {
            hapticTap('medium');
            runUnlock();
          }}
          className="mt-6 inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-white px-5 py-3.5 text-sm font-extrabold text-[#1D4ED8] shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          {checking ? <Lock className="h-5 w-5 animate-pulse" /> : <Fingerprint className="h-5 w-5" />}
          <span>{checking ? 'Verifying...' : 'Unlock with Biometrics'}</span>
        </button>

        <div className="mt-5 inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-100/80">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>On-Device Hardware Security</span>
        </div>
      </div>
    </div>
  );
};
