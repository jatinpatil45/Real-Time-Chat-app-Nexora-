import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type ActionCodeSettings,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { auth, db, storage } from './config';

export const USERNAME_REGEX = /^[A-Za-z0-9_.]{3,30}$/;
export const ALLOWED_AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateDisplayName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    return 'Display name must be between 1 and 80 characters.';
  }
  return null;
}

export function validateUsername(value: string): string | null {
  const trimmed = value.trim();
  if (!USERNAME_REGEX.test(trimmed)) {
    return 'Username must be 3–30 characters (letters, numbers, underscores, or dots).';
  }
  return null;
}

export function validateEmail(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validatePassword(value: string): string | null {
  if (value.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  return null;
}

export function validateBio(value: string): string | null {
  if (value.length > 250) {
    return 'Bio must be 250 characters or fewer.';
  }
  return null;
}

export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
    return 'Please select a JPEG, PNG, or WebP image.';
  }
  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    return 'Profile photo must be 5 MB or smaller.';
  }
  return null;
}

export function mapFirebaseError(error: unknown): string {
  if (error instanceof Error && error.message === 'USERNAME_TAKEN') {
    return 'That username is already taken. Please choose another.';
  }

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. If running locally, make sure the Firebase Emulator Suite is running (npm run emulators:start).';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'This sign-in provider is not enabled yet. In Firebase Console -> Authentication -> Sign-in method, enable Email/Password and Google.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Domain "${host}" is not authorized in Firebase Authentication. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    }
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing. Please try again.';
    case 'auth/popup-blocked':
      return 'Google sign-in popup was blocked by your browser. Allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in request was cancelled. Please try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Sign in with your email and password instead.';
    case 'storage/unauthorized':
      return 'Upload rejected by Storage security rules (check image type and 5 MB limit).';
    case 'storage/bucket-not-found':
    case 'storage/unknown':
      return 'Firebase Storage bucket is not provisioned in the cloud (requires Blaze plan) or the Storage Emulator is not running.';
    default:
      return error instanceof Error ? error.message : 'An unexpected authentication error occurred.';
  }
}

export interface VerificationEmailState {
  sentAt: number | null;
  email: string | null;
  error: string | null;
}

let verificationEmailState: VerificationEmailState = {
  sentAt: null,
  email: null,
  error: null,
};
const verificationListeners = new Set<(state: VerificationEmailState) => void>();

function updateVerificationEmailState(next: VerificationEmailState): void {
  verificationEmailState = next;
  verificationListeners.forEach((listener) => listener(next));
}

export function getVerificationEmailState(): VerificationEmailState {
  return verificationEmailState;
}

export function subscribeVerificationEmailState(
  listener: (state: VerificationEmailState) => void,
): () => void {
  verificationListeners.add(listener);
  return () => {
    verificationListeners.delete(listener);
  };
}

function getVerificationActionCodeSettings(): ActionCodeSettings | undefined {
  if (typeof window === 'undefined') return undefined;
  const origin = window.location.origin;
  if (!/^https?:\/\/.+/.test(origin)) return undefined;
  return {
    url: origin,
    handleCodeInApp: false,
  };
}

async function sendVerificationEmailSafe(targetUser: User): Promise<void> {
  const settings = getVerificationActionCodeSettings();
  try {
    if (settings) {
      await sendEmailVerification(targetUser, settings);
    } else {
      await sendEmailVerification(targetUser);
    }
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (
      settings &&
      (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri')
    ) {
      await sendEmailVerification(targetUser);
    } else {
      throw err;
    }
  }
  updateVerificationEmailState({
    sentAt: Date.now(),
    email: targetUser.email ?? null,
    error: null,
  });
}

function buildBaseUsernameFromGoogleUser(user: User): string {
  const seed = user.email?.split('@')[0] || user.displayName || 'nexora_user';
  const cleaned = seed
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^[_.]+|[_.]+$/g, '');
  if (cleaned.length >= 3) {
    return cleaned.slice(0, 24);
  }
  const safeUid = user.uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'member';
  return `user_${safeUid}`;
}

