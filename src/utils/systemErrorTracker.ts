import { Capacitor } from '@capacitor/core';
import { addDoc, collection } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../lib/firebase';
import type { SystemAlertRecord, SystemPlatform } from '../types/saas';

const SESSION_THROTTLE_PREFIX = 'gear95-alert-sent-v1:';
const DEMO_ALERTS_KEY = 'gear95-demo-system-alerts-v1';
const THROTTLE_WINDOW_MS = 15 * 60 * 1000;

let activeToolLabel = 'Gear95 App';
let activeUserEmail = 'Guest';
let handlersInstalled = false;

export function setTrackerContext(ctx: { toolName?: string; userEmail?: string | null }) {
  if (ctx.toolName !== undefined) {
    activeToolLabel = ctx.toolName || 'Gear95 App';
  }
  if (ctx.userEmail !== undefined) {
    activeUserEmail = ctx.userEmail?.trim() || 'Guest';
  }
}

export function detectSystemPlatform(): SystemPlatform {
  try {
    if (Capacitor.isNativePlatform()) {
      return Capacitor.getPlatform() === 'ios' ? 'iOS' : 'Android';
    }
  } catch {
    // ignore Capacitor check fallback
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Electron/i.test(ua)) {
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Mac/i.test(ua)) return 'macOS';
  }
  if (
    /\b(?:iPhone|iPad|iPod)\b/i.test(ua) &&
    typeof window !== 'undefined' &&
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  ) {
    return 'iOS';
  }
  return 'Web';
}

function hashAlertKey(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function shouldThrottleError(toolName: string, errorMessage: string): boolean {
  try {
    const key = `${SESSION_THROTTLE_PREFIX}${hashAlertKey(`${toolName}|${errorMessage.slice(0, 140)}`)}`;
    const prev = sessionStorage.getItem(key);
    const now = Date.now();
    if (prev && now - Number(prev) < THROTTLE_WINDOW_MS) {
      return true;
    }
    sessionStorage.setItem(key, String(now));
    return false;
  } catch {
    return false;
  }
}

export function readLocalSystemAlerts(): SystemAlertRecord[] {
  try {
    const raw = localStorage.getItem(DEMO_ALERTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SystemAlertRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalSystemAlerts(alerts: SystemAlertRecord[]) {
  try {
    localStorage.setItem(DEMO_ALERTS_KEY, JSON.stringify(alerts.slice(0, 80)));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('gear95-demo-alerts-sync'));
  }
}

export async function reportSystemError(
  toolName: string,
  errorMessage: string,
  stackTrace?: string
): Promise<void> {
  const cleanTool = (toolName || activeToolLabel || 'Gear95 App').trim().slice(0, 80);
  const cleanMsg = (errorMessage || 'Unknown application error').trim().slice(0, 500);
  if (!cleanMsg || cleanMsg.includes('ResizeObserver loop')) return;

  if (shouldThrottleError(cleanTool, cleanMsg)) {
    return;
  }

  let resolvedEmail = activeUserEmail;
  if (resolvedEmail === 'Guest') {
    try {
      const cachedRaw = localStorage.getItem('gear95-cached-auth-v1');
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as { user?: { email?: string } };
        if (parsed?.user?.email) resolvedEmail = parsed.user.email;
      }
    } catch {
      // ignore
    }
  }

  const payload = {
    toolName: cleanTool,
    errorMessage: cleanMsg,
    stackTrace: (stackTrace || '').trim().slice(0, 1800),
    platform: detectSystemPlatform(),
    userEmail: resolvedEmail || 'Guest',
    timestamp: Date.now(),
    status: 'unread' as const,
  };

  try {
    if (isFirebaseConfigured && db && (typeof navigator === 'undefined' || navigator.onLine)) {
      await addDoc(collection(db, 'system_alerts'), payload);
      return;
    }
  } catch {
    // Fallback cleanly to local alert queue if Firestore write fails/offline
  }

  const existing = readLocalSystemAlerts();
  writeLocalSystemAlerts([
    {
      id: `local_alert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
    },
    ...existing,
  ]);
}

export function installGlobalErrorHandlers(): void {
  if (handlersInstalled || typeof window === 'undefined') return;
  handlersInstalled = true;

  window.addEventListener('error', (event) => {
    const msg =
      event.error instanceof Error
        ? event.error.message
        : event.message || 'Unhandled window error';
    const stack =
      event.error instanceof Error
        ? event.error.stack
        : `${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`;
    void reportSystemError(activeToolLabel, msg, stack);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Unhandled async promise rejection';
    const stack = reason instanceof Error ? reason.stack : undefined;
    void reportSystemError(activeToolLabel, msg, stack);
  });
}
