import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, before, after, beforeEach } from 'node:test';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  runTransaction,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import { ref as dbRef, get as dbGet, set as dbSet, remove as dbRemove } from 'firebase/database';
import { ref as storageRef, uploadBytes, getBytes } from 'firebase/storage';

const PROJECT_ID = 'nexora-messaging-app';
const ROOT = process.cwd();

let testEnv;

function validUserProfile(uid, username) {
  const now = Timestamp.now();
  return {
    uid,
    username,
    usernameLower: username.toLowerCase(),
    displayName: `User ${uid}`,
    email: `${uid}@nexora.app`,
    photoUrl: null,
    bio: 'Hello NEXORA',
    isOnline: true,
    settings: {
      readReceipts: true,
      lastSeenVisibility: 'everyone',
      notificationsEnabled: true,
    },
    createdAt: now,
    updatedAt: now,
    lastSeen: now,
  };
}

async function createProfileWithUsernameTx(db, uid, username) {
  const usernameLower = username.toLowerCase();
  const profile = validUserProfile(uid, username);
  return runTransaction(db, async (tx) => {
    const unameRef = doc(db, 'usernames', usernameLower);
    const unameSnap = await tx.get(unameRef);
    if (unameSnap.exists()) {
      throw new Error('USERNAME_TAKEN');
    }
    tx.set(unameRef, {
      uid,
      username,
      usernameLower,
      createdAt: profile.createdAt,
    });
    tx.set(doc(db, 'users', uid), profile);
  });
}

function validDirectChat(uidA, uidB) {
  const now = Timestamp.now();
  const sorted = [uidA, uidB].sort();
  return {
    type: 'direct',
    participantIds: sorted,
    adminIds: [],
    directKey: `${sorted[0]}_${sorted[1]}`,
    name: null,
    description: null,
    photoURL: null,
    createdBy: uidA,
    createdAt: now,
    updatedAt: now,
    lastMessage: null,
    unreadCounts: { [uidA]: 0, [uidB]: 0 },
  };
}

function validGroupChat(adminUid, participants) {
  const now = Timestamp.now();
  return {
    type: 'group',
    participantIds: participants,
    adminIds: [adminUid],
    directKey: null,
    name: 'NEXORA Core Team',
    description: 'Engineering chat',
    photoURL: null,
    createdBy: adminUid,
    createdAt: now,
    updatedAt: now,
    lastMessage: null,
    unreadCounts: Object.fromEntries(participants.map((u) => [u, 0])),
  };
}

function validTextMessage(chatId, senderId, text = 'Hello!') {
  return {
    chatId,
    senderId,
    type: 'text',
    text,
    media: null,
    replyToMessageId: null,
    reactions: {},
    deliveredTo: [senderId],
    readBy: [senderId],
    editedAt: null,
    deletedForEveryone: false,
    deletedFor: [],
    createdAt: Timestamp.now(),
  };
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync(resolve(ROOT, 'firestore.rules'), 'utf8'),
    },
    database: {
      host: '127.0.0.1',
      port: 9000,
      rules: readFileSync(resolve(ROOT, 'database.rules.json'), 'utf8'),
    },
    storage: {
      host: '127.0.0.1',
      port: 9199,
      rules: readFileSync(resolve(ROOT, 'storage.rules'), 'utf8'),
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.clearDatabase();
  await testEnv.clearStorage();
});