async function ensureGoogleUserProfile(googleUser: User): Promise<void> {
  const userRef = doc(db, 'users', googleUser.uid);
  const existingSnap = await getDoc(userRef);

  const safePhotoUrl =
    googleUser.photoURL &&
    /^https?:\/\/.+/.test(googleUser.photoURL) &&
    googleUser.photoURL.length <= 2048
      ? googleUser.photoURL
      : null;

  if (existingSnap.exists()) {
    const existingData = existingSnap.data();
    const updatePayload: Record<string, unknown> = {
      isOnline: true,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (!existingData.photoUrl && safePhotoUrl) {
      updatePayload.photoUrl = safePhotoUrl;
    }
    await updateDoc(userRef, updatePayload);
    return;
  }

  const rawName = (
    googleUser.displayName ||
    googleUser.email?.split('@')[0] ||
    'NEXORA User'
  ).trim();
  const displayName = rawName.slice(0, 80) || 'NEXORA User';
  const email = (googleUser.email ?? `${googleUser.uid}@nexora.local`).trim();
  const baseUsername = buildBaseUsernameFromGoogleUser(googleUser);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    let candidate: string;
    if (attempt === 0) {
      candidate = baseUsername;
    } else if (attempt < 7) {
      const rand = Math.floor(1000 + Math.random() * 9000);
      candidate = `${baseUsername.slice(0, 25)}_${rand}`;
    } else {
      const safeUid = googleUser.uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
      candidate = `nx_${safeUid || Date.now().toString(36)}`;
    }

    try {
      await runTransaction(db, async (tx) => {
        const currentUserSnap = await tx.get(userRef);
        if (currentUserSnap.exists()) {
          return;
        }

        const usernameRef = doc(db, 'usernames', candidate);
        const usernameSnap = await tx.get(usernameRef);
        if (usernameSnap.exists()) {
          throw new Error('USERNAME_TAKEN');
        }

        const now = serverTimestamp();
        tx.set(usernameRef, {
          uid: googleUser.uid,
          username: candidate,
          usernameLower: candidate,
          createdAt: now,
        });

        tx.set(userRef, {
          uid: googleUser.uid,
          username: candidate,
          usernameLower: candidate,
          displayName,
          email,
          photoUrl: safePhotoUrl,
          bio: '',
          isOnline: true,
          settings: {
            readReceipts: true,
            lastSeenVisibility: 'everyone',
            notificationsEnabled: true,
          },
          createdAt: now,
          updatedAt: now,
          lastSeen: now,
        });
      });
      return;
    } catch (err) {
      if (err instanceof Error && err.message === 'USERNAME_TAKEN' && attempt < 7) {
        continue;
      }
      throw err;
    }
  }
}

export interface RegisterParams {
  displayName: string;
  username: string;
  email: string;
  password: string;
}

/**
 * Registers a user in Firebase Authentication, atomically reserves a unique lowercase
 * username in Firestore usernames/{usernameLower}, creates users/{uid} (never storing passwords),
 * and triggers an email verification link. Rolls back the Auth user if username reservation fails.
 */
export async function registerUser(params: RegisterParams): Promise<User> {
  const displayName = params.displayName.trim();
  const username = params.username.trim();
  const usernameLower = username.toLowerCase();
  const email = params.email.trim();

  const validationError =
    validateDisplayName(displayName) ||
    validateUsername(username) ||
    validateEmail(email) ||
    validatePassword(params.password);
  if (validationError) {
    throw new Error(validationError);
  }

  await setPersistence(auth, browserLocalPersistence);
  const credential = await createUserWithEmailAndPassword(auth, email, params.password);
  const createdUser = credential.user;

  try {
    await runTransaction(db, async (tx) => {
      const usernameRef = doc(db, 'usernames', usernameLower);
      const usernameSnap = await tx.get(usernameRef);
      if (usernameSnap.exists()) {
        throw new Error('USERNAME_TAKEN');
      }

      const now = serverTimestamp();
      tx.set(usernameRef, {
        uid: createdUser.uid,
        username,
        usernameLower,
        createdAt: now,
      });

      tx.set(doc(db, 'users', createdUser.uid), {
        uid: createdUser.uid,
        username,
        usernameLower,
        displayName,
        email,
        photoUrl: null,
        bio: '',
        isOnline: true,
        settings: {
          readReceipts: true,
          lastSeenVisibility: 'everyone',
          notificationsEnabled: true,
        },
        createdAt: now,
        updatedAt: now,
        lastSeen: now,
      });
    });
  } catch (txError) {
    // Prevent orphaned Auth user when username claim collides or fails
    try {
      await deleteUser(createdUser);
    } catch {
      await signOut(auth);
    }
    throw txError;
  }

  await updateProfile(createdUser, { displayName });

  try {
    await sendVerificationEmailSafe(createdUser);
  } catch (err) {
    // Verification link sending should not roll back completed account creation,
    // but surface the exact reason on the verification screen so the user can retry.
    updateVerificationEmailState({
      sentAt: null,
      email: createdUser.email ?? email,
      error: mapFirebaseError(err),
    });
  }

  return createdUser;
}

/**
 * Signs in or registers a user via Google OAuth popup (Firebase GoogleAuthProvider)
 * and atomically provisions users/{uid} + unique usernames/{usernameLower} on first login.
 */
export async function continueWithGoogle(): Promise<User> {
  await setPersistence(auth, browserLocalPersistence);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const credential = await signInWithPopup(auth, provider);
  try {
    await ensureGoogleUserProfile(credential.user);
  } catch (profileErr) {
    try {
      const checkSnap = await getDoc(doc(db, 'users', credential.user.uid));
      if (!checkSnap.exists()) {
        await signOut(auth);
      }
    } catch {
      await signOut(auth);
    }
    throw profileErr;
  }
  updateVerificationEmailState({ sentAt: null, email: null, error: null });
  return credential.user;
}

