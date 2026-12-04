import assert from 'node:assert/strict';
import { describe, it, after } from 'node:test';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  getStorage,
  connectStorageEmulator,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
} from 'firebase/storage';

const PROJECT_ID = 'nexora-messaging-app';

const app = initializeApp(
  {
    apiKey: 'demo-emulator-api-key',
    authDomain: `${PROJECT_ID}.firebaseapp.com`,
    projectId: PROJECT_ID,
    storageBucket: `${PROJECT_ID}.firebasestorage.app`,
  },
  'nexora-auth-e2e',
);

const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFirestoreEmulator(db, '127.0.0.1', 8080);
connectStorageEmulator(storage, '127.0.0.1', 9199);

async function registerWithAtomicUsername({ displayName, username, email, password }) {
  const usernameLower = username.toLowerCase();
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const createdUser = cred.user;
  try {
    await runTransaction(db, async (tx) => {
      const unameRef = doc(db, 'usernames', usernameLower);
      const existing = await tx.get(unameRef);
      if (existing.exists()) {
        throw new Error('USERNAME_TAKEN');
      }
      const now = serverTimestamp();
      tx.set(unameRef, {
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
        createdAt: now,
        updatedAt: now,
        lastSeen: now,
      });
    });
  } catch (err) {
    await deleteUser(createdUser);
    throw err;
  }
  await updateProfile(createdUser, { displayName });
  await sendEmailVerification(createdUser);
  return createdUser;
}

after(async () => {
  await deleteApp(app);
});

describe('NEXORA Phase 2 — Real Firebase Auth, Profile, Username & Storage Flows', () => {
  const userEmail = 'alice.phase2@nexora.app';
  const userPassword = 'StrongPassword#2026';
  let aliceUid = '';

  it('1. Registers user, creates atomic profile & lowercase username reservation, and never stores password', async () => {
    const user = await registerWithAtomicUsername({
      displayName: 'Alice Mercer',
      username: 'Alice.Mercer',
      email: userEmail,
      password: userPassword,
    });
    aliceUid = user.uid;

    const userSnap = await getDoc(doc(db, 'users', aliceUid));
    assert.equal(userSnap.exists(), true);
    const data = userSnap.data();
    assert.equal(data.uid, aliceUid);
    assert.equal(data.username, 'Alice.Mercer');
    assert.equal(data.usernameLower, 'alice.mercer');
    assert.equal(data.displayName, 'Alice Mercer');
    assert.equal(data.email, userEmail);
    assert.equal(data.photoUrl, null);
    assert.equal(data.bio, '');
    assert.ok(data.createdAt);
    assert.ok(data.updatedAt);
    assert.ok(data.lastSeen);
    assert.equal('password' in data, false);

    const unameSnap = await getDoc(doc(db, 'usernames', 'alice.mercer'));
    assert.equal(unameSnap.exists(), true);
    assert.equal(unameSnap.data().uid, aliceUid);
  });

  it('2. Prevents two users from claiming the same username (case-insensitive) and rolls back Auth user', async () => {
    await signOut(auth);
    await assert.rejects(
      () =>
        registerWithAtomicUsername({
          displayName: 'Bob Imposter',
          username: 'ALICE.MERCER',
          email: 'bob.imposter@nexora.app',
          password: 'AnotherPassword#2026',
        }),
      /USERNAME_TAKEN/,
    );

    // Ensure Bob's Auth user was rolled back cleanly (cannot sign in)
    await assert.rejects(() =>
      signInWithEmailAndPassword(auth, 'bob.imposter@nexora.app', 'AnotherPassword#2026'),
    );
  });

  it('3. Supports logout, login with email & password, and rejects invalid password', async () => {
    await assert.rejects(() =>
      signInWithEmailAndPassword(auth, userEmail, 'WrongPassword#000'),
    );

    const cred = await signInWithEmailAndPassword(auth, userEmail, userPassword);
    assert.equal(cred.user.uid, aliceUid);
  });

  it('4. Triggers email verification and password reset links via Firebase Auth', async () => {
    await sendPasswordResetEmail(auth, userEmail);

    const res = await fetch(
      `http://127.0.0.1:9099/emulator/v1/projects/${PROJECT_ID}/oobCodes`,
    );
    assert.equal(res.ok, true);
    const payload = await res.json();
    const oobCodes = payload.oobCodes ?? [];

    const verifyEntry = oobCodes.find(
      (c) => c.email === userEmail && c.requestType === 'VERIFY_EMAIL',
    );
    const resetEntry = oobCodes.find(
      (c) => c.email === userEmail && c.requestType === 'PASSWORD_RESET',
    );
    assert.ok(verifyEntry, 'Expected VERIFY_EMAIL oobCode');
    assert.ok(resetEntry, 'Expected PASSWORD_RESET oobCode');

    // Follow the emulator verification link and reload user
    const verifyRes = await fetch(verifyEntry.oobLink);
    assert.equal(verifyRes.ok, true);
    await auth.currentUser.reload();
    assert.equal(auth.currentUser.emailVerified, true);
  });

  it('5. Uploads profile photo to Firebase Storage and updates users/{uid}.photoUrl', async () => {
    const samplePng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const ref = storageRef(storage, `avatars/${aliceUid}/avatar_test.png`);
    await uploadBytes(ref, samplePng, { contentType: 'image/png' });
    const downloadUrl = await getDownloadURL(ref);
    assert.ok(downloadUrl.includes('avatar_test.png'));

    await updateDoc(doc(db, 'users', aliceUid), {
      photoUrl: downloadUrl,
      updatedAt: serverTimestamp(),
      lastSeen: serverTimestamp(),
    });

    const snap = await getDoc(doc(db, 'users', aliceUid));
    assert.equal(snap.data().photoUrl, downloadUrl);
  });

  it('6. Edits displayName, bio, and performs atomic username update', async () => {
    await runTransaction(db, async (tx) => {
      const oldRef = doc(db, 'usernames', 'alice.mercer');
      const newRef = doc(db, 'usernames', 'alice.nexora');
      const existing = await tx.get(newRef);
      assert.equal(existing.exists(), false);
      const now = serverTimestamp();
      tx.delete(oldRef);
      tx.set(newRef, {
        uid: aliceUid,
        username: 'Alice.Nexora',
        usernameLower: 'alice.nexora',
        createdAt: now,
      });
      tx.update(doc(db, 'users', aliceUid), {
        displayName: 'Alice M. Updated',
        bio: 'Synced across Web and Android',
        username: 'Alice.Nexora',
        usernameLower: 'alice.nexora',
        updatedAt: now,
        lastSeen: now,
      });
    });

    const userSnap = await getDoc(doc(db, 'users', aliceUid));
    assert.equal(userSnap.data().displayName, 'Alice M. Updated');
    assert.equal(userSnap.data().bio, 'Synced across Web and Android');
    assert.equal(userSnap.data().usernameLower, 'alice.nexora');

    const oldSnap = await getDoc(doc(db, 'usernames', 'alice.mercer'));
    const newSnap = await getDoc(doc(db, 'usernames', 'alice.nexora'));
    assert.equal(oldSnap.exists(), false);
    assert.equal(newSnap.exists(), true);
    assert.equal(newSnap.data().uid, aliceUid);

    await signOut(auth);
    assert.equal(auth.currentUser, null);
  });
});
