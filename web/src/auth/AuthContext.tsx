import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { logoutUser, reloadCurrentUser } from '../firebase/authService';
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

  const logout = useCallback(async () => {
    await logoutUser();
  }, []);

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