// ============================================================================
// 1. CLOUD FIRESTORE SECURITY RULES
// ============================================================================
describe('Firestore Security Rules', () => {
  it('denies all unauthenticated reads and writes', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'users/alice')));
    await assertFails(setDoc(doc(anonDb, 'users/alice'), validUserProfile('alice', 'alice_dev')));
    await assertFails(getDoc(doc(anonDb, 'usernames/alice_dev')));
    await assertFails(getDoc(doc(anonDb, 'chats/chat-1')));
  });

  it('enforces atomic unique username reservation and blocks storing passwords in Firestore', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    // Direct profile create WITHOUT reserving usernames/{usernameLower} must FAIL
    await assertFails(
      setDoc(doc(aliceDb, 'users/alice'), validUserProfile('alice', 'Alice_Dev')),
    );

    // Atomic transaction reserving usernames/alice_dev + users/alice SUCCEEDS
    await assertSucceeds(createProfileWithUsernameTx(aliceDb, 'alice', 'Alice_Dev'));

    // Second user attempting same username in different casing FAILS both in transaction & server rule
    await assert.rejects(
      () => createProfileWithUsernameTx(bobDb, 'bob', 'ALICE_DEV'),
      /USERNAME_TAKEN/,
    );
    await assertFails(
      setDoc(doc(bobDb, 'usernames/alice_dev'), {
        uid: 'bob',
        username: 'ALICE_DEV',
        usernameLower: 'alice_dev',
        createdAt: Timestamp.now(),
      }),
    );

    // Storing password field in Firestore MUST FAIL
    const batch = writeBatch(bobDb);
    const now = Timestamp.now();
    batch.set(doc(bobDb, 'usernames/bob_dev'), {
      uid: 'bob',
      username: 'bob_dev',
      usernameLower: 'bob_dev',
      createdAt: now,
    });
    batch.set(doc(bobDb, 'users/bob'), {
      ...validUserProfile('bob', 'bob_dev'),
      password: 'plaintext-password',
    });
    await assertFails(batch.commit());
  });

  it('allows owners to edit displayName, bio, photoUrl, and atomically change username while blocking others', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    await assertSucceeds(createProfileWithUsernameTx(aliceDb, 'alice', 'alice_dev'));
    await assertSucceeds(getDoc(doc(bobDb, 'users/alice')));

    // Owner updates displayName, bio, photoUrl
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'users/alice'), {
        displayName: 'Alice Mercer',
        bio: 'Updated bio from Android',
        photoUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/avatar.jpg',
        updatedAt: Timestamp.now(),
      }),
    );

    // Atomic username change (delete old, reserve new, update profile) SUCCEEDS
    await assertSucceeds(
      runTransaction(aliceDb, async (tx) => {
        const now = Timestamp.now();
        tx.delete(doc(aliceDb, 'usernames/alice_dev'));
        tx.set(doc(aliceDb, 'usernames/alice.new'), {
          uid: 'alice',
          username: 'Alice.New',
          usernameLower: 'alice.new',
          createdAt: now,
        });
        tx.update(doc(aliceDb, 'users/alice'), {
          username: 'Alice.New',
          usernameLower: 'alice.new',
          updatedAt: now,
        });
      }),
    );

    // Bob cannot modify Alice's profile
    await assertFails(
      updateDoc(doc(bobDb, 'users/alice'), {
        displayName: 'Hacked Alice',
        updatedAt: Timestamp.now(),
      }),
    );
  });

  it('strictly isolates private FCM devices and blocked users subcollections to the owner', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const now = Timestamp.now();

    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/devices/web-chrome'), {
        token: 'fcm_real_token_example_1234567890',
        platform: 'web',
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
      }),
    );
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/blocked/charlie'), {
        blockedUid: 'charlie',
        createdAt: now,
      }),
    );

    await assertFails(getDoc(doc(bobDb, 'users/alice/devices/web-chrome')));
    await assertFails(getDoc(doc(bobDb, 'users/alice/blocked/charlie')));
    await assertFails(
      setDoc(doc(bobDb, 'users/alice/devices/evil'), {
        token: 'evil_token_1234567890',
        platform: 'android',
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
      }),
    );
  });

  it('restricts direct chats and messages strictly to participants and prevents sender spoofing', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();

    await assertSucceeds(setDoc(doc(aliceDb, 'chats/direct-1'), validDirectChat('alice', 'bob')));
    await assertSucceeds(getDoc(doc(bobDb, 'chats/direct-1')));
    await assertFails(getDoc(doc(charlieDb, 'chats/direct-1')));

    await assertSucceeds(
      setDoc(
        doc(aliceDb, 'chats/direct-1/messages/msg-1'),
        validTextMessage('direct-1', 'alice', 'Hey Bob!'),
      ),
    );
    await assertFails(
      setDoc(
        doc(aliceDb, 'chats/direct-1/messages/msg-spoof'),
        validTextMessage('direct-1', 'bob', 'Spoof!'),
      ),
    );
    await assertFails(getDoc(doc(charlieDb, 'chats/direct-1/messages/msg-1')));
    await assertFails(
      setDoc(
        doc(charlieDb, 'chats/direct-1/messages/msg-charlie'),
        validTextMessage('direct-1', 'charlie', 'Intruder'),
      ),
    );

    await assertSucceeds(
      updateDoc(doc(bobDb, 'chats/direct-1/messages/msg-1'), {
        reactions: { '👍': ['bob'] },
        readBy: ['alice', 'bob'],
      }),
    );
    await assertFails(
      updateDoc(doc(bobDb, 'chats/direct-1/messages/msg-1'), { text: 'Tampered text' }),
    );
    await assertFails(deleteDoc(doc(aliceDb, 'chats/direct-1/messages/msg-1')));

    await assertSucceeds(
      updateDoc(doc(aliceDb, 'chats/direct-1/messages/msg-1'), {
        text: 'Hey Bob! (edited)',
        editedAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'chats/direct-1/messages/msg-1'), {
        deletedForEveryone: true,
        text: null,
        media: null,
      }),
    );
  });

  it('enforces group admin permissions vs regular member permissions', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    await assertSucceeds(
      setDoc(doc(aliceDb, 'chats/group-1'), validGroupChat('alice', ['alice', 'bob', 'charlie'])),
    );
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'chats/group-1'), { name: 'NEXORA Launch Group' }),
    );
    await assertFails(updateDoc(doc(bobDb, 'chats/group-1'), { name: 'Hijacked Group' }));
    await assertFails(deleteDoc(doc(bobDb, 'chats/group-1')));

    await assertSucceeds(
      updateDoc(doc(bobDb, 'chats/group-1'), {
        participantIds: ['alice', 'charlie'],
        updatedAt: Timestamp.now(),
      }),
    );
  });
});