export async function loginUser(email: string, password: string): Promise<User> {
  const trimmedEmail = email.trim();
  const validationError = validateEmail(trimmedEmail) || validatePassword(password);
  if (validationError) {
    throw new Error(validationError);
  }

  await setPersistence(auth, browserLocalPersistence);
  const credential = await signInWithEmailAndPassword(auth, trimmedEmail, password);

  // Touch lastSeen timestamp on existing user profile
  const userRef = doc(db, 'users', credential.user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    await updateDoc(userRef, {
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  return credential.user;
}

export async function logoutUser(): Promise<void> {
  if (auth.currentUser) {
    try {
      const userRef = doc(db, 'users', auth.currentUser.uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        await updateDoc(userRef, {
          isOnline: false,
          lastSeen: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Proceed with signOut even if offline
    }
  }
  updateVerificationEmailState({ sentAt: null, email: null, error: null });
  await signOut(auth);
}

export async function requestPasswordReset(email: string): Promise<void> {
  const trimmed = email.trim();
  const err = validateEmail(trimmed);
  if (err) {
    throw new Error(err);
  }
  await sendPasswordResetEmail(auth, trimmed);
}

export async function resendEmailVerification(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('You must be signed in to resend verification.');
  }
  await sendVerificationEmailSafe(auth.currentUser);
}

export async function reloadCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
}

export interface UpdateProfileParams {
  uid: string;
  displayName: string;
  bio: string;
  username?: string;
  currentUsernameLower?: string;
}

export async function updateUserProfile(params: UpdateProfileParams): Promise<void> {
  const displayName = params.displayName.trim();
  const bio = params.bio.trim();

  const err = validateDisplayName(displayName) || validateBio(bio);
  if (err) {
    throw new Error(err);
  }

  const nextUsername = params.username?.trim();
  const nextUsernameLower = nextUsername?.toLowerCase();
  const usernameChanged =
    Boolean(nextUsername) &&
    Boolean(params.currentUsernameLower) &&
    nextUsernameLower !== params.currentUsernameLower;

  if (usernameChanged && nextUsername && nextUsernameLower && params.currentUsernameLower) {
    const unameErr = validateUsername(nextUsername);
    if (unameErr) throw new Error(unameErr);

    await runTransaction(db, async (tx) => {
      const newRef = doc(db, 'usernames', nextUsernameLower);
      const oldRef = doc(db, 'usernames', params.currentUsernameLower!);
      const userRef = doc(db, 'users', params.uid);

      const newSnap = await tx.get(newRef);
      if (newSnap.exists() && newSnap.data()?.uid !== params.uid) {
        throw new Error('USERNAME_TAKEN');
      }

      const now = serverTimestamp();
      tx.delete(oldRef);
      tx.set(newRef, {
        uid: params.uid,
        username: nextUsername,
        usernameLower: nextUsernameLower,
        createdAt: now,
      });
      tx.update(userRef, {
        displayName,
        bio,
        username: nextUsername,
        usernameLower: nextUsernameLower,
        updatedAt: now,
        lastSeen: now,
      });
    });
  } else {
    const userRef = doc(db, 'users', params.uid);
    const payload: Record<string, unknown> = {
      displayName,
      bio,
      updatedAt: serverTimestamp(),
      lastSeen: serverTimestamp(),
    };
    if (nextUsername && nextUsernameLower === params.currentUsernameLower) {
      payload.username = nextUsername;
    }
    await updateDoc(userRef, payload);
  }

  if (auth.currentUser && auth.currentUser.uid === params.uid) {
    await updateProfile(auth.currentUser, { displayName });
  }
}

/**
 * Uploads a validated profile image to Firebase Storage under avatars/{uid}/...
 * and saves the public download URL to Firestore users/{uid}.photoUrl and Firebase Auth.
 */
export async function uploadProfilePhoto(
  uid: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const fileError = validateAvatarFile(file);
  if (fileError) {
    throw new Error(fileError);
  }

  const ext =
    file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const avatarPath = `avatars/${uid}/avatar_${Date.now()}.${ext}`;
  const targetRef = storageRef(storage, avatarPath);

  const downloadUrl = await new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(targetRef, file, { contentType: file.type });
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0) {
          onProgress?.(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => reject(err),
      async () => {
        try {
          onProgress?.(100);
          resolve(await getDownloadURL(task.snapshot.ref));
        } catch (e) {
          reject(e);
        }
      },
    );
  });

  await updateDoc(doc(db, 'users', uid), {
    photoUrl: downloadUrl,
    updatedAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
  });

  if (auth.currentUser && auth.currentUser.uid === uid) {
    await updateProfile(auth.currentUser, { photoURL: downloadUrl });
  }

  return downloadUrl;
}
