import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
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
      return 'Firebase Authentication is not enabled yet. In Firebase Console -> Authentication -> Sign-in method, click Get Started and enable Email/Password.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Authentication. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.';
    case 'storage/unauthorized':
      return 'Upload rejected by Storage security rules (check image type and 5 MB limit).';
    case 'storage/bucket-not-found':
    case 'storage/unknown':
      return 'Firebase Storage bucket is not provisioned in the cloud (requires Blaze plan) or the Storage Emulator is not running.';
    default:
      return error instanceof Error ? error.message : 'An unexpected authentication error occurred.';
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
    await sendEmailVerification(createdUser);
  } catch {
    // Verification link sending should not block completed account creation
  }

  return createdUser;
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
  await sendEmailVerification(auth.currentUser);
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