// ============================================================================
// 2. REALTIME DATABASE SECURITY RULES (Presence & Typing)
// ============================================================================
describe('Realtime Database Security Rules', () => {
  it('protects online presence status so users can only write their own valid node', async () => {
    const anonRtdb = testEnv.unauthenticatedContext().database();
    const aliceRtdb = testEnv.authenticatedContext('alice').database();
    const bobRtdb = testEnv.authenticatedContext('bob').database();

    await assertFails(dbGet(dbRef(anonRtdb, 'status/alice')));
    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'status/alice'), {
        state: 'online',
        lastChanged: Date.now(),
        platform: 'web',
      }),
    );
    await assertSucceeds(dbSet(dbRef(aliceRtdb, 'status/alice/connections/web_tab_1'), true));
    await assertSucceeds(dbGet(dbRef(bobRtdb, 'status/alice')));
    await assertFails(
      dbSet(dbRef(bobRtdb, 'status/alice'), {
        state: 'offline',
        lastChanged: Date.now(),
        platform: 'android',
      }),
    );
    await assertFails(
      dbSet(dbRef(aliceRtdb, 'status/alice'), {
        state: 'invisible',
        lastChanged: Date.now(),
        platform: 'web',
      }),
    );
  });

  it('restricts typing indicators strictly to chat members and own UID', async () => {
    const aliceRtdb = testEnv.authenticatedContext('alice').database();
    const bobRtdb = testEnv.authenticatedContext('bob').database();
    const charlieRtdb = testEnv.authenticatedContext('charlie').database();

    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'chatMembers/chat-1'), {
        alice: true,
        bob: true,
      }),
    );
    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'typing/chat-1/alice'), {
        isTyping: true,
        updatedAt: Date.now(),
      }),
    );
    await assertSucceeds(dbGet(dbRef(bobRtdb, 'typing/chat-1')));
    await assertSucceeds(dbRemove(dbRef(aliceRtdb, 'typing/chat-1/alice')));

    await assertFails(
      dbSet(dbRef(bobRtdb, 'typing/chat-1/alice'), {
        isTyping: true,
        updatedAt: Date.now(),
      }),
    );
    await assertFails(dbGet(dbRef(charlieRtdb, 'typing/chat-1')));
    await assertFails(
      dbSet(dbRef(charlieRtdb, 'typing/chat-1/charlie'), {
        isTyping: true,
        updatedAt: Date.now(),
      }),
    );
    await assertFails(dbSet(dbRef(charlieRtdb, 'chatMembers/chat-1/charlie'), true));
  });
});

