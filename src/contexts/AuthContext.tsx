import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { auth, db, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import { isNativeApp } from '../utils/nativeFile';
import {
  readLocalSystemAlerts,
  setTrackerContext,
  writeLocalSystemAlerts,
} from '../utils/systemErrorTracker';
import {
  captureReferralFromUrl,
  clearPendingReferralUid,
  getPendingReferralUid,
  REFERRAL_REWARD_DAYS,
  REFERRAL_TARGET_COUNT,
} from '../utils/referral';
import type {
  GlobalAnnouncementConfig,
  PaymentRecord,
  SaasUserProfile,
  SubscriptionPlanId,
  SystemAlertRecord,
} from '../types/saas';

const DEMO_SITE_CONFIG_KEY = 'gear95-demo-site-config-v1';
const SITE_CONFIG_CHANNEL = 'gear95-site-config';
const DEFAULT_SITE_ANNOUNCEMENT: GlobalAnnouncementConfig = {
  enabled: false,
  visible: false,
  badge: 'NEW',
  text: '',
  color: 'blue',
  updatedAt: 0,
};

function normalizeSiteAnnouncement(raw: Record<string, unknown> | undefined): GlobalAnnouncementConfig {
  if (!raw) return DEFAULT_SITE_ANNOUNCEMENT;
  const nested =
    raw.announcement && typeof raw.announcement === 'object'
      ? (raw.announcement as Record<string, unknown>)
      : null;
  const isVisible = Boolean(
    nested?.visible ?? nested?.enabled ?? raw.visible ?? raw.enabled ?? false
  );
  const badgeRaw = nested?.badge ?? raw.badge;
  const textRaw = nested?.text ?? nested?.message ?? raw.text ?? raw.message;
  const colorRaw = nested?.color ?? raw.color;
  const updatedRaw = nested?.updatedAt ?? raw.updatedAt;

  return {
    enabled: isVisible,
    visible: isVisible,
    badge: typeof badgeRaw === 'string' ? badgeRaw : 'UPDATE',
    text: typeof textRaw === 'string' ? textRaw : '',
    color:
      colorRaw === 'emerald' || colorRaw === 'amber' || colorRaw === 'rose'
        ? colorRaw
        : 'blue',
    updatedAt: Number(updatedRaw || 0),
  };
}

function readDemoSiteConfig(): GlobalAnnouncementConfig {
  try {
    const raw = localStorage.getItem(DEMO_SITE_CONFIG_KEY);
    if (!raw) return DEFAULT_SITE_ANNOUNCEMENT;
    return normalizeSiteAnnouncement(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return DEFAULT_SITE_ANNOUNCEMENT;
  }
}

function writeDemoSiteConfig(cfg: GlobalAnnouncementConfig, broadcast = true) {
  try {
    localStorage.setItem(DEMO_SITE_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event('gear95-site-config-sync'));
  if (broadcast && typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(SITE_CONFIG_CHANNEL);
      bc.postMessage(cfg);
      bc.close();
    } catch {
      // ignore
    }
  }
}

const NATIVE_AUTH_URL = 'https://gear95.vercel.app/?native_auth=1';
const NATIVE_AUTH_CALLBACK_PREFIX = 'gear95://auth-callback';
const LAST_OAUTH_CALLBACK_KEY = 'gear95-last-oauth-callback-v1';
const LOCAL_SESSION_KEY = 'gear95-device-session-id-v1';
const CACHED_AUTH_KEY = 'gear95-cached-auth-v1';
const PROFILE_CACHE_TTL_MS = 10 * 60 * 1000; // 10-minute TTL to cut Firestore reads by ~90%
const LAST_REF_SYNC_PREFIX = 'gear95-last-ref-sync-v1:';
const PENDING_TRIAL_SYNC_KEY = 'gear95-pending-trial-sync-v1';
const LEGACY_GUEST_TRIALS_KEY = 'gear95_guest_trials_used';
const MAX_FREE_TRIALS = 2;
const DEMO_CURRENT_UID_KEY = 'gear95-demo-current-uid-v1';
const DEMO_USERS_KEY = 'gear95-demo-users-v1';
const DEMO_PAYMENTS_KEY = 'gear95-demo-payments-v1';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const ONE_MONTH_MS = REFERRAL_REWARD_DAYS * 24 * 60 * 60 * 1000;

function isDeviceOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function isUserEmailVerified(fbUser: User): boolean {
  if (fbUser.emailVerified) return true;
  return fbUser.providerData.some((p) => p.providerId === 'google.com');
}

interface CachedAuthPayload {
  user: SaasUserProfile;
  emailVerified: boolean;
  cachedAt: number;
}

function normalizeTrialCounts(
  rawTrialsUsed: unknown,
  rawFreeRemaining: unknown
): { trialsUsed: number; freeUsesRemaining: number } {
  let trialsUsed = 0;
  if (typeof rawTrialsUsed === 'number' && Number.isFinite(rawTrialsUsed)) {
    trialsUsed = Math.max(0, Math.min(MAX_FREE_TRIALS, Math.round(rawTrialsUsed)));
  } else if (typeof rawFreeRemaining === 'number' && Number.isFinite(rawFreeRemaining)) {
    trialsUsed = Math.max(
      0,
      Math.min(MAX_FREE_TRIALS, MAX_FREE_TRIALS - Math.round(rawFreeRemaining))
    );
  }
  return {
    trialsUsed,
    freeUsesRemaining: Math.max(0, MAX_FREE_TRIALS - trialsUsed),
  };
}

function readCachedAuth(): CachedAuthPayload | null {
  try {
    const raw = localStorage.getItem(CACHED_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAuthPayload>;
    if (!parsed?.user?.uid) return null;
    const normalized = normalizeTrialCounts(
      parsed.user.trialsUsed,
      parsed.user.freeUsesRemaining
    );
    return {
      user: {
        ...parsed.user,
        trialsUsed: normalized.trialsUsed,
        freeUsesRemaining: normalized.freeUsesRemaining,
      },
      emailVerified: Boolean(parsed.emailVerified),
      cachedAt: Number(parsed.cachedAt || 0),
    };
  } catch {
    return null;
  }
}

function isCachedAuthFresh(cached: CachedAuthPayload | null, uid: string): boolean {
  if (!cached || cached.user.uid !== uid || !cached.cachedAt) return false;
  return Date.now() - cached.cachedAt < PROFILE_CACHE_TTL_MS;
}

function writeCachedAuth(profile: SaasUserProfile, emailVerified: boolean) {
  try {
    const payload: CachedAuthPayload = {
      user: profile,
      emailVerified,
      cachedAt: Date.now(),
    };
    localStorage.setItem(CACHED_AUTH_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function clearCachedAuth() {
  try {
    localStorage.removeItem(CACHED_AUTH_KEY);
  } catch {
    // ignore
  }
}

function readPendingTrialSync(uid: string): number {
  try {
    const raw = localStorage.getItem(PENDING_TRIAL_SYNC_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { uid?: string; count?: number };
    if (parsed.uid !== uid || typeof parsed.count !== 'number') return 0;
    return Math.max(0, parsed.count);
  } catch {
    return 0;
  }
}

function writePendingTrialSync(uid: string, count: number) {
  try {
    if (count <= 0) {
      localStorage.removeItem(PENDING_TRIAL_SYNC_KEY);
    } else {
      localStorage.setItem(PENDING_TRIAL_SYNC_KEY, JSON.stringify({ uid, count }));
    }
  } catch {
    // ignore
  }
}

function clearPendingTrialSync() {
  try {
    localStorage.removeItem(PENDING_TRIAL_SYNC_KEY);
  } catch {
    // ignore
  }
}

function formatAuthError(err: unknown): Error {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMsg =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message || '')
        : String(err || '');

  console.error('[Gear95 Auth Error]', { code, message: rawMsg, err });

  if (/28444|developer console|sha-?1|signing/i.test(`${code} ${rawMsg}`)) {
    return new Error(
      `Google Sign-In SHA-1 / OAuth configuration mismatch (${code ? `[${code}] ` : ''}${rawMsg}). Ensure your Android signing SHA-1 and Firebase project 297885056394 Web Client ID are registered in Firebase Console.`
    );
  }
  if (/no ?credential|16|reauth/i.test(`${code} ${rawMsg}`)) {
    return new Error(
      `Google Account Picker unavailable (${code ? `[${code}] ` : ''}${rawMsg}). Ensure a Google account is signed in on this device and try again.`
    );
  }

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return new Error('Incorrect email or password. Please try again.');
    case 'auth/user-not-found':
      return new Error('No account found with this email address.');
    case 'auth/email-already-in-use':
      return new Error('An account with this email already exists. Please sign in.');
    case 'auth/invalid-email':
      return new Error('Please enter a valid email address.');
    case 'auth/missing-email':
      return new Error('Please enter your email address.');
    case 'auth/missing-password':
      return new Error('Please enter a password (minimum 6 characters).');
    case 'auth/weak-password':
      return new Error('Password must be at least 6 characters.');
    case 'auth/operation-not-allowed':
      return new Error(
        'Email/Password sign-up is currently disabled in Firebase Auth. Please use Google Sign-In or contact support.'
      );
    case 'auth/unauthorized-domain':
      return new Error(
        'This domain is not authorized for authentication. Please use the official Gear95 app or website.'
      );
    case 'auth/too-many-requests':
      return new Error('Too many attempts. Please wait a moment and try again.');
    case 'auth/network-request-failed':
      return new Error('Network error. Please check your internet connection.');
    case 'auth/popup-closed-by-user':
      return new Error('Google Sign-In popup was closed before completing.');
    case 'USER_CANCELLED':
      return new Error(
        `Google Sign-In cancelled (${code}${rawMsg ? `: ${rawMsg}` : ''}). If this happened immediately or after picking an account, verify your Android SHA-1 & Web Client ID in Firebase Console.`
      );
    default:
      break;
  }

  if (code || rawMsg) {
    const formatted = code && !rawMsg.includes(code) ? `[${code}] ${rawMsg}` : rawMsg || code;
    return new Error(formatted);
  }
  return new Error('Authentication failed.');
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toMillis(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return null;
}

function readDemoUsers(): SaasUserProfile[] {
  try {
    const raw = localStorage.getItem(DEMO_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SaasUserProfile[];
    return parsed.map((u) => {
      const counts = normalizeTrialCounts(u.trialsUsed, u.freeUsesRemaining);
      return {
        ...u,
        trialsUsed: counts.trialsUsed,
        freeUsesRemaining: counts.freeUsesRemaining,
      };
    });
  } catch {
    return [];
  }
}

function writeDemoUsers(users: SaasUserProfile[]) {
  try {
    localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(users));
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event('gear95-demo-sync'));
}

function readDemoPayments(): PaymentRecord[] {
  try {
    const raw = localStorage.getItem(DEMO_PAYMENTS_KEY);
    return raw ? (JSON.parse(raw) as PaymentRecord[]) : [];
  } catch {
    return [];
  }
}

function writeDemoPayments(payments: PaymentRecord[]) {
  try {
    localStorage.setItem(DEMO_PAYMENTS_KEY, JSON.stringify(payments));
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event('gear95-demo-sync'));
}

export type SessionKickReason = 'another-device' | 'blocked' | null;

interface AuthContextValue {
  user: SaasUserProfile | null;
  loading: boolean;
  emailVerified: boolean;
  isOnline: boolean;
  isProActive: boolean;
  isDemoMode: boolean;
  completingGoogleAuth: boolean;
  sessionKickedReason: SessionKickReason;
  clearSessionKickedReason: () => void;
  showAuthModal: boolean;
  setShowAuthModal: (open: boolean) => void;
  openAuthModal: (promptUpgradeAfter?: boolean) => void;
  upgradeAfterAuth: boolean;
  setUpgradeAfterAuth: (open: boolean) => void;
  showUpgradeModal: boolean;
  setShowUpgradeModal: (open: boolean) => void;
  showReferralModal: boolean;
  setShowReferralModal: (open: boolean) => void;
  showLogoutConfirm: boolean;
  setShowLogoutConfirm: (open: boolean) => void;
  requestSignOut: () => void;
  syncReferralProgress: () => Promise<{ referralCount: number; rewardGranted: boolean }>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  requireAuthForAction: () => boolean;
  consumeTrialOrRequirePro: () => Promise<boolean>;
  activateProSubscription: (
    paymentId: string,
    method: 'razorpay' | 'demo',
    orderId?: string,
    planId?: SubscriptionPlanId
  ) => Promise<void>;
  siteAnnouncement: GlobalAnnouncementConfig;
  updateSiteAnnouncement: (cfg: Omit<GlobalAnnouncementConfig, 'updatedAt'>) => Promise<void>;
  deleteSiteAnnouncement: () => Promise<void>;
  // Paginated Admin methods (Million-User Scale)
  fetchAdminUsersPage: (
    cursor?: QueryDocumentSnapshot | null,
    searchEmail?: string
  ) => Promise<{
    users: SaasUserProfile[];
    nextCursor: QueryDocumentSnapshot | null;
    hasMore: boolean;
  }>;
  subscribeAdminPaymentsAndAlerts: (
    onPayments: (payments: PaymentRecord[]) => void,
    onAlerts: (alerts: SystemAlertRecord[]) => void
  ) => () => void;
  adminResolveAlert: (alertId: string) => Promise<void>;
  adminClearAllAlerts: () => Promise<void>;
  adminGrantPro: (uid: string, days?: number) => Promise<void>;
  adminResetFreeTrials: (uid: string) => Promise<void>;
  adminRevokePro: (uid: string) => Promise<void>;
  adminToggleBlock: (uid: string, blocked: boolean) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SaasUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => isDeviceOnline());
  const [completingGoogleAuth, setCompletingGoogleAuth] = useState(false);
  const [sessionKickedReason, setSessionKickedReason] = useState<SessionKickReason>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [upgradeAfterAuth, setUpgradeAfterAuth] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showReferralModal, setShowReferralModal] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [siteAnnouncement, setSiteAnnouncement] = useState<GlobalAnnouncementConfig>(() =>
    readDemoSiteConfig()
  );

  useEffect(() => {
    setTrackerContext({ userEmail: user?.email || 'Guest' });
  }, [user?.email]);

  const writingSessionRef = useRef(false);
  const pendingAuthActionRef = useRef<Promise<void> | null>(null);
  const pendingNativeOAuthRef = useRef<{
    resolve: () => void;
    reject: (err: Error) => void;
    settled: boolean;
    callbackReceived: boolean;
    graceTimer: number | null;
  } | null>(null);
  const handledCallbackUrlsRef = useRef<Set<string>>(new Set());
  const localSessionIdRef = useRef<string | null>(
    typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_SESSION_KEY) : null
  );

  useEffect(() => {
    captureReferralFromUrl();
    try {
      localStorage.removeItem(LEGACY_GUEST_TRIALS_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Global Announcement Banner: bypasses 10-min cache on hard refresh, reload, or immediate publish
  useEffect(() => {
    const syncLocal = () => setSiteAnnouncement(readDemoSiteConfig());
    syncLocal();
    window.addEventListener('gear95-site-config-sync', syncLocal);
    window.addEventListener('storage', syncLocal);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(SITE_CONFIG_CHANNEL);
        bc.onmessage = (ev) => {
          if (ev.data && typeof ev.data === 'object') {
            setSiteAnnouncement(normalizeSiteAnnouncement(ev.data as Record<string, unknown>));
          }
        };
      } catch {
        bc = null;
      }
    }

    let lastBannerSyncAt = 0;
    const fetchLatestSiteBanner = async (force = false) => {
      if (!isFirebaseConfigured || !db || !isDeviceOnline()) return;
      const now = Date.now();
      if (!force && now - lastBannerSyncAt < 30_000) return;
      lastBannerSyncAt = now;
      try {
        const siteRef = doc(db, 'config', 'site');
        const snap = await getDocFromServer(siteRef).catch(() => getDoc(siteRef));
        if (!snap.exists()) {
          setSiteAnnouncement(DEFAULT_SITE_ANNOUNCEMENT);
          writeDemoSiteConfig(DEFAULT_SITE_ANNOUNCEMENT, false);
          return;
        }
        const cfg = normalizeSiteAnnouncement(snap.data() as Record<string, unknown>);
        setSiteAnnouncement(cfg);
        writeDemoSiteConfig(cfg, false);
      } catch {
        // ignore if config/site doesn't exist yet or offline
      }
    };

    void fetchLatestSiteBanner(true);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchLatestSiteBanner(false);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.removeEventListener('gear95-site-config-sync', syncLocal);
      window.removeEventListener('storage', syncLocal);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      bc?.close();
    };
  }, []);

  const openAuthModal = useCallback((promptUpgradeAfter = false) => {
    setUpgradeAfterAuth(promptUpgradeAfter);
    setShowAuthModal(true);
  }, []);

  const isProActive = Boolean(
    user && !user.isBlocked && user.subscriptionExpiry && user.subscriptionExpiry > Date.now()
  );

  const flushPendingTrialSync = useCallback(async (uid?: string) => {
    if (!isFirebaseConfigured || !db || !isDeviceOnline()) return;
    const targetUid = uid || auth?.currentUser?.uid || readCachedAuth()?.user.uid;
    if (!targetUid) return;
    const pending = readPendingTrialSync(targetUid);
    if (pending <= 0) return;

    try {
      const ref = doc(db, 'users', targetUid);
      const snap = await getDoc(ref);
      const data = snap.exists() ? snap.data() : {};
      const current = normalizeTrialCounts(data.trialsUsed, data.freeUsesRemaining);
      const nextUsed = Math.min(MAX_FREE_TRIALS, current.trialsUsed + pending);
      const nextRemaining = Math.max(0, MAX_FREE_TRIALS - nextUsed);
      await updateDoc(ref, {
        trialsUsed: nextUsed,
        freeUsesRemaining: nextRemaining,
      });
      clearPendingTrialSync();
    } catch {
      // keep pending count to retry on next online event
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void flushPendingTrialSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushPendingTrialSync]);

  const upsertFirestoreUserOnLogin = useCallback(
    async (fbUser: User, explicitName?: string): Promise<SaasUserProfile | null> => {
      if (!db) return null;
      const newSessionId = generateSessionId();
      localSessionIdRef.current = newSessionId;
      localStorage.setItem(LOCAL_SESSION_KEY, newSessionId);

      writingSessionRef.current = true;
      try {
        const ref = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(ref);
        const now = Date.now();
        const fullName = explicitName?.trim() || '';
        const resolvedPhotoURL = fbUser.photoURL || null;

        if (!snap.exists()) {
          const pendingReferrer = getPendingReferralUid();
          const validReferrer =
            pendingReferrer && pendingReferrer !== fbUser.uid ? pendingReferrer : null;
          const fresh: SaasUserProfile = {
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName:
              fbUser.displayName ||
              fullName ||
              fbUser.email?.split('@')[0] ||
              'Gear95 User',
            photoURL: resolvedPhotoURL,
            deviceSessionId: newSessionId,
            trialsUsed: 0,
            freeUsesRemaining: MAX_FREE_TRIALS,
            subscriptionExpiry: null,
            isBlocked: false,
            createdAt: now,
            lastLoginAt: now,
            referredBy: validReferrer,
            referralCount: 0,
            referralRewardsGranted: 0,
          };
          await setDoc(ref, fresh, { merge: true });
          if (validReferrer) {
            clearPendingReferralUid();
            await setDoc(
              doc(db, 'referrals', fbUser.uid),
              {
                referrerUid: validReferrer,
                referredUid: fbUser.uid,
                referredEmail: fbUser.email || '',
                createdAt: now,
              },
              { merge: true }
            ).catch(() => undefined);
          }
          return fresh;
        } else {
          const existing = snap.data();
          const resolvedDisplayName =
            fbUser.displayName ||
            fullName ||
            (existing.displayName as string) ||
            fbUser.email?.split('@')[0] ||
            'Gear95 User';
          const resolvedExistingPhoto =
            fbUser.photoURL || (existing.photoURL as string) || null;
          const counts = normalizeTrialCounts(
            existing.trialsUsed,
            existing.freeUsesRemaining
          );

          await setDoc(
            ref,
            {
              email: fbUser.email || (existing.email as string) || '',
              displayName: resolvedDisplayName,
              photoURL: resolvedExistingPhoto,
              deviceSessionId: newSessionId,
              trialsUsed: counts.trialsUsed,
              freeUsesRemaining: counts.freeUsesRemaining,
              lastLoginAt: now,
            },
            { merge: true }
          );

          return {
            uid: fbUser.uid,
            email: fbUser.email || (existing.email as string) || '',
            displayName: resolvedDisplayName,
            photoURL: resolvedExistingPhoto,
            deviceSessionId: newSessionId,
            trialsUsed: counts.trialsUsed,
            freeUsesRemaining: counts.freeUsesRemaining,
            subscriptionExpiry: toMillis(existing.subscriptionExpiry),
            subscriptionPlan: (existing.subscriptionPlan as SubscriptionPlanId) || null,
            isBlocked: Boolean(existing.isBlocked),
            createdAt: toMillis(existing.createdAt) || now,
            lastLoginAt: now,
            referredBy: (existing.referredBy as string) || null,
            referralCount: Number(existing.referralCount || 0),
            referralRewardsGranted: Number(existing.referralRewardsGranted || 0),
          };
        }
      } finally {
        writingSessionRef.current = false;
      }
    },
    []
  );

  const completeLoginWithUser = useCallback(
    async (fbUser: User, explicitName?: string) => {
      const profile = await upsertFirestoreUserOnLogin(fbUser, explicitName);
      if (!profile) return;

      if (profile.isBlocked) {
        if (auth) {
          await signOut(auth).catch(() => undefined);
        }
        localStorage.removeItem(LOCAL_SESSION_KEY);
        clearCachedAuth();
        clearPendingTrialSync();
        localSessionIdRef.current = null;
        setSessionKickedReason('blocked');
        setUser(null);
        setEmailVerified(false);
        setLoading(false);
        throw new Error('This account has been blocked by an administrator.');
      }

      const verified = isUserEmailVerified(fbUser);
      setEmailVerified(verified);
      setUser(profile);
      if (verified) {
        writeCachedAuth(profile, true);
      } else {
        clearCachedAuth();
      }
      setLoading(false);
    },
    [upsertFirestoreUserOnLogin]
  );

  const runTrackedAuthAction = useCallback(async (action: () => Promise<void>) => {
    const promise = action();
    pendingAuthActionRef.current = promise;
    try {
      await promise;
    } finally {
      if (pendingAuthActionRef.current === promise) {
        pendingAuthActionRef.current = null;
      }
    }
  }, []);

  // Firebase Auth & Real-Time Firestore Single-Device Lock Listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) {
      // Local Demo Mode initialization
      const demoUid = localStorage.getItem(DEMO_CURRENT_UID_KEY);
      if (demoUid) {
        const found = readDemoUsers().find((u) => u.uid === demoUid) || null;
        if (found?.isBlocked) {
          localStorage.removeItem(DEMO_CURRENT_UID_KEY);
          setSessionKickedReason('blocked');
          setUser(null);
          setEmailVerified(false);
        } else {
          setUser(found);
          setEmailVerified(Boolean(found));
        }
      }
      setLoading(false);

      const onDemoSync = () => {
        const activeUid = localStorage.getItem(DEMO_CURRENT_UID_KEY);
        if (!activeUid) {
          setUser(null);
          return;
        }
        const found = readDemoUsers().find((u) => u.uid === activeUid) || null;
        if (!found) {
          setUser(null);
          return;
        }
        if (found.isBlocked) {
          localStorage.removeItem(DEMO_CURRENT_UID_KEY);
          setSessionKickedReason('blocked');
          setUser(null);
          return;
        }
        if (
          localSessionIdRef.current &&
          found.deviceSessionId &&
          found.deviceSessionId !== localSessionIdRef.current
        ) {
          localStorage.removeItem(DEMO_CURRENT_UID_KEY);
          localStorage.removeItem(LOCAL_SESSION_KEY);
          setSessionKickedReason('another-device');
          setUser(null);
          return;
        }
        setUser(found);
      };

      window.addEventListener('gear95-demo-sync', onDemoSync);
      window.addEventListener('storage', onDemoSync);
      return () => {
        window.removeEventListener('gear95-demo-sync', onDemoSync);
        window.removeEventListener('storage', onDemoSync);
      };
    }

    let isMounted = true;
    let refreshTimer: number | null = null;

    const redirectCheckPromise = isDeviceOnline()
      ? getRedirectResult(auth)
          .then(async (result) => {
            if (result?.user && isMounted) {
              await completeLoginWithUser(result.user);
            }
          })
          .catch(() => undefined)
      : Promise.resolve();

    pendingAuthActionRef.current = redirectCheckPromise;
    void redirectCheckPromise.finally(() => {
      if (pendingAuthActionRef.current === redirectCheckPromise) {
        pendingAuthActionRef.current = null;
      }
    });

    const cachedOnBoot = readCachedAuth();
    if (
      cachedOnBoot &&
      cachedOnBoot.emailVerified &&
      localSessionIdRef.current &&
      cachedOnBoot.user.deviceSessionId === localSessionIdRef.current &&
      (!isDeviceOnline() || isCachedAuthFresh(cachedOnBoot, cachedOnBoot.user.uid))
    ) {
      setUser(cachedOnBoot.user);
      setEmailVerified(true);
      setLoading(false);
    }

    const syncUserDocOnce = async (
      fbUser: User,
      fallbackCached: CachedAuthPayload | null
    ) => {
      if (!isMounted || !db || !auth || auth.currentUser?.uid !== fbUser.uid) return;
      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        if (!isMounted || auth.currentUser?.uid !== fbUser.uid) return;

        if (!snap.exists()) {
          if (isDeviceOnline() && !writingSessionRef.current) {
            const profile = await upsertFirestoreUserOnLogin(fbUser);
            if (!isMounted || auth.currentUser?.uid !== fbUser.uid) return;
            if (profile && !profile.isBlocked) {
              setUser(profile);
              if (isUserEmailVerified(fbUser)) {
                writeCachedAuth(profile, true);
              }
            }
          }
          setLoading(false);
          return;
        }

        const data = snap.data();
        const pendingTrials = readPendingTrialSync(fbUser.uid);
        const baseCounts = normalizeTrialCounts(data.trialsUsed, data.freeUsesRemaining);
        const trialsUsed = Math.min(MAX_FREE_TRIALS, baseCounts.trialsUsed + pendingTrials);
        const freeUsesRemaining = Math.max(0, MAX_FREE_TRIALS - trialsUsed);
        const parsed: SaasUserProfile = {
          uid: fbUser.uid,
          email: (data.email as string) || fbUser.email || '',
          displayName: (data.displayName as string) || fbUser.displayName || 'Gear95 User',
          photoURL: (data.photoURL as string) || fbUser.photoURL || null,
          deviceSessionId: (data.deviceSessionId as string) || '',
          trialsUsed,
          freeUsesRemaining,
          subscriptionExpiry: toMillis(data.subscriptionExpiry),
          subscriptionPlan: (data.subscriptionPlan as SubscriptionPlanId) || null,
          isBlocked: Boolean(data.isBlocked),
          createdAt: toMillis(data.createdAt) || Date.now(),
          lastLoginAt: toMillis(data.lastLoginAt) || Date.now(),
          referredBy: (data.referredBy as string) || null,
          referralCount: Number(data.referralCount || 0),
          referralRewardsGranted: Number(data.referralRewardsGranted || 0),
        };

        if (parsed.isBlocked) {
          signOut(auth).catch(() => undefined);
          localStorage.removeItem(LOCAL_SESSION_KEY);
          clearCachedAuth();
          clearPendingTrialSync();
          localSessionIdRef.current = null;
          setSessionKickedReason('blocked');
          setUser(null);
          setEmailVerified(false);
          setLoading(false);
          return;
        }

        if (
          parsed.deviceSessionId &&
          localSessionIdRef.current &&
          parsed.deviceSessionId !== localSessionIdRef.current
        ) {
          signOut(auth).catch(() => undefined);
          localStorage.removeItem(LOCAL_SESSION_KEY);
          clearCachedAuth();
          clearPendingTrialSync();
          localSessionIdRef.current = null;
          setSessionKickedReason('another-device');
          setUser(null);
          setEmailVerified(false);
          setLoading(false);
          return;
        }

        const currentlyVerified = isUserEmailVerified(fbUser);
        setEmailVerified(currentlyVerified);
        setUser(parsed);
        if (currentlyVerified) {
          writeCachedAuth(parsed, true);
        }
        setLoading(false);
      } catch {
        if (fallbackCached) {
          setUser(fallbackCached.user);
        }
        if (isMounted) setLoading(false);
      }
    };

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
        refreshTimer = null;
      }

      if (!fbUser) {
        clearCachedAuth();
        clearPendingTrialSync();
        setUser(null);
        setEmailVerified(false);
        setLoading(false);
        return;
      }

      const verified = isUserEmailVerified(fbUser);
      setEmailVerified(verified);

      if (pendingAuthActionRef.current) {
        let actionFailed = false;
        await pendingAuthActionRef.current.catch(() => {
          actionFailed = true;
        });
        if (!isMounted || actionFailed || auth.currentUser?.uid !== fbUser.uid) {
          return;
        }
      }

      const cached = readCachedAuth();
      const hasMatchingCache = Boolean(
        cached && cached.user.uid === fbUser.uid && cached.emailVerified && verified
      );
      const cacheIsFresh =
        hasMatchingCache &&
        isCachedAuthFresh(cached, fbUser.uid) &&
        Boolean(localSessionIdRef.current) &&
        cached?.user.deviceSessionId === localSessionIdRef.current;

      if (hasMatchingCache && cached && (cacheIsFresh || !isDeviceOnline())) {
        setUser(cached.user);
        setLoading(false);
        if (!isDeviceOnline()) return;

        void flushPendingTrialSync(fbUser.uid);
        const remainingTtl = Math.max(
          15000,
          PROFILE_CACHE_TTL_MS - (Date.now() - cached.cachedAt)
        );
        refreshTimer = window.setTimeout(() => {
          void syncUserDocOnce(fbUser, cached);
        }, remainingTtl);
        return;
      }

      if (!localSessionIdRef.current) {
        if (!isDeviceOnline() && hasMatchingCache && cached) {
          localSessionIdRef.current = cached.user.deviceSessionId;
          setUser(cached.user);
          setLoading(false);
          return;
        }
        try {
          const profile = await upsertFirestoreUserOnLogin(fbUser);
          if (!isMounted || auth.currentUser?.uid !== fbUser.uid) {
            return;
          }
          if (profile) {
            if (profile.isBlocked) {
              signOut(auth!).catch(() => undefined);
              localStorage.removeItem(LOCAL_SESSION_KEY);
              clearCachedAuth();
              clearPendingTrialSync();
              localSessionIdRef.current = null;
              setSessionKickedReason('blocked');
              setUser(null);
              setEmailVerified(false);
              setLoading(false);
              return;
            }
            setUser(profile);
            if (verified) {
              writeCachedAuth(profile, true);
            }
            setLoading(false);
          }
        } catch {
          if (isMounted) setLoading(false);
        }
        return;
      }

      if (isDeviceOnline()) {
        void flushPendingTrialSync(fbUser.uid);
        await syncUserDocOnce(fbUser, hasMatchingCache ? cached : null);
        refreshTimer = window.setTimeout(() => {
          void syncUserDocOnce(fbUser, readCachedAuth());
        }, PROFILE_CACHE_TTL_MS);
      } else {
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      unsubAuth();
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
    };
  }, [completeLoginWithUser, upsertFirestoreUserOnLogin, flushPendingTrialSync]);

  const demoLoginOrCreate = (email: string, displayName: string, uidPrefix = 'demo') => {
    const cleanEmail = email.trim().toLowerCase();
    const users = readDemoUsers();
    const newSessionId = generateSessionId();
    localSessionIdRef.current = newSessionId;
    localStorage.setItem(LOCAL_SESSION_KEY, newSessionId);

    let target = users.find((u) => u.email.toLowerCase() === cleanEmail);
    const now = Date.now();
    if (!target) {
      const pendingReferrer = getPendingReferralUid();
      const validReferrer = pendingReferrer || null;
      const newUid = `${uidPrefix}-${now}-${Math.random().toString(36).slice(2, 6)}`;
      target = {
        uid: newUid,
        email: cleanEmail,
        displayName: displayName.trim() || cleanEmail.split('@')[0],
        photoURL: null,
        deviceSessionId: newSessionId,
        trialsUsed: 0,
        freeUsesRemaining: MAX_FREE_TRIALS,
        subscriptionExpiry: null,
        isBlocked: false,
        createdAt: now,
        lastLoginAt: now,
        referredBy: validReferrer && validReferrer !== newUid ? validReferrer : null,
        referralCount: 0,
        referralRewardsGranted: 0,
      };
      if (target.referredBy) {
        clearPendingReferralUid();
      }
      const nextUsers = [target, ...users].map((u) => {
        if (target?.referredBy && u.uid === target.referredBy) {
          const nextCount = (u.referralCount || 0) + 1;
          const prevGranted = u.referralRewardsGranted || 0;
          const earnedCycles = Math.floor(nextCount / REFERRAL_TARGET_COUNT);
          const extraMonths = Math.max(0, earnedCycles - prevGranted);
          const baseExp = Math.max(now, u.subscriptionExpiry || 0);
          return {
            ...u,
            referralCount: nextCount,
            referralRewardsGranted: earnedCycles,
            subscriptionExpiry: extraMonths > 0 ? baseExp + extraMonths * ONE_MONTH_MS : u.subscriptionExpiry,
          };
        }
        return u;
      });
      writeDemoUsers(nextUsers);
    } else {
      if (target.isBlocked) {
        throw new Error('This account has been blocked by an administrator.');
      }
      target = {
        ...target,
        displayName: displayName || target.displayName,
        deviceSessionId: newSessionId,
        lastLoginAt: now,
      };
      writeDemoUsers(users.map((u) => (u.uid === target!.uid ? target! : u)));
    }

    localStorage.setItem(DEMO_CURRENT_UID_KEY, target.uid);
    setEmailVerified(true);
    setUser(target);
  };

  const settlePendingNativeOAuth = useCallback((err?: unknown) => {
    const pending = pendingNativeOAuthRef.current;
    if (!pending || pending.settled) return;
    pending.settled = true;
    if (pending.graceTimer !== null) {
      window.clearTimeout(pending.graceTimer);
      pending.graceTimer = null;
    }
    pendingNativeOAuthRef.current = null;
    if (err !== undefined) {
      pending.reject(err instanceof Error ? err : new Error(String(err || 'Google Sign-In failed.')));
    } else {
      pending.resolve();
    }
  }, []);

  const handleNativeAuthCallback = useCallback(
    async (rawUrl: string) => {
      if (!rawUrl || !rawUrl.toLowerCase().startsWith(NATIVE_AUTH_CALLBACK_PREFIX)) {
        return;
      }
      if (handledCallbackUrlsRef.current.has(rawUrl)) {
        return;
      }
      try {
        if (localStorage.getItem(LAST_OAUTH_CALLBACK_KEY) === rawUrl) {
          handledCallbackUrlsRef.current.add(rawUrl);
          return;
        }
        localStorage.setItem(LAST_OAUTH_CALLBACK_KEY, rawUrl);
      } catch {
        // ignore storage failures
      }
      handledCallbackUrlsRef.current.add(rawUrl);

      const activePending = pendingNativeOAuthRef.current;
      if (activePending) {
        activePending.callbackReceived = true;
        if (activePending.graceTimer !== null) {
          window.clearTimeout(activePending.graceTimer);
          activePending.graceTimer = null;
        }
      }

      let idToken = '';
      let accessToken = '';
      let authError = '';
      try {
        const parsed = new URL(rawUrl);
        idToken = parsed.searchParams.get('idToken') || '';
        accessToken = parsed.searchParams.get('accessToken') || '';
        authError = parsed.searchParams.get('error') || '';
        if (!idToken && !accessToken && !authError && parsed.hash) {
          const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
          idToken = hashParams.get('idToken') || '';
          accessToken = hashParams.get('accessToken') || '';
          authError = hashParams.get('error') || '';
        }
      } catch {
        await Browser.close().catch(() => undefined);
        settlePendingNativeOAuth(new Error('Invalid Google authentication callback URL.'));
        return;
      }

      if (authError) {
        await Browser.close().catch(() => undefined);
        const err =
          authError === 'USER_CANCELLED'
            ? new Error('Google Sign-In was cancelled.')
            : new Error(authError);
        settlePendingNativeOAuth(err);
        return;
      }

      if (!idToken && !accessToken) {
        await Browser.close().catch(() => undefined);
        settlePendingNativeOAuth(
          new Error('Google Sign-In did not return an authentication token. Please try again.')
        );
        return;
      }

      if (!isFirebaseConfigured || !auth) {
        await Browser.close().catch(() => undefined);
        settlePendingNativeOAuth(new Error('Firebase Authentication is not configured.'));
        return;
      }

      setCompletingGoogleAuth(true);
      await Browser.close().catch(() => undefined);

      const finishCredentialSignIn = async () => {
        const credential = GoogleAuthProvider.credential(idToken || null, accessToken || null);
        const cred = await signInWithCredential(auth, credential);
        await completeLoginWithUser(cred.user);
      };

      try {
        if (pendingNativeOAuthRef.current && !pendingNativeOAuthRef.current.settled) {
          await finishCredentialSignIn();
          settlePendingNativeOAuth();
        } else {
          await runTrackedAuthAction(finishCredentialSignIn);
        }
      } catch (err) {
        settlePendingNativeOAuth(formatAuthError(err));
      } finally {
        setCompletingGoogleAuth(false);
      }
    },
    [completeLoginWithUser, runTrackedAuthAction, settlePendingNativeOAuth]
  );

  // Native deep link, cold-start launchUrl & appStateChange resume listener
  useEffect(() => {
    if (!isNativeApp()) return;
    let mounted = true;
    let urlListener: { remove: () => Promise<void> } | null = null;
    let appStateListener: { remove: () => Promise<void> } | null = null;
    let browserListener: { remove: () => Promise<void> } | null = null;

    const checkLaunchUrl = () => {
      CapApp.getLaunchUrl()
        .then((launch) => {
          if (mounted && launch?.url) {
            void handleNativeAuthCallback(launch.url);
          }
        })
        .catch(() => undefined);
    };

    checkLaunchUrl();

    CapApp.addListener('appUrlOpen', ({ url }) => {
      if (mounted && url) {
        void handleNativeAuthCallback(url);
      }
    }).then((handle) => {
      if (mounted) urlListener = handle;
      else void handle.remove();
    });

    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (mounted && isActive) {
        checkLaunchUrl();
      }
    }).then((handle) => {
      if (mounted) appStateListener = handle;
      else void handle.remove();
    });

    Browser.addListener('browserFinished', () => {
      checkLaunchUrl();
      const pending = pendingNativeOAuthRef.current;
      if (!pending || pending.settled || pending.callbackReceived || pending.graceTimer !== null) {
        return;
      }
      pending.graceTimer = window.setTimeout(() => {
        checkLaunchUrl();
        window.setTimeout(() => {
          const latest = pendingNativeOAuthRef.current;
          if (latest && !latest.settled && !latest.callbackReceived) {
            settlePendingNativeOAuth(new Error('Google Sign-In was cancelled before completing.'));
          }
        }, 150);
      }, 2500);
    }).then((handle) => {
      if (mounted) browserListener = handle;
      else void handle.remove();
    });

    return () => {
      mounted = false;
      void urlListener?.remove();
      void appStateListener?.remove();
      void browserListener?.remove();
    };
  }, [handleNativeAuthCallback, settlePendingNativeOAuth]);

  const signInWithGoogle = async () => {
    setSessionKickedReason(null);
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      demoLoginOrCreate('demo.user@gear95.app', 'Gear95 Demo User', 'google');
      return;
    }
    if (!isDeviceOnline()) {
      throw new Error('Internet connection is required to sign in with Google.');
    }

    const shouldFallbackToRedirect = (err: unknown): boolean => {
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
    };

    try {
      await runTrackedAuthAction(async () => {
        if (isNativeApp()) {
          if (pendingNativeOAuthRef.current && !pendingNativeOAuthRef.current.settled) {
            settlePendingNativeOAuth(new Error('Replaced by a new Google Sign-In request.'));
          }

          const waitForNativeCallback = new Promise<void>((resolve, reject) => {
            pendingNativeOAuthRef.current = {
              resolve,
              reject,
              settled: false,
              callbackReceived: false,
              graceTimer: null,
            };
          });

          try {
            await Browser.open({
              url: NATIVE_AUTH_URL,
              toolbarColor: '#2563EB',
              presentationStyle: 'fullscreen',
            });
          } catch (openErr) {
            settlePendingNativeOAuth(openErr);
          }

          await waitForNativeCallback;
          return;
        }

        try {
          const cred = await signInWithPopup(auth, googleProvider);
          await completeLoginWithUser(cred.user);
        } catch (popupErr) {
          if (!shouldFallbackToRedirect(popupErr)) {
            throw popupErr;
          }
          await signInWithRedirect(auth, googleProvider);
        }
      });
    } catch (err) {
      throw formatAuthError(err);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setSessionKickedReason(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    if (!isFirebaseConfigured || !auth) {
      demoLoginOrCreate(cleanEmail, cleanEmail.split('@')[0], 'email');
      return;
    }
    if (!isDeviceOnline()) {
      throw new Error('Internet connection is required to sign in.');
    }
    try {
      await runTrackedAuthAction(async () => {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        await completeLoginWithUser(cred.user);
      });
    } catch (err) {
      throw formatAuthError(err);
    }
  };

  const signUpWithEmail = async (email: string, password: string, displayName: string) => {
    setSessionKickedReason(null);
    const cleanEmail = email.trim();
    const cleanName = displayName.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    if (!isFirebaseConfigured || !auth) {
      demoLoginOrCreate(cleanEmail, cleanName, 'email');
      return;
    }
    if (!isDeviceOnline()) {
      throw new Error('Internet connection is required to create an account.');
    }
    try {
      await runTrackedAuthAction(async () => {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const resolvedName = cleanName || cleanEmail.split('@')[0] || 'Gear95 User';
        await updateProfile(cred.user, { displayName: resolvedName }).catch(
          () => undefined
        );
        await sendEmailVerification(cred.user).catch(() => undefined);
        await completeLoginWithUser(cred.user, resolvedName);
      });
    } catch (err) {
      throw formatAuthError(err);
    }
  };

  const sendPasswordReset = async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error('Please enter your email address.');
    }
    if (!isFirebaseConfigured || !auth) {
      return;
    }
    if (!isDeviceOnline()) {
      throw new Error('Internet connection is required to reset your password.');
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err) {
      throw formatAuthError(err);
    }
  };

  const resendVerificationEmail = async () => {
    if (!isFirebaseConfigured || !auth || !auth.currentUser) {
      return;
    }
    if (!isDeviceOnline()) {
      throw new Error('Internet connection is required to resend the verification email.');
    }
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw formatAuthError(err);
    }
  };

  const refreshEmailVerification = async (): Promise<boolean> => {
    if (!isFirebaseConfigured || !auth || !auth.currentUser) {
      return true;
    }
    if (!isDeviceOnline()) {
      throw new Error('Internet connection is required to check verification status.');
    }
    try {
      await reload(auth.currentUser);
      const verified = isUserEmailVerified(auth.currentUser);
      setEmailVerified(verified);
      if (verified && user) {
        writeCachedAuth(user, true);
      }
      return verified;
    } catch (err) {
      throw formatAuthError(err);
    }
  };

  const signOutUser = async () => {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    clearCachedAuth();
    clearPendingTrialSync();
    localSessionIdRef.current = null;
    if (!isFirebaseConfigured || !auth) {
      localStorage.removeItem(DEMO_CURRENT_UID_KEY);
      setUser(null);
      setEmailVerified(false);
      return;
    }
    await signOut(auth);
    setUser(null);
    setEmailVerified(false);
  };

  const requireAuthForAction = useCallback((): boolean => {
    if (!user) {
      setUpgradeAfterAuth(false);
      setShowAuthModal(true);
      return false;
    }

    if (user.isBlocked) {
      setSessionKickedReason('blocked');
      void signOutUser();
      return false;
    }

    if (!emailVerified) {
      setUpgradeAfterAuth(user.freeUsesRemaining <= 0);
      setShowAuthModal(true);
      return false;
    }

    return true;
  }, [user, emailVerified]);

  const consumeTrialOrRequirePro = async (): Promise<boolean> => {
    // Require logged-in & verified account before any trial or edit/convert/scan/export action
    if (!requireAuthForAction() || !user) {
      return false;
    }

    // Active Pro subscription -> unlimited access (100% offline-capable)
    if (user.subscriptionExpiry && user.subscriptionExpiry > Date.now()) {
      return true;
    }

    const currentCounts = normalizeTrialCounts(user.trialsUsed, user.freeUsesRemaining);

    // 2 free logged-in trials tracked on users/{uid}.trialsUsed (max 2)
    if (currentCounts.trialsUsed < MAX_FREE_TRIALS) {
      const nextUsed = currentCounts.trialsUsed + 1;
      const nextRemaining = Math.max(0, MAX_FREE_TRIALS - nextUsed);
      const updatedUser: SaasUserProfile = {
        ...user,
        trialsUsed: nextUsed,
        freeUsesRemaining: nextRemaining,
      };
      setUser(updatedUser);
      if (emailVerified) {
        writeCachedAuth(updatedUser, true);
      }

      if (isFirebaseConfigured && db) {
        if (isDeviceOnline()) {
          try {
            await updateDoc(doc(db, 'users', user.uid), {
              trialsUsed: nextUsed,
              freeUsesRemaining: nextRemaining,
            });
          } catch {
            const pending = readPendingTrialSync(user.uid);
            writePendingTrialSync(user.uid, pending + 1);
          }
        } else {
          const pending = readPendingTrialSync(user.uid);
          writePendingTrialSync(user.uid, pending + 1);
        }
      } else {
        const users = readDemoUsers().map((u) =>
          u.uid === user.uid
            ? { ...u, trialsUsed: nextUsed, freeUsesRemaining: nextRemaining }
            : u
        );
        writeDemoUsers(users);
      }
      return true;
    }

    // After 2 logged-in trials are used, open ₹19/Year Razorpay Pro modal on 3rd action
    setShowUpgradeModal(true);
    return false;
  };

  const activateProSubscription = async (
    paymentId: string,
    method: 'razorpay' | 'demo',
    orderId?: string,
    planId: SubscriptionPlanId = 'yearly_149'
  ) => {
    if (!user) return;
    const isMonthly = planId === 'monthly_19';
    const durationMs = isMonthly ? ONE_MONTH_MS : ONE_YEAR_MS;
    const amountInr = isMonthly ? 19 : 149;
    const amountPaise = isMonthly ? 1900 : 14900;

    const baseTime = Math.max(Date.now(), user.subscriptionExpiry || 0);
    const newExpiry = baseTime + durationMs;

    const updatedUser: SaasUserProfile = {
      ...user,
      subscriptionExpiry: newExpiry,
      subscriptionPlan: planId,
    };

    // Immediately update React state & local cache so isProActive unlocks without refresh
    setUser(updatedUser);
    if (emailVerified) {
      writeCachedAuth(updatedUser, true);
    }

    const paymentPayload: Omit<PaymentRecord, 'id'> = {
      uid: user.uid,
      email: user.email,
      amountInr,
      amountPaise,
      planId,
      razorpayPaymentId: paymentId,
      ...(orderId ? { razorpayOrderId: orderId } : {}),
      method,
      status: 'captured',
      createdAt: Date.now(),
    };

    if (isFirebaseConfigured && db) {
      await Promise.all([
        updateDoc(doc(db, 'users', user.uid), {
          subscriptionExpiry: newExpiry,
          subscriptionPlan: planId,
        }),
        addDoc(collection(db, 'payments'), paymentPayload),
      ]);
    } else {
      const users = readDemoUsers().map((u) =>
        u.uid === user.uid
          ? { ...u, subscriptionExpiry: newExpiry, subscriptionPlan: planId }
          : u
      );
      writeDemoUsers(users);
      const payments = readDemoPayments();
      writeDemoPayments([
        { id: `pay-${Date.now()}`, ...paymentPayload },
        ...payments,
      ]);
    }
    setShowUpgradeModal(false);
  };

  const syncReferralProgress = useCallback(async (): Promise<{
    referralCount: number;
    rewardGranted: boolean;
  }> => {
    if (!user) return { referralCount: 0, rewardGranted: false };

    if (!isFirebaseConfigured || !db) {
      const users = readDemoUsers();
      const totalRefs = users.filter((u) => u.referredBy === user.uid).length;
      const prevGranted = user.referralRewardsGranted || 0;
      const earnedCycles = Math.floor(totalRefs / REFERRAL_TARGET_COUNT);
      const extraCycles = Math.max(0, earnedCycles - prevGranted);
      const now = Date.now();
      const baseExpiry = Math.max(now, user.subscriptionExpiry || 0);
      const nextExpiry =
        extraCycles > 0 ? baseExpiry + extraCycles * ONE_MONTH_MS : user.subscriptionExpiry;

      const updated: SaasUserProfile = {
        ...user,
        referralCount: totalRefs,
        referralRewardsGranted: Math.max(prevGranted, earnedCycles),
        subscriptionExpiry: nextExpiry,
      };
      setUser(updated);
      writeDemoUsers(users.map((u) => (u.uid === user.uid ? updated : u)));
      return { referralCount: totalRefs, rewardGranted: extraCycles > 0 };
    }

    if (!isDeviceOnline()) {
      return { referralCount: user.referralCount || 0, rewardGranted: false };
    }

    try {
      const referredIds = new Set<string>();
      const [refSnap, usersRefSnap] = await Promise.all([
        getDocs(query(collection(db, 'referrals'), where('referrerUid', '==', user.uid))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'users'), where('referredBy', '==', user.uid))).catch(
          () => null
        ),
      ]);

      refSnap?.docs.forEach((d) => {
        if (d.id && d.id !== user.uid) referredIds.add(d.id);
      });
      usersRefSnap?.docs.forEach((d) => {
        if (d.id && d.id !== user.uid) referredIds.add(d.id);
      });

      const validCount = Math.max(user.referralCount || 0, referredIds.size);
      const prevGranted = user.referralRewardsGranted || 0;
      const earnedCycles = Math.floor(validCount / REFERRAL_TARGET_COUNT);
      const extraCycles = Math.max(0, earnedCycles - prevGranted);
      const now = Date.now();
      const baseExpiry = Math.max(now, user.subscriptionExpiry || 0);
      const nextExpiry =
        extraCycles > 0 ? baseExpiry + extraCycles * ONE_MONTH_MS : user.subscriptionExpiry;

      const needsUpdate =
        validCount !== (user.referralCount || 0) ||
        earnedCycles > prevGranted ||
        extraCycles > 0;

      if (needsUpdate) {
        await updateDoc(doc(db, 'users', user.uid), {
          referralCount: validCount,
          referralRewardsGranted: Math.max(prevGranted, earnedCycles),
          ...(extraCycles > 0 ? { subscriptionExpiry: nextExpiry } : {}),
        });

        const updated: SaasUserProfile = {
          ...user,
          referralCount: validCount,
          referralRewardsGranted: Math.max(prevGranted, earnedCycles),
          subscriptionExpiry: nextExpiry,
        };
        setUser(updated);
        if (emailVerified) {
          writeCachedAuth(updated, true);
        }
      }

      return { referralCount: validCount, rewardGranted: extraCycles > 0 };
    } catch {
      return { referralCount: user.referralCount || 0, rewardGranted: false };
    }
  }, [user, emailVerified]);

  // Throttled automatic referral reward check (10-min cooldown prevents extra reads per page load)
  useEffect(() => {
    if (!user || !emailVerified || !isOnline) return;
    try {
      const last = Number(localStorage.getItem(`${LAST_REF_SYNC_PREFIX}${user.uid}`) || 0);
      if (Date.now() - last < PROFILE_CACHE_TTL_MS) return;
      localStorage.setItem(`${LAST_REF_SYNC_PREFIX}${user.uid}`, String(Date.now()));
    } catch {
      // ignore
    }
    void syncReferralProgress();
  }, [user?.uid, emailVerified, isOnline]); // eslint-disable-line react-hooks/exhaustive-deps

  const mapUserDoc = (d: { id: string; data: () => Record<string, unknown> }): SaasUserProfile => {
    const data = d.data();
    const counts = normalizeTrialCounts(data.trialsUsed, data.freeUsesRemaining);
    return {
      uid: d.id,
      email: (data.email as string) || '',
      displayName: (data.displayName as string) || 'Gear95 User',
      photoURL: (data.photoURL as string) || null,
      deviceSessionId: (data.deviceSessionId as string) || '',
      trialsUsed: counts.trialsUsed,
      freeUsesRemaining: counts.freeUsesRemaining,
      subscriptionExpiry: toMillis(data.subscriptionExpiry),
      subscriptionPlan: (data.subscriptionPlan as SubscriptionPlanId) || null,
      isBlocked: Boolean(data.isBlocked),
      createdAt: toMillis(data.createdAt) || Date.now(),
      lastLoginAt: toMillis(data.lastLoginAt) || Date.now(),
      referredBy: (data.referredBy as string) || null,
      referralCount: Number(data.referralCount || 0),
      referralRewardsGranted: Number(data.referralRewardsGranted || 0),
    };
  };

  const fetchAdminUsersPage = useCallback(
    async (
      cursor?: QueryDocumentSnapshot | null,
      searchEmail?: string
    ): Promise<{
      users: SaasUserProfile[];
      nextCursor: QueryDocumentSnapshot | null;
      hasMore: boolean;
    }> => {
      const cleanEmail = (searchEmail || '').trim().toLowerCase();

      if (!isFirebaseConfigured || !db) {
        const all = readDemoUsers().filter((u) =>
          !cleanEmail
            ? true
            : u.email.toLowerCase().includes(cleanEmail) ||
              u.displayName.toLowerCase().includes(cleanEmail) ||
              u.uid.toLowerCase().includes(cleanEmail)
        );
        return { users: all.slice(0, 50), nextCursor: null, hasMore: false };
      }

      if (cleanEmail) {
        // Direct indexed Firestore email prefix query — fast even at 500k+ users
        const emailQ = query(
          collection(db, 'users'),
          where('email', '>=', cleanEmail),
          where('email', '<=', `${cleanEmail}\uf8ff`),
          limit(50)
        );
        const snap = await getDocs(emailQ);
        const list = snap.docs.map((d) =>
          mapUserDoc({ id: d.id, data: () => d.data() as Record<string, unknown> })
        );
        return { users: list, nextCursor: null, hasMore: false };
      }

      const pageQ = cursor
        ? query(collection(db, 'users'), orderBy('createdAt', 'desc'), startAfter(cursor), limit(50))
        : query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(50));
      const snap = await getDocs(pageQ);
      const list = snap.docs.map((d) =>
        mapUserDoc({ id: d.id, data: () => d.data() as Record<string, unknown> })
      );
      const nextCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      return { users: list, nextCursor, hasMore: snap.docs.length === 50 };
    },
    []
  );

  const subscribeAdminPaymentsAndAlerts = useCallback(
    (
      onPayments: (payments: PaymentRecord[]) => void,
      onAlerts: (alerts: SystemAlertRecord[]) => void
    ) => {
      if (!isFirebaseConfigured || !db) {
        const emit = () => {
          onPayments(readDemoPayments());
          onAlerts(readLocalSystemAlerts());
        };
        emit();
        window.addEventListener('gear95-demo-sync', emit);
        window.addEventListener('gear95-demo-alerts-sync', emit);
        return () => {
          window.removeEventListener('gear95-demo-sync', emit);
          window.removeEventListener('gear95-demo-alerts-sync', emit);
        };
      }

      let disposed = false;
      const pq = query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(100));
      void getDocs(pq)
        .then((snap) => {
          if (disposed) return;
          const list: PaymentRecord[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              uid: (data.uid as string) || '',
              email: (data.email as string) || '',
              amountInr: Number(data.amountInr || 19),
              amountPaise: Number(data.amountPaise || 1900),
              planId: (data.planId as SubscriptionPlanId) || undefined,
              razorpayPaymentId: (data.razorpayPaymentId as string) || '',
              razorpayOrderId: (data.razorpayOrderId as string) || undefined,
              method: (data.method as PaymentRecord['method']) || 'razorpay',
              status: 'captured',
              createdAt: toMillis(data.createdAt) || Date.now(),
            };
          });
          onPayments(list);
        })
        .catch(() => onPayments([]));

      const aq = query(collection(db, 'system_alerts'), orderBy('timestamp', 'desc'), limit(100));
      const fetchAlerts = () => {
        if (!db) return;
        void getDocs(aq)
          .then((snap) => {
            if (disposed) return;
            const list: SystemAlertRecord[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                id: d.id,
                toolName: (data.toolName as string) || 'Gear95 App',
                errorMessage: (data.errorMessage as string) || '',
                stackTrace: (data.stackTrace as string) || undefined,
                platform: (data.platform as SystemAlertRecord['platform']) || 'Web',
                userEmail: (data.userEmail as string) || 'Guest',
                timestamp: toMillis(data.timestamp) || Date.now(),
                status: data.status === 'resolved' ? 'resolved' : 'unread',
              };
            });
            onAlerts([...list, ...readLocalSystemAlerts()]);
          })
          .catch(() => onAlerts(readLocalSystemAlerts()));
      };
      fetchAlerts();
      const pollId = window.setInterval(fetchAlerts, 20000);
      window.addEventListener('gear95-demo-alerts-sync', fetchAlerts);

      return () => {
        disposed = true;
        window.clearInterval(pollId);
        window.removeEventListener('gear95-demo-alerts-sync', fetchAlerts);
      };
    },
    []
  );

  const adminResolveAlert = async (alertId: string) => {
    const localList = readLocalSystemAlerts();
    if (localList.some((a) => a.id === alertId)) {
      writeLocalSystemAlerts(
        localList.map((a) => (a.id === alertId ? { ...a, status: 'resolved' } : a))
      );
      return;
    }
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, 'system_alerts', alertId), { status: 'resolved' });
    }
  };

  const adminClearAllAlerts = async () => {
    writeLocalSystemAlerts([]);
    if (isFirebaseConfigured && db) {
      const snap = await getDocs(query(collection(db, 'system_alerts'), limit(200)));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
  };

  const adminGrantPro = async (uid: string, days = 365) => {
    const expiry = Date.now() + Math.max(1, days) * 24 * 60 * 60 * 1000;
    const planId: SubscriptionPlanId = days <= 35 ? 'monthly_19' : 'yearly_149';
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, 'users', uid), {
        subscriptionExpiry: expiry,
        subscriptionPlan: planId,
      });
    } else {
      writeDemoUsers(
        readDemoUsers().map((u) =>
          u.uid === uid ? { ...u, subscriptionExpiry: expiry, subscriptionPlan: planId } : u
        )
      );
    }
  };

  const adminResetFreeTrials = async (uid: string) => {
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, 'users', uid), {
        trialsUsed: 0,
        freeUsesRemaining: MAX_FREE_TRIALS,
      });
    } else {
      writeDemoUsers(
        readDemoUsers().map((u) =>
          u.uid === uid ? { ...u, trialsUsed: 0, freeUsesRemaining: MAX_FREE_TRIALS } : u
        )
      );
    }
  };

  const updateSiteAnnouncement = async (
    cfg: Omit<GlobalAnnouncementConfig, 'updatedAt'>
  ) => {
    const isVisible = Boolean(cfg.visible ?? cfg.enabled);
    const payload: GlobalAnnouncementConfig = {
      ...cfg,
      enabled: isVisible,
      visible: isVisible,
      updatedAt: Date.now(),
    };
    setSiteAnnouncement(payload);
    writeDemoSiteConfig(payload, true);
    if (isFirebaseConfigured && db) {
      await setDoc(
        doc(db, 'config', 'site'),
        {
          announcement: payload,
          enabled: isVisible,
          visible: isVisible,
          badge: payload.badge,
          text: payload.text,
          color: payload.color,
          updatedAt: payload.updatedAt,
        },
        { merge: true }
      );
    }
  };

  const deleteSiteAnnouncement = async () => {
    const cleared: GlobalAnnouncementConfig = {
      enabled: false,
      visible: false,
      badge: '',
      text: '',
      color: 'blue',
      updatedAt: Date.now(),
    };
    setSiteAnnouncement(cleared);
    writeDemoSiteConfig(cleared, true);
    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, 'config', 'site'), {
        announcement: null,
        enabled: false,
        visible: false,
        badge: '',
        text: '',
        color: 'blue',
        updatedAt: cleared.updatedAt,
      });
    }
  };

  const adminRevokePro = async (uid: string) => {
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, 'users', uid), { subscriptionExpiry: null });
    } else {
      writeDemoUsers(
        readDemoUsers().map((u) => (u.uid === uid ? { ...u, subscriptionExpiry: null } : u))
      );
    }
  };

  const adminToggleBlock = async (uid: string, blocked: boolean) => {
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, 'users', uid), { isBlocked: blocked });
    } else {
      writeDemoUsers(
        readDemoUsers().map((u) => (u.uid === uid ? { ...u, isBlocked: blocked } : u))
      );
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        emailVerified,
        isOnline,
        isProActive,
        isDemoMode: !isFirebaseConfigured,
        completingGoogleAuth,
        sessionKickedReason,
        clearSessionKickedReason: () => setSessionKickedReason(null),
        showAuthModal,
        setShowAuthModal,
        openAuthModal,
        upgradeAfterAuth,
        setUpgradeAfterAuth,
        showUpgradeModal,
        setShowUpgradeModal,
        showReferralModal,
        setShowReferralModal,
        showLogoutConfirm,
        setShowLogoutConfirm,
        requestSignOut: () => setShowLogoutConfirm(true),
        syncReferralProgress,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshEmailVerification,
        signOutUser,
        requireAuthForAction,
        consumeTrialOrRequirePro,
        activateProSubscription,
        siteAnnouncement,
        updateSiteAnnouncement,
        deleteSiteAnnouncement,
        fetchAdminUsersPage,
        subscribeAdminPaymentsAndAlerts,
        adminResolveAlert,
        adminClearAllAlerts,
        adminGrantPro,
        adminResetFreeTrials,
        adminRevokePro,
        adminToggleBlock,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
