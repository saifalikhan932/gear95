import { NativeBiometric } from '@capgo/capacitor-native-biometric';
import { isNativeApp } from './nativeFile';

const LOCK_KEY = 'gear95-biometric-lock-enabled-v1';

export function isBiometricLockEnabled(): boolean {
  try {
    return localStorage.getItem(LOCK_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setBiometricLockEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(LOCK_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export async function checkBiometricAvailable(): Promise<boolean> {
  if (isNativeApp()) {
    try {
      const res = await NativeBiometric.isAvailable({ useFallback: true });
      return Boolean(res.isAvailable || res.deviceIsSecure);
    } catch {
      return false;
    }
  }
  try {
    if (typeof window !== 'undefined' && window.PublicKeyCredential) {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    // ignore
  }
  return false;
}

export async function verifyBiometricIdentity(): Promise<{ ok: boolean; error?: string }> {
  if (isNativeApp()) {
    try {
      await NativeBiometric.verifyIdentity({
        reason: 'Verify your identity to access Gear95',
        title: 'Gear95 Security Lock',
        subtitle: 'Unlock with Fingerprint or Face',
        negativeButtonText: 'Cancel',
        useFallback: true,
        maxAttempts: 3,
      });
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Biometric verification cancelled';
      return { ok: false, error: msg };
    }
  }

  // WebAuthn fallback on supported browsers
  try {
    if (typeof navigator !== 'undefined' && navigator.credentials && window.PublicKeyCredential) {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const userId = new Uint8Array(16);
      crypto.getRandomValues(userId);
      await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'Gear95 PDF Editor' },
          user: { id: userId, name: 'gear95-user', displayName: 'Gear95 User' },
          pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 30000,
        },
      });
      return { ok: true };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Biometric authentication failed';
    return { ok: false, error: msg };
  }

  return { ok: false, error: 'Biometric authentication is not available on this browser.' };
}