// ============================================================================
// 3. FIREBASE STORAGE SECURITY RULES (Profile Photos & Chat Media)
// ============================================================================
describe('Firebase Storage Security Rules', () => {
  it('enforces avatar ownership and strict MIME types', async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();
    const aliceStorage = testEnv.authenticatedContext('alice').storage();
    const bobStorage = testEnv.authenticatedContext('bob').storage();
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

    await assertFails(
      uploadBytes(storageRef(anonStorage, 'avatars/alice/p.jpg'), bytes, {
        contentType: 'image/jpeg',
      }),
    );
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, 'avatars/alice/p.jpg'), bytes, {
        contentType: 'image/jpeg',
      }),
    );
    await assertSucceeds(getBytes(storageRef(bobStorage, 'avatars/alice/p.jpg')));
    await assertFails(
      uploadBytes(storageRef(bobStorage, 'avatars/alice/p.jpg'), bytes, {
        contentType: 'image/jpeg',
      }),
    );
    await assertFails(
      uploadBytes(storageRef(aliceStorage, 'avatars/alice/evil.exe'), bytes, {
        contentType: 'application/x-msdownload',
      }),
    );
  });

  it('restricts chat images, videos, audio, and documents to Firestore chat participants', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'chats/chat-media-1'), validDirectChat('alice', 'bob'));
    });

    const aliceStorage = testEnv.authenticatedContext('alice').storage();
    const bobStorage = testEnv.authenticatedContext('bob').storage();
    const charlieStorage = testEnv.authenticatedContext('charlie').storage();
    const sampleBytes = new Uint8Array([1, 2, 3, 4, 5, 6]);

    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, 'chats/chat-media-1/images/m1/pic.png'), sampleBytes, {
        contentType: 'image/png',
      }),
    );
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, 'chats/chat-media-1/videos/m2/clip.mp4'), sampleBytes, {
        contentType: 'video/mp4',
      }),
    );
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, 'chats/chat-media-1/audio/m3/voice.ogg'), sampleBytes, {
        contentType: 'audio/ogg',
      }),
    );
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, 'chats/chat-media-1/documents/m4/spec.pdf'), sampleBytes, {
        contentType: 'application/pdf',
      }),
    );
    await assertSucceeds(
      getBytes(storageRef(bobStorage, 'chats/chat-media-1/images/m1/pic.png')),
    );
    await assertFails(
      uploadBytes(storageRef(aliceStorage, 'chats/chat-media-1/images/m5/bad.html'), sampleBytes, {
        contentType: 'text/html',
      }),
    );
    await assertFails(
      uploadBytes(storageRef(charlieStorage, 'chats/chat-media-1/images/m6/hack.png'), sampleBytes, {
        contentType: 'image/png',
      }),
    );
    await assertFails(
      getBytes(storageRef(charlieStorage, 'chats/chat-media-1/images/m1/pic.png')),
    );
  });
});
