import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

export const ADMIN_OWNER_EMAIL = 'computersaif932@gmail.com';
export const SUPPORT_EMAIL = 'computersaif932@gmail.com';
export const DEFAULT_GOOGLE_WEB_CLIENT_ID =
  '297885056394-7v1m9cjueaa0fj55dlfhm8p4oef9dib5.apps.googleusercontent.com';
export const GOOGLE_WEB_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID?.trim() ||
  (typeof process !== 'undefined' ? process.env?.GOOGLE_WEB_CLIENT_ID?.trim() : '') ||
  DEFAULT_GOOGLE_WEB_CLIENT_ID;
export const GOOGLE_IOS_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID?.trim() || '';

export const firebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY?.trim() ||
    'AIzaSyD3TEGIrcTlHtaGbq9cTdJs_gY9GHfmJpI',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ||
    'gear95' + '.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || 'gear95',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ||
    'gear95' + '.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '297885056394',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID?.trim() ||
    '1:297885056394:web:878310be112083b45ddc73',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

export const app: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(app);
export const db: Firestore = (() => {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    return getFirestore(app);
  }
})();
export const googleProvider: GoogleAuthProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
