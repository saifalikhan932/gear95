import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, LogIn, ShieldCheck } from 'lucide-react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import { isNativeApp } from '../utils/nativeFile';
import { Gear95Mark } from './BrandLogo';

const BRIDGE_REDIRECT_KEY = 'gear95_native_auth_redirect_started';
const CALLBACK_SCHEME = 'gear95://auth-callback';

export function isNativeAuthBridgeRequest(): boolean {
  if (isNativeApp() || typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('native_auth') === '1';
  } catch {
    return false;
  }
}

function buildCallbackUrl(params: {
  idToken?: string | null;
  accessToken?: string | null;
  error?: string | null;
}): string {
  const qs = new URLSearchParams();
  if (params.idToken) qs.set('idToken', params.idToken);
  if (params.accessToken) qs.set('accessToken', params.accessToken);
  if (params.error) qs.set('error', params.error);
  qs.set('ts', String(Date.now()));
  const query = qs.toString();
  return query ? `${CALLBACK_SCHEME}?${query}` : CALLBACK_SCHEME;
}

function isPopupBlockedOrUnsupported(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/web-storage-unsupported'
  );
}

export const NativeAuthBridgeView: React.FC = () => {
  const [status, setStatus] = useState<'starting' | 'ready' | 'returning' | 'error'>('starting');
  const [message, setMessage] = useState('Opening Google Sign-In...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deepLinkUrl, setDeepLinkUrl] = useState<string | null>(null);
  const startedRef = useRef(false);

  const forwardTokensToApp = useCallback(async (result: UserCredential) => {
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const idToken = credential?.idToken || '';
    const accessToken = credential?.accessToken || '';

    try {
      sessionStorage.removeItem(BRIDGE_REDIRECT_KEY);
    } catch {
      // ignore storage errors
    }

    if (!idToken && !accessToken) {
      setStatus('error');
      setErrorMsg('Google did not return a login token. Please try signing in again.');
      return;
    }

    if (auth) {
      await signOut(auth).catch(() => undefined);
    }

    const callbackUrl = buildCallbackUrl({ idToken, accessToken });
    setDeepLinkUrl(callbackUrl);
    setStatus('returning');
    setMessage('Signed in! Returning you to Gear95...');

    try {
      window.location.replace(callbackUrl);
    } catch {
      window.location.href = callbackUrl;
    }
  }, []);

  const triggerGoogleAuth = useCallback(
    async (mode: 'auto' | 'manual') => {
      if (!isFirebaseConfigured || !auth || !googleProvider) {
        setStatus('error');
        setErrorMsg('Firebase Authentication is not configured.');
        return;
      }

      setErrorMsg(null);
      setStatus('starting');
      setMessage('Opening Google Sign-In...');
      googleProvider.setCustomParameters({ prompt: 'select_account' });

      try {
        // Trigger popup immediately before any await to preserve activation where permitted
        const result = await signInWithPopup(auth, googleProvider);
        await forwardTokensToApp(result);
      } catch (err) {
        if (isPopupBlockedOrUnsupported(err)) {
          if (mode === 'auto') {
            // Do not route through a cross-site redirect that may be blocked by Chrome storage partitioning;
            // show the clean one-tap fallback button so the click opens the popup directly.
            setStatus('ready');
            setMessage('Tap Continue with Google below to open Google Sign-In.');
            return;
          }

          try {
            sessionStorage.setItem(BRIDGE_REDIRECT_KEY, '1');
          } catch {
            // ignore storage errors
          }
          setMessage('Redirecting to Google Sign-In...');
          await signInWithRedirect(auth, googleProvider);
          return;
        }

        const rawMsg = err instanceof Error ? err.message : String(err || 'Google Sign-In failed.');
        setStatus('error');
        setErrorMsg(rawMsg);
      }
    },
    [forwardTokensToApp]
  );

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    let active = true;

    let hadPendingManualRedirect = false;
    try {
      hadPendingManualRedirect = sessionStorage.getItem(BRIDGE_REDIRECT_KEY) === '1';
      if (hadPendingManualRedirect) {
        sessionStorage.removeItem(BRIDGE_REDIRECT_KEY);
      }
    } catch {
      hadPendingManualRedirect = false;
    }

    if (hadPendingManualRedirect && isFirebaseConfigured && auth && googleProvider) {
      getRedirectResult(auth)
        .then(async (redirectResult) => {
          if (!active) return;
          if (redirectResult) {
            await forwardTokensToApp(redirectResult);
            return;
          }
          setStatus('ready');
          setMessage('Tap Continue with Google below to sign in to Gear95.');
        })
        .catch((err) => {
          if (!active) return;
          setStatus('error');
          setErrorMsg(
            err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.'
          );
        });
      return () => {
        active = false;
      };
    }

    // Automatically trigger Firebase Google Sign-In immediately on page load
    void triggerGoogleAuth('auto');

    return () => {
      active = false;
    };
  }, [forwardTokensToApp, triggerGoogleAuth]);

  const cancelUrl = buildCallbackUrl({ error: 'USER_CANCELLED' });

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-white p-5 text-slate-900 dark:bg-[#0F172A] dark:text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFF6FF] dark:bg-blue-950/60">
          <Gear95Mark className="h-9 w-9" />
        </div>

        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Sign in to Gear95
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {message}
        </p>

        {status === 'starting' && (
          <div className="mt-6 flex flex-col items-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Connecting with Google...
            </span>
          </div>
        )}

        {status === 'returning' && deepLinkUrl && (
          <div className="mt-6 space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Authentication verified
            </div>
            <a
              href={deepLinkUrl}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <ExternalLink className="h-4 w-4" />
              Open Gear95 App
            </a>
          </div>
        )}

        {(status === 'ready' || status === 'error') && (
          <div className="mt-6 space-y-3">
            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              onClick={() => void triggerGoogleAuth('manual')}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <LogIn className="h-4 w-4" />
              Continue with Google
            </button>

            <a
              href={cancelUrl}
              className="block w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel & Return to Gear95
            </a>
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          <span>Secured via gear95.vercel.app OAuth</span>
        </div>
      </div>
    </div>
  );
};
