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

function buildPrivateChatId(uidA, uidB) {
  const sorted = [uidA, uidB].sort();
  return `dm_${sorted[0]}_${sorted[1]}`;
}

function validPrivateChat(uidA, uidB) {
  const now = Timestamp.now();
  const sorted = [uidA, uidB].sort();
  const chatId = `dm_${sorted[0]}_${sorted[1]}`;
  return {
    chatId,
    type: 'private',
    members: sorted,
    lastMessage: '',
    lastMessageType: null,
    lastMessageSenderId: null,
    lastMessageAt: null,
    unreadCounts: { [sorted[0]]: 0, [sorted[1]]: 0 },
    deliveredCursors: {},
    readCursors: {},
    createdBy: uidA,
    createdAt: now,
    updatedAt: now,
  };
}

function validGroupChat(chatId, adminUid, members) {
  const now = Timestamp.now();
  return {
    chatId,
    type: 'group',
    members,
    adminIds: [adminUid],
    name: 'NEXORA Core Team',
    description: 'Engineering team chat',
    photoUrl: null,
    lastMessage: '',
    lastMessageType: null,
    lastMessageSenderId: null,
    lastMessageAt: null,
    unreadCounts: Object.fromEntries(members.map((u) => [u, 0])),
    deliveredCursors: {},
    readCursors: {},
    createdBy: adminUid,
    createdAt: now,
    updatedAt: now,
  };
}

