import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getDatabase, connectDatabaseEmulator } from 'firebase/database';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';

function requireEnv(name: string): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const value = env[name];
  if (!value) {
    throw new Error(
      `Missing required Firebase environment variable: ${name}. Check web/.env.local against web/.env.example.`,
    );
  }
  return value;
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

export const firebaseConfig: FirebaseOptions = {
  apiKey: requireEnv('VITE_FIREBASE_API_KEY'),
  authDomain: requireEnv('VITE_FIREBASE_AUTH_DOMAIN'),
  databaseURL: requireEnv('VITE_FIREBASE_DATABASE_URL'),
  projectId: requireEnv('VITE_FIREBASE_PROJECT_ID'),
  storageBucket: requireEnv('VITE_FIREBASE_STORAGE_BUCKET'),
  messagingSenderId: requireEnv('VITE_FIREBASE_MESSAGING_SENDER_ID'),
  appId: requireEnv('VITE_FIREBASE_APP_ID'),
};

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const rtdb = getDatabase(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, 'asia-south1');

export interface AppCheckStatusInfo {
  enabled: boolean;
  provider: 'recaptcha-v3' | 'none';
  reason: string;
}

let appCheckInstance: AppCheck | null = null;
let appCheckStatusInfo: AppCheckStatusInfo = {
  enabled: false,
  provider: 'none',
  reason: 'Not initialized',
};

/**
 * Initializes Firebase App Check for Web using reCAPTCHA v3 when a real
 * VITE_FIREBASE_APP_CHECK_SITE_KEY is configured and not in local emulator mode.
 * Never fabricates credentials if the site key is omitted.
 */
function configureAppCheckIfSupported(): void {
  if (typeof window === 'undefined' || appCheckInstance) return;

  if (env.VITE_USE_FIREBASE_EMULATORS === 'true') {
    appCheckStatusInfo = {
      enabled: false,
      provider: 'none',
      reason: 'Local Firebase Emulator Suite active (App Check enforced in cloud builds)',
    };
    return;
  }

  const siteKey = env.VITE_FIREBASE_APP_CHECK_SITE_KEY?.trim();
  if (!siteKey) {
    appCheckStatusInfo = {
      enabled: false,
      provider: 'none',
      reason: 'Set VITE_FIREBASE_APP_CHECK_SITE_KEY (reCAPTCHA v3) in web/.env.local to activate',
    };
    return;
  }

  const debugToken = env.VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN?.trim();
  if (debugToken) {
    (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
      debugToken === 'true' ? true : debugToken;
  }

  appCheckInstance = initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
  appCheckStatusInfo = {
    enabled: true,
    provider: 'recaptcha-v3',
    reason: 'Active (reCAPTCHA v3 with auto-refresh)',
  };
}

export function getAppCheckStatus(): AppCheckStatusInfo {
  return appCheckStatusInfo;
}

let emulatorsConnected = false;

export function connectLocalEmulatorsIfEnabled(): void {
  if (emulatorsConnected || env.VITE_USE_FIREBASE_EMULATORS !== 'true') {
    return;
  }

  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  emulatorsConnected = true;
}

connectLocalEmulatorsIfEnabled();
configureAppCheckIfSupported();
