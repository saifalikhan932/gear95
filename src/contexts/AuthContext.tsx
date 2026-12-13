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
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  increment,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import type { PaymentRecord, SaasUserProfile } from '../types/saas';

const LOCAL_SESSION_KEY = 'gear95-device-session-id-v1';
const DEMO_CURRENT_UID_KEY = 'gear95-demo-current-uid-v1';
const DEMO_USERS_KEY = 'gear95-demo-users-v1';
const DEMO_PAYMENTS_KEY = 'gear95-demo-payments-v1';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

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
    return raw ? (JSON.parse(raw) as SaasUserProfile[]) : [];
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
  isProActive: boolean;
  isDemoMode: boolean;
  sessionKickedReason: SessionKickReason;
  clearSessionKickedReason: () => void;
  showUpgradeModal: boolean;
  setShowUpgradeModal: (open: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  consumeTrialOrRequirePro: () => Promise<boolean>;
  activateProSubscription: (
    paymentId: string,
    method: 'razorpay' | 'demo'
  ) => Promise<void>;
  // Admin methods
  subscribeAdminData: (
    onUsers: (users: SaasUserProfile[]) => void,
    onPayments: (payments: PaymentRecord[]) => void
  ) => () => void;
  adminGrantPro: (uid: string) => Promise<void>;
  adminRevokePro: (uid: string) => Promise<void>;
  adminToggleBlock: (uid: string, blocked: boolean) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SaasUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionKickedReason, setSessionKickedReason] = useState<SessionKickReason>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  const writingSessionRef = useRef(false);
  const pendingAuthActionRef = useRef<Promise<void> | null>(null);
  const localSessionIdRef = useRef<string | null>(
    typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_SESSION_KEY) : null
  );

  const isProActive = Boolean(
    user && !user.isBlocked && user.subscriptionExpiry && user.subscriptionExpiry > Date.now()
  );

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
            freeUsesRemaining: 2,
            subscriptionExpiry: null,
            isBlocked: false,
            createdAt: now,
            lastLoginAt: now,
          };
          await setDoc(ref, fresh);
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

          await setDoc(
            ref,
            {
              email: fbUser.email || (existing.email as string) || '',
              displayName: resolvedDisplayName,
              photoURL: resolvedExistingPhoto,
              deviceSessionId: newSessionId,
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
            freeUsesRemaining:
              typeof existing.freeUsesRemaining === 'number'
                ? existing.freeUsesRemaining
                : 2,
            subscriptionExpiry: toMillis(existing.subscriptionExpiry),
            isBlocked: Boolean(existing.isBlocked),
            createdAt: toMillis(existing.createdAt) || now,
            lastLoginAt: now,
          };
        }
      } finally {
        writingSessionRef.current = false;
      }
    },
    []
  );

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
        } else {
          setUser(found);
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
    let unsubSnapshot: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubSnapshot) {
        unsubSnapshot();
        unsubSnapshot = null;
      }

      if (!fbUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      if (pendingAuthActionRef.current) {
        let actionFailed = false;
        await pendingAuthActionRef.current.catch(() => {
          actionFailed = true;
        });
        if (!isMounted || actionFailed || auth.currentUser?.uid !== fbUser.uid) {
          return;
        }
      }

      if (!localSessionIdRef.current) {
        try {
          const profile = await upsertFirestoreUserOnLogin(fbUser);
          if (!isMounted || auth.currentUser?.uid !== fbUser.uid) {
            return;
          }
          if (profile) {
            if (profile.isBlocked) {
              signOut(auth!).catch(() => undefined);
              localStorage.removeItem(LOCAL_SESSION_KEY);
              localSessionIdRef.current = null;
              setSessionKickedReason('blocked');
              setUser(null);
              setLoading(false);
              return;
            }
            setUser(profile);
            setLoading(false);
          }
        } catch {
          if (isMounted) setLoading(false);
          return;
        }
      }

      const userRef = doc(db!, 'users', fbUser.uid);
      unsubSnapshot = onSnapshot(
        userRef,
        (snap) => {
          if (!snap.exists()) {
            if (!writingSessionRef.current && !snap.metadata.hasPendingWrites) {
              void upsertFirestoreUserOnLogin(fbUser)
                .then((profile) => {
                  if (!isMounted || auth.currentUser?.uid !== fbUser.uid) return;
                  if (profile && !profile.isBlocked) {
                    setUser(profile);
                  }
                  setLoading(false);
                })
                .catch(() => {
                  if (isMounted) setLoading(false);
                });
            }
            return;
          }
          if (writingSessionRef.current || snap.metadata.hasPendingWrites) return;

          const data = snap.data();
          const parsed: SaasUserProfile = {
            uid: fbUser.uid,
            email: (data.email as string) || fbUser.email || '',
            displayName:
              (data.displayName as string) || fbUser.displayName || 'Gear95 User',
            photoURL: (data.photoURL as string) || fbUser.photoURL || null,
            deviceSessionId: (data.deviceSessionId as string) || '',
            freeUsesRemaining:
              typeof data.freeUsesRemaining === 'number' ? data.freeUsesRemaining : 2,
            subscriptionExpiry: toMillis(data.subscriptionExpiry),
            isBlocked: Boolean(data.isBlocked),
            createdAt: toMillis(data.createdAt) || Date.now(),
            lastLoginAt: toMillis(data.lastLoginAt) || Date.now(),
          };

          if (parsed.isBlocked) {
            signOut(auth!).catch(() => undefined);
            localStorage.removeItem(LOCAL_SESSION_KEY);
            localSessionIdRef.current = null;
            setSessionKickedReason('blocked');
            setUser(null);
            setLoading(false);
            return;
          }

          if (
            parsed.deviceSessionId &&
            localSessionIdRef.current &&
            parsed.deviceSessionId !== localSessionIdRef.current
          ) {
            signOut(auth!).catch(() => undefined);
            localStorage.removeItem(LOCAL_SESSION_KEY);
            localSessionIdRef.current = null;
            setSessionKickedReason('another-device');
            setUser(null);
            setLoading(false);
            return;
          }

          setUser(parsed);
          setLoading(false);
        },
        () => {
          setLoading(false);
        }
      );
    });

    return () => {
      isMounted = false;
      unsubAuth();
      if (unsubSnapshot) unsubSnapshot();
    };
  }, [upsertFirestoreUserOnLogin]);

  const demoLoginOrCreate = (email: string, displayName: string, uidPrefix = 'demo') => {
    const cleanEmail = email.trim().toLowerCase();
    const users = readDemoUsers();
    const newSessionId = generateSessionId();
    localSessionIdRef.current = newSessionId;
    localStorage.setItem(LOCAL_SESSION_KEY, newSessionId);

    let target = users.find((u) => u.email.toLowerCase() === cleanEmail);
    const now = Date.now();
    if (!target) {
      target = {
        uid: `${uidPrefix}-${now}-${Math.random().toString(36).slice(2, 6)}`,
        email: cleanEmail,
        displayName: displayName.trim() || cleanEmail.split('@')[0],
        deviceSessionId: newSessionId,
        freeUsesRemaining: 2,
        subscriptionExpiry: null,
        isBlocked: false,
        createdAt: now,
        lastLoginAt: now,
      };
      writeDemoUsers([target, ...users]);
    } else {
      if (target.isBlocked) {
        throw new Error('This account has been blocked by an administrator.');
      }
      target = { ...target, displayName: displayName || target.displayName, deviceSessionId: newSessionId, lastLoginAt: now };
      writeDemoUsers(users.map((u) => (u.uid === target!.uid ? target! : u)));
    }

    localStorage.setItem(DEMO_CURRENT_UID_KEY, target.uid);
    setUser(target);
  };

  const completeLoginWithUser = useCallback(
    async (fbUser: User, explicitName?: string) => {
      const profile = await upsertFirestoreUserOnLogin(fbUser, explicitName);
      if (!profile) return;

      if (profile.isBlocked) {
        if (auth) {
          await signOut(auth).catch(() => undefined);
        }
        localStorage.removeItem(LOCAL_SESSION_KEY);
        localSessionIdRef.current = null;
        setSessionKickedReason('blocked');
        setUser(null);
        setLoading(false);
        throw new Error('This account has been blocked by an administrator.');
      }

      setUser(profile);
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

  const signInWithGoogle = async () => {
    setSessionKickedReason(null);
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      demoLoginOrCreate('demo.user@gear95.app', 'Gear95 Demo User', 'google');
      return;
    }
    await runTrackedAuthAction(async () => {
      const cred = await signInWithPopup(auth, googleProvider);
      await completeLoginWithUser(cred.user);
    });
  };

  const signInWithEmail = async (email: string, password: string) => {
    setSessionKickedReason(null);
    if (!isFirebaseConfigured || !auth) {
      if (!email.trim() || password.length < 6) {
        throw new Error('Enter a valid email and password (min 6 characters).');
      }
      demoLoginOrCreate(email, email.split('@')[0], 'email');
      return;
    }
    await runTrackedAuthAction(async () => {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await completeLoginWithUser(cred.user);
    });
  };

  const signUpWithEmail = async (email: string, password: string, displayName: string) => {
    setSessionKickedReason(null);
    if (!isFirebaseConfigured || !auth) {
      if (!email.trim() || password.length < 6) {
        throw new Error('Enter a valid email and password (min 6 characters).');
      }
      demoLoginOrCreate(email, displayName, 'email');
      return;
    }
    await runTrackedAuthAction(async () => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const cleanName = displayName.trim();
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName });
      }
      await completeLoginWithUser(cred.user, cleanName);
    });
  };

  const signOutUser = async () => {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    localSessionIdRef.current = null;
    if (!isFirebaseConfigured || !auth) {
      localStorage.removeItem(DEMO_CURRENT_UID_KEY);
      setUser(null);
      return;
    }
    await signOut(auth);
    setUser(null);
  };

  const consumeTrialOrRequirePro = async (): Promise<boolean> => {
    if (!user) return false;
    if (user.isBlocked) {
      setSessionKickedReason('blocked');
      await signOutUser();
      return false;
    }

    // Active Pro subscription -> unlimited access
    if (user.subscriptionExpiry && user.subscriptionExpiry > Date.now()) {
      return true;
    }

    // Check remaining free trials (starts at 2)
    if (user.freeUsesRemaining > 0) {
      if (isFirebaseConfigured && db) {
        await updateDoc(doc(db, 'users', user.uid), {
          freeUsesRemaining: increment(-1),
        });
      } else {
        const users = readDemoUsers().map((u) =>
          u.uid === user.uid
            ? { ...u, freeUsesRemaining: Math.max(0, u.freeUsesRemaining - 1) }
            : u
        );
        writeDemoUsers(users);
      }
      return true;
    }

    // Out of trials and not Pro -> open ₹19/Year Razorpay paywall
    setShowUpgradeModal(true);
    return false;
  };

  const activateProSubscription = async (
    paymentId: string,
    method: 'razorpay' | 'demo'
  ) => {
    if (!user) return;
    const baseTime = Math.max(Date.now(), user.subscriptionExpiry || 0);
    const newExpiry = baseTime + ONE_YEAR_MS;

    const paymentPayload: Omit<PaymentRecord, 'id'> = {
      uid: user.uid,
      email: user.email,
      amountInr: 19,
      amountPaise: 1900,
      razorpayPaymentId: paymentId,
      method,
      status: 'captured',
      createdAt: Date.now(),
    };

    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, 'users', user.uid), {
        subscriptionExpiry: newExpiry,
      });
      await addDoc(collection(db, 'payments'), paymentPayload);
    } else {
      const users = readDemoUsers().map((u) =>
        u.uid === user.uid ? { ...u, subscriptionExpiry: newExpiry } : u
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

  const subscribeAdminData = useCallback(
    (
      onUsers: (users: SaasUserProfile[]) => void,
      onPayments: (payments: PaymentRecord[]) => void
    ) => {
      if (!isFirebaseConfigured || !db) {
        const emit = () => {
          onUsers(readDemoUsers());
          onPayments(readDemoPayments());
        };
        emit();
        window.addEventListener('gear95-demo-sync', emit);
        return () => window.removeEventListener('gear95-demo-sync', emit);
      }

      const uq = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
      const pq = query(collection(db, 'payments'), orderBy('createdAt', 'desc'));

      const unsubUsers = onSnapshot(uq, (snap) => {
        const list: SaasUserProfile[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: d.id,
            email: (data.email as string) || '',
            displayName: (data.displayName as string) || 'Gear95 User',
            photoURL: (data.photoURL as string) || null,
            deviceSessionId: (data.deviceSessionId as string) || '',
            freeUsesRemaining:
              typeof data.freeUsesRemaining === 'number' ? data.freeUsesRemaining : 2,
            subscriptionExpiry: toMillis(data.subscriptionExpiry),
            isBlocked: Boolean(data.isBlocked),
            createdAt: toMillis(data.createdAt) || Date.now(),
            lastLoginAt: toMillis(data.lastLoginAt) || Date.now(),
          };
        });
        onUsers(list);
      });

      const unsubPayments = onSnapshot(pq, (snap) => {
        const list: PaymentRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: (data.uid as string) || '',
            email: (data.email as string) || '',
            amountInr: Number(data.amountInr || 19),
            amountPaise: Number(data.amountPaise || 1900),
            razorpayPaymentId: (data.razorpayPaymentId as string) || '',
            method: (data.method as PaymentRecord['method']) || 'razorpay',
            status: 'captured',
            createdAt: toMillis(data.createdAt) || Date.now(),
          };
        });
        onPayments(list);
      });

      return () => {
        unsubUsers();
        unsubPayments();
      };
    },
    []
  );

  const adminGrantPro = async (uid: string) => {
    const expiry = Date.now() + ONE_YEAR_MS;
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, 'users', uid), { subscriptionExpiry: expiry });
    } else {
      writeDemoUsers(
        readDemoUsers().map((u) => (u.uid === uid ? { ...u, subscriptionExpiry: expiry } : u))
      );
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
        isProActive,
        isDemoMode: !isFirebaseConfigured,
        sessionKickedReason,
        clearSessionKickedReason: () => setSessionKickedReason(null),
        showUpgradeModal,
        setShowUpgradeModal,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        signOutUser,
        consumeTrialOrRequirePro,
        activateProSubscription,
        subscribeAdminData,
        adminGrantPro,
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