function validTextMessage(messageId, senderId, text = 'Hello!', replyTo = null) {
  return {
    messageId,
    senderId,
    text,
    type: 'text',
    createdAt: Timestamp.now(),
    editedAt: null,
    replyTo,
    deleted: false,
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
    await assertFails(getDoc(doc(anonDb, 'chats/dm_alice_bob')));
  });

  it('enforces atomic unique username reservation and blocks storing passwords in Firestore', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    await assertFails(
      setDoc(doc(aliceDb, 'users/alice'), validUserProfile('alice', 'Alice_Dev')),
    );
    await assertSucceeds(createProfileWithUsernameTx(aliceDb, 'alice', 'Alice_Dev'));
    await assert.rejects(
      () => createProfileWithUsernameTx(bobDb, 'bob', 'ALICE_DEV'),
      /USERNAME_TAKEN/,
    );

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

  it('isolates private chatPrefs (pin/archive/mute), blocked list, and devices to the owner', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const now = Timestamp.now();

    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/chatPrefs/dm_alice_bob'), {
        chatId: 'dm_alice_bob',
        pinned: true,
        archived: false,
        muted: true,
        updatedAt: now,
      }),
    );
    await assertFails(getDoc(doc(bobDb, 'users/alice/chatPrefs/dm_alice_bob')));
    await assertFails(
      setDoc(doc(bobDb, 'users/alice/chatPrefs/dm_alice_bob'), {
        chatId: 'dm_alice_bob',
        pinned: false,
        archived: true,
        muted: false,
        updatedAt: now,
      }),
    );

    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/blocked/bob'), {
        blockedUid: 'bob',
        createdAt: now,
      }),
    );
    await assertFails(getDoc(doc(bobDb, 'users/alice/blocked/bob')));
  });

  it('enforces private chats, per-user delivery/read cursors, user blocking, media metadata, and blocks Base64', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();

    const chatId = buildPrivateChatId('alice', 'bob');
    await assertSucceeds(setDoc(doc(aliceDb, `chats/${chatId}`), validPrivateChat('alice', 'bob')));
    await assertFails(getDoc(doc(charlieDb, `chats/${chatId}`)));

    // Per-user delivery and read cursors update cleanly
    const now = Timestamp.now();
    await assertSucceeds(
      updateDoc(doc(bobDb, `chats/${chatId}`), {
        'deliveredCursors.bob': now,
        'readCursors.bob': now,
        'unreadCounts.bob': 0,
      }),
    );

    // Valid image media message metadata succeeds; Base64 URL or oversized bytes fail
    await assertSucceeds(
      setDoc(doc(aliceDb, `chats/${chatId}/messages/msg-img`), {
        messageId: 'msg-img',
        senderId: 'alice',
        text: 'Check this photo',
        type: 'image',
        media: {
          url: 'https://firebasestorage.googleapis.com/v0/b/test/o/pic.png?alt=media',
          storagePath: `chats/${chatId}/images/msg-img/pic.png`,
          fileName: 'pic.png',
          mimeType: 'image/png',
          sizeBytes: 204800,
        },
        createdAt: now,
        editedAt: null,
        replyTo: null,
        deleted: false,
      }),
    );
    await assertFails(
      setDoc(
        doc(aliceDb, `chats/${chatId}/messages/msg-b64`),
        validTextMessage('msg-b64', 'alice', 'data:image/png;base64,iVBORw0KGgo='),
      ),
    );

    // Blocking Bob prevents Bob from sending new messages in the private chat
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/blocked/bob'), { blockedUid: 'bob', createdAt: now }),
    );
    await assertFails(
      setDoc(
        doc(bobDb, `chats/${chatId}/messages/msg-blocked`),
        validTextMessage('msg-blocked', 'bob', 'Should be blocked'),
      ),
    );

    // Unblocking restores messaging
    await assertSucceeds(deleteDoc(doc(aliceDb, 'users/alice/blocked/bob')));
    await assertSucceeds(
      setDoc(
        doc(bobDb, `chats/${chatId}/messages/msg-unblocked`),
        validTextMessage('msg-unblocked', 'bob', 'Back online!'),
      ),
    );
  });

  it('enforces group admin roles, member management, and leave-group authorization', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const daveDb = testEnv.authenticatedContext('dave').firestore();

    await assertSucceeds(
      setDoc(
        doc(aliceDb, 'chats/grp-1'),
        validGroupChat('grp-1', 'alice', ['alice', 'bob', 'charlie']),
      ),
    );

    // Admin Alice can rename group, add Dave, and promote Bob to admin
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'chats/grp-1'), {
        name: 'NEXORA Product Squad',
        members: ['alice', 'bob', 'charlie', 'dave'],
        adminIds: ['alice', 'bob'],
        updatedAt: Timestamp.now(),
      }),
    );

    // Non-admin Dave cannot rename group or delete it, CAN send a message, and CAN leave group
    await assertFails(updateDoc(doc(daveDb, 'chats/grp-1'), { name: 'Hijacked', updatedAt: Timestamp.now() }));
    await assertFails(deleteDoc(doc(daveDb, 'chats/grp-1')));
    await assertSucceeds(
      setDoc(
        doc(daveDb, 'chats/grp-1/messages/m-dave'),
        validTextMessage('m-dave', 'dave', 'Hi group!'),
      ),
    );
    await assertSucceeds(
      updateDoc(doc(daveDb, 'chats/grp-1'), {
        members: ['alice', 'bob', 'charlie'],
        adminIds: ['alice', 'bob'],
        updatedAt: Timestamp.now(),
      }),
    );

    // Promoted admin Bob can now update description
    await assertSucceeds(
      updateDoc(doc(bobDb, 'chats/grp-1'), {
        description: 'Updated by co-admin Bob',
        updatedAt: Timestamp.now(),
      }),
    );
  });
});

