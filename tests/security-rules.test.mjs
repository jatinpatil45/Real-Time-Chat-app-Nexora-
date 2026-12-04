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
    displayName: `User ${uid}`,
    username,
    email: `${uid}@nexora.app`,
    phoneNumber: null,
    photoURL: null,
    bio: 'Hello NEXORA',
    isOnline: true,
    lastSeen: now,
    settings: {
      readReceipts: true,
      lastSeenVisibility: 'everyone',
      notificationsEnabled: true,
    },
    createdAt: now,
    updatedAt: now,
  };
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
    await assertFails(getDoc(doc(anonDb, 'chats/chat-1')));
  });

  it('allows owners to manage their own profile and blocks other users from modifying it', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice'), validUserProfile('alice', 'alice_dev')),
    );
    await assertSucceeds(getDoc(doc(bobDb, 'users/alice')));
    await assertFails(
      updateDoc(doc(bobDb, 'users/alice'), { displayName: 'Hacked Alice' }),
    );
    await assertFails(
      setDoc(doc(aliceDb, 'users/bob'), validUserProfile('bob', 'bob_dev')),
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

    // Bob must NOT be able to read or write Alice's FCM tokens or block list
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

  it('enforces unique username reservations and prevents spoofing', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const now = Timestamp.now();

    await assertSucceeds(
      setDoc(doc(aliceDb, 'usernames/alice_dev'), { uid: 'alice', createdAt: now }),
    );
    await assertFails(
      setDoc(doc(bobDb, 'usernames/alice_dev'), { uid: 'bob', createdAt: now }),
    );
    await assertFails(
      setDoc(doc(bobDb, 'usernames/fake_handle'), { uid: 'alice', createdAt: now }),
    );
    await assertFails(
      setDoc(doc(bobDb, 'usernames/INVALID SPACE!'), { uid: 'bob', createdAt: now }),
    );
  });

  it('restricts direct chats and messages strictly to participants and prevents sender spoofing', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();

    await assertSucceeds(setDoc(doc(aliceDb, 'chats/direct-1'), validDirectChat('alice', 'bob')));
    await assertSucceeds(getDoc(doc(bobDb, 'chats/direct-1')));
    await assertFails(getDoc(doc(charlieDb, 'chats/direct-1')));

    // Alice sends a valid message
    await assertSucceeds(
      setDoc(doc(aliceDb, 'chats/direct-1/messages/msg-1'), validTextMessage('direct-1', 'alice', 'Hey Bob!')),
    );

    // Alice cannot spoof Bob as sender
    await assertFails(
      setDoc(doc(aliceDb, 'chats/direct-1/messages/msg-spoof'), validTextMessage('direct-1', 'bob', 'Spoof!')),
    );

    // Non-participant Charlie cannot read or write messages
    await assertFails(getDoc(doc(charlieDb, 'chats/direct-1/messages/msg-1')));
    await assertFails(
      setDoc(doc(charlieDb, 'chats/direct-1/messages/msg-charlie'), validTextMessage('direct-1', 'charlie', 'Intruder')),
    );

    // Bob can add a reaction / read receipt, but CANNOT edit Alice's text or hard-delete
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

    // Alice (sender) can edit and soft-delete for everyone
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

    // Admin Alice can rename group
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'chats/group-1'), { name: 'NEXORA Launch Group' }),
    );

    // Non-admin Bob cannot rename group or delete it
    await assertFails(updateDoc(doc(bobDb, 'chats/group-1'), { name: 'Hijacked Group' }));
    await assertFails(deleteDoc(doc(bobDb, 'chats/group-1')));

    // Non-admin Bob CAN leave the group by removing only himself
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

    // Multi-device connection key works
    await assertSucceeds(dbSet(dbRef(aliceRtdb, 'status/alice/connections/web_tab_1'), true));

    // Bob can read Alice's presence, cannot modify it
    await assertSucceeds(dbGet(dbRef(bobRtdb, 'status/alice')));
    await assertFails(
      dbSet(dbRef(bobRtdb, 'status/alice'), {
        state: 'offline',
        lastChanged: Date.now(),
        platform: 'android',
      }),
    );

    // Schema validation rejects invalid states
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

    // Alice initializes chatMembers for chat-1
    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'chatMembers/chat-1'), {
        alice: true,
        bob: true,
      }),
    );

    // Alice writes & clears her own typing indicator
    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'typing/chat-1/alice'), {
        isTyping: true,
        updatedAt: Date.now(),
      }),
    );
    await assertSucceeds(dbGet(dbRef(bobRtdb, 'typing/chat-1')));
    await assertSucceeds(dbRemove(dbRef(aliceRtdb, 'typing/chat-1/alice')));

    // Bob cannot spoof Alice's typing status
    await assertFails(
      dbSet(dbRef(bobRtdb, 'typing/chat-1/alice'), {
        isTyping: true,
        updatedAt: Date.now(),
      }),
    );

    // Non-member Charlie cannot read typing, write typing, or add himself to chatMembers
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
// 3. FIREBASE STORAGE SECURITY RULES (Local Emulator Suite)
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

    // Signed-in Bob can view Alice's avatar, cannot overwrite it
    await assertSucceeds(getBytes(storageRef(bobStorage, 'avatars/alice/p.jpg')));
    await assertFails(
      uploadBytes(storageRef(bobStorage, 'avatars/alice/p.jpg'), bytes, {
        contentType: 'image/jpeg',
      }),
    );

    // Non-image content type is rejected
    await assertFails(
      uploadBytes(storageRef(aliceStorage, 'avatars/alice/evil.exe'), bytes, {
        contentType: 'application/x-msdownload',
      }),
    );
  });

  it('restricts chat images, videos, audio, and documents to Firestore chat participants', async () => {
    // Seed chat document with Alice and Bob as participants
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'chats/chat-media-1'), validDirectChat('alice', 'bob'));
    });

    const aliceStorage = testEnv.authenticatedContext('alice').storage();
    const bobStorage = testEnv.authenticatedContext('bob').storage();
    const charlieStorage = testEnv.authenticatedContext('charlie').storage();
    const sampleBytes = new Uint8Array([1, 2, 3, 4, 5, 6]);

    // Participants can upload images, videos, audio, and PDF documents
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

    // Bob (participant) can read Alice's uploaded image
    await assertSucceeds(
      getBytes(storageRef(bobStorage, 'chats/chat-media-1/images/m1/pic.png')),
    );

    // Wrong MIME type in images path is rejected
    await assertFails(
      uploadBytes(storageRef(aliceStorage, 'chats/chat-media-1/images/m5/bad.html'), sampleBytes, {
        contentType: 'text/html',
      }),
    );

    // Non-participant Charlie cannot upload or read chat media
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
