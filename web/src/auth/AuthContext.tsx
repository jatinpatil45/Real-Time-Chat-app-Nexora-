import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { logoutUser, reloadCurrentUser } from '../firebase/authService';
import {
  hasConfiguredVapidKey,
  registerWebPushToken,
  unregisterCurrentWebDevice,
} from '../firebase/messaging';
import { startMultiDevicePresence } from '../firebase/presence';
import { clearStoredChatId } from '../navigation/useAppRoute';
import type { UserProfile } from '../firebase/types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  emailVerified: boolean;
  isEmulatorMode: boolean;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const IS_EMULATOR_MODE = env.VITE_USE_FIREBASE_EMULATORS === 'true';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [profileResolved, setProfileResolved] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);
  const stopPresenceRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setEmailVerified(Boolean(firebaseUser?.emailVerified));
      setAuthResolved(true);

      if (!firebaseUser) {
        setProfile(null);
        setProfileResolved(true);
      } else {
        setProfileResolved(false);
      }
    });

    return () => unsubscribeAuth();
  }, []);

  // Multi-device RTDB presence tracking (active while authenticated; cleans up on disconnect/logout)
  useEffect(() => {
    if (!user) return undefined;
    const stopPresence = startMultiDevicePresence(user.uid, 'web');
    stopPresenceRef.current = stopPresence;

    return () => {
      stopPresenceRef.current = null;
      void stopPresence();
    };
  }, [user]);

  // Silently refresh Web FCM device token when browser permission is already granted
  useEffect(() => {
    if (!user || !profile) return;
    if (profile.settings?.notificationsEnabled === false) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted' && hasConfiguredVapidKey()) {
      void registerWebPushToken(user.uid).catch(() => {});
    }
  }, [user, profile?.settings?.notificationsEnabled]);

  // Real-time Firestore listener so edits from Android appear immediately on Web
  useEffect(() => {
    if (!user) return undefined;

    const userRef = doc(db, 'users', user.uid);
    const unsubscribeProfile = onSnapshot(
      userRef,
      (snapshot) => {
        if (snapshot.exists()) {
          setProfile(snapshot.data() as UserProfile);
        } else {
          setProfile(null);
        }
        setProfileResolved(true);
      },
      () => {
        setProfileResolved(true);
      },
    );

    return () => unsubscribeProfile();
  }, [user]);

  const refreshVerificationStatus = useCallback(async () => {
    const refreshed = await reloadCurrentUser();
    const verified = Boolean(refreshed?.emailVerified);
    setEmailVerified(verified);
    return verified;
  }, []);

  // Automatically sync emailVerified state on load and tab focus for unverified sessions
  // (so returning from the Firebase verification link unlocks immediately without manual refresh)
  useEffect(() => {
    if (!user || emailVerified) return undefined;

    const checkSilently = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshVerificationStatus().catch(() => {});
    };

    checkSilently();
    window.addEventListener('focus', checkSilently);
    document.addEventListener('visibilitychange', checkSilently);
    return () => {
      window.removeEventListener('focus', checkSilently);
      document.removeEventListener('visibilitychange', checkSilently);
    };
  }, [user, emailVerified, refreshVerificationStatus]);

  const logout = useCallback(async () => {
    const currentUid = user?.uid;
    const withTimeout = (promise: Promise<unknown>) =>
      Promise.race([promise.catch(() => {}), new Promise((res) => window.setTimeout(res, 1500))]);

    if (stopPresenceRef.current) {
      const stopFn = stopPresenceRef.current;
      stopPresenceRef.current = null;
      await withTimeout(stopFn());
    }
    if (currentUid) {
      await withTimeout(unregisterCurrentWebDevice(currentUid));
    }
    clearStoredChatId();
    await logoutUser();
  }, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading: !authResolved || (Boolean(user) && !profileResolved),
      emailVerified,
      isEmulatorMode: IS_EMULATOR_MODE,
      refreshVerificationStatus,
      logout,
    }),
    [user, profile, authResolved, profileResolved, emailVerified, refreshVerificationStatus, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