// ============================================================================
// 2. REALTIME DATABASE SECURITY RULES (Multi-Device Presence & Typing)
// ============================================================================
describe('Realtime Database Security Rules', () => {
  it('supports multi-device /presence/{uid}/connections and /lastSeen owned strictly by uid', async () => {
    const anonRtdb = testEnv.unauthenticatedContext().database();
    const aliceRtdb = testEnv.authenticatedContext('alice').database();
    const bobRtdb = testEnv.authenticatedContext('bob').database();

    await assertFails(dbGet(dbRef(anonRtdb, 'presence/alice')));

    // Alice connects from BOTH Web and Android simultaneously
    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'presence/alice/connections/web_1'), {
        platform: 'web',
        connectedAt: Date.now(),
      }),
    );
    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'presence/alice/connections/android_1'), {
        platform: 'android',
        connectedAt: Date.now(),
      }),
    );
    await assertSucceeds(dbSet(dbRef(aliceRtdb, 'presence/alice/lastSeen'), Date.now()));

    // Bob can read Alice's presence, cannot modify it
    await assertSucceeds(dbGet(dbRef(bobRtdb, 'presence/alice')));
    await assertFails(
      dbSet(dbRef(bobRtdb, 'presence/alice/connections/spoof'), {
        platform: 'web',
        connectedAt: Date.now(),
      }),
    );

    // Invalid platform rejected
    await assertFails(
      dbSet(dbRef(aliceRtdb, 'presence/alice/connections/bad'), {
        platform: 'toaster',
        connectedAt: Date.now(),
      }),
    );
  });

  it('restricts typing indicators strictly to chat members and own UID', async () => {
    const aliceRtdb = testEnv.authenticatedContext('alice').database();
    const bobRtdb = testEnv.authenticatedContext('bob').database();
    const charlieRtdb = testEnv.authenticatedContext('charlie').database();

    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'chatMembers/chat-1'), { alice: true, bob: true }),
    );
    await assertSucceeds(
      dbSet(dbRef(aliceRtdb, 'typing/chat-1/alice'), {
        isTyping: true,
        displayName: 'Alice',
        updatedAt: Date.now(),
      }),
    );
    await assertSucceeds(dbGet(dbRef(bobRtdb, 'typing/chat-1')));
    await assertSucceeds(dbRemove(dbRef(aliceRtdb, 'typing/chat-1/alice')));
    await assertFails(dbGet(dbRef(charlieRtdb, 'typing/chat-1')));
    await assertFails(
      dbSet(dbRef(bobRtdb, 'typing/chat-1/alice'), { isTyping: true, updatedAt: Date.now() }),
    );
  });
});

// ============================================================================
// 3. FIREBASE STORAGE SECURITY RULES (Avatars, Group Icons, Media)
// ============================================================================
describe('Firebase Storage Security Rules', () => {
  it('enforces avatar ownership, group admin avatar uploads, and chat member media uploads', async () => {
    const chatId = buildPrivateChatId('alice', 'bob');
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `chats/${chatId}`), validPrivateChat('alice', 'bob'));
      await setDoc(
        doc(ctx.firestore(), 'chats/grp-media'),
        validGroupChat('grp-media', 'alice', ['alice', 'bob']),
      );
    });

    const aliceStorage = testEnv.authenticatedContext('alice').storage();
    const bobStorage = testEnv.authenticatedContext('bob').storage();
    const charlieStorage = testEnv.authenticatedContext('charlie').storage();
    const sampleBytes = new Uint8Array([1, 2, 3, 4, 5, 6]);

    // Group avatar: Admin Alice allowed, regular member Bob blocked
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, 'groups/grp-media/avatar/icon.png'), sampleBytes, {
        contentType: 'image/png',
      }),
    );
    await assertFails(
      uploadBytes(storageRef(bobStorage, 'groups/grp-media/avatar/icon.png'), sampleBytes, {
        contentType: 'image/png',
      }),
    );

    // Chat media (image, video, audio, document): members allowed, non-member Charlie blocked
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, `chats/${chatId}/images/m1/pic.png`), sampleBytes, {
        contentType: 'image/png',
      }),
    );
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, `chats/${chatId}/videos/m2/clip.mp4`), sampleBytes, {
        contentType: 'video/mp4',
      }),
    );
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, `chats/${chatId}/audio/m3/voice.ogg`), sampleBytes, {
        contentType: 'audio/ogg',
      }),
    );
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, `chats/${chatId}/documents/m4/spec.pdf`), sampleBytes, {
        contentType: 'application/pdf',
      }),
    );
    await assertSucceeds(getBytes(storageRef(bobStorage, `chats/${chatId}/images/m1/pic.png`)));
    await assertFails(
      uploadBytes(storageRef(charlieStorage, `chats/${chatId}/images/m5/hack.png`), sampleBytes, {
        contentType: 'image/png',
      }),
    );
    await assertFails(
      uploadBytes(storageRef(aliceStorage, `chats/${chatId}/documents/m6/evil.exe`), sampleBytes, {
        contentType: 'application/x-msdownload',
      }),
    );
  });
});
