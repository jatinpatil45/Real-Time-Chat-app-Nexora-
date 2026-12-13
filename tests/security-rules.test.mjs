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
import { ref as storageRef, uploadBytes, getBytes, deleteObject } from 'firebase/storage';

const PROJECT_ID = 'nexora-messaging-app';
const ROOT = process.cwd();

let testEnv;

function validUserProfile(uid, username, email = `${uid}@nexora.app`) {
  const now = Timestamp.now();
  return {
    uid,
    username,
    usernameLower: username.toLowerCase(),
    displayName: `User ${uid}`,
    email,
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

async function createProfileWithUsernameTx(db, uid, username, email = `${uid}@nexora.app`) {
  const usernameLower = username.toLowerCase();
  const profile = validUserProfile(uid, username, email);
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
    media: null,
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
// 1. CLOUD FIRESTORE SECURITY RULES (Phase 6 Hardened)
// ============================================================================
describe('Firestore Security Rules', () => {
  it('denies all unauthenticated reads and writes', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'users/alice')));
    await assertFails(setDoc(doc(anonDb, 'users/alice'), validUserProfile('alice', 'alice_dev')));
    await assertFails(getDoc(doc(anonDb, 'usernames/alice_dev')));
    await assertFails(getDoc(doc(anonDb, 'chats/dm_alice_bob')));
  });

  it('restricts unauthorized profile modifications, email spoofing, role injection, and password fields', async () => {
    const aliceDb = testEnv.authenticatedContext('alice', { email: 'alice@nexora.app' }).firestore();
    const bobDb = testEnv.authenticatedContext('bob', { email: 'bob@nexora.app' }).firestore();

    // Cannot create profile without atomic username reservation
    await assertFails(
      setDoc(doc(aliceDb, 'users/alice'), validUserProfile('alice', 'Alice_Dev')),
    );

    // Cannot forge mismatched email on create
    await assert.rejects(() =>
      createProfileWithUsernameTx(aliceDb, 'alice', 'Alice_Dev', 'spoofed@evil.com'),
    );

    // Valid atomic create succeeds
    await assertSucceeds(createProfileWithUsernameTx(aliceDb, 'alice', 'Alice_Dev'));

    // Duplicate case-insensitive username fails
    await assert.rejects(
      () => createProfileWithUsernameTx(bobDb, 'bob', 'ALICE_DEV'),
      /USERNAME_TAKEN/,
    );

    // Bob cannot modify Alice's profile
    await assertFails(
      updateDoc(doc(bobDb, 'users/alice'), { displayName: 'Hacked Alice', updatedAt: Timestamp.now() }),
    );

    // Alice cannot mutate her own email, uid, or inject privileged fields (role/isAdmin) or javascript: photoUrl
    await assertFails(
      updateDoc(doc(aliceDb, 'users/alice'), { email: 'other@nexora.app', updatedAt: Timestamp.now() }),
    );
    await assertFails(
      updateDoc(doc(aliceDb, 'users/alice'), { role: 'superadmin', updatedAt: Timestamp.now() }),
    );
    await assertFails(
      updateDoc(doc(aliceDb, 'users/alice'), { photoUrl: 'javascript:alert(1)', updatedAt: Timestamp.now() }),
    );

    // Password field blocked on profile creation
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

  it('isolates private devices (multi-device FCM), chatPrefs (pin/archive/mute), and blocked list to owner', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const now = Timestamp.now();

    // Multi-device FCM registration for Alice (web + android)
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/devices/web_device_1'), {
        token: 'fcm_web_token_1234567890',
        platform: 'web',
        deviceName: 'Chrome Desktop',
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
      }),
    );
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/devices/android_device_1'), {
        token: 'fcm_android_token_0987654321',
        platform: 'android',
        deviceName: 'Pixel 7',
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
      }),
    );
    // Bob cannot read or write Alice's FCM tokens
    await assertFails(getDoc(doc(bobDb, 'users/alice/devices/web_device_1')));
    await assertFails(
      setDoc(doc(bobDb, 'users/alice/devices/evil_device'), {
        token: 'stolen_token_1234567890',
        platform: 'web',
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
      }),
    );

    // chatPrefs owner isolation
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

    // blocked list owner isolation
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/blocked/bob'), {
        blockedUid: 'bob',
        createdAt: now,
      }),
    );
    await assertFails(getDoc(doc(bobDb, 'users/alice/blocked/bob')));

    // Per-chat wallpaper & clearedAt in chatPrefs: owner allowed, Base64 rejected, other user blocked
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/chatPrefs/dm_alice_bob'), {
        chatId: 'dm_alice_bob',
        pinned: true,
        archived: false,
        muted: false,
        wallpaperType: 'gradient',
        wallpaperColor: 'aurora',
        wallpaperImageUrl: null,
        wallpaperUpdatedAt: now,
        clearedAt: now,
        updatedAt: now,
      }),
    );
    await assertFails(
      setDoc(doc(aliceDb, 'users/alice/chatPrefs/dm_alice_bob'), {
        chatId: 'dm_alice_bob',
        pinned: false,
        archived: false,
        muted: false,
        wallpaperType: 'custom',
        wallpaperColor: null,
        wallpaperImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        wallpaperUpdatedAt: now,
        updatedAt: now,
      }),
    );
    await assertFails(getDoc(doc(bobDb, 'users/alice/chatPrefs/dm_alice_bob')));

    // Safety reports: write-only from reporter, self-report blocked, client reads blocked
    await assertSucceeds(
      setDoc(doc(aliceDb, 'reports/rep_1'), {
        reportId: 'rep_1',
        reporterUid: 'alice',
        reportedUid: 'bob',
        chatId: 'dm_alice_bob',
        reason: 'Spam messages in private chat',
        createdAt: now,
      }),
    );
    await assertFails(getDoc(doc(aliceDb, 'reports/rep_1')));
    await assertFails(
      setDoc(doc(aliceDb, 'reports/rep_self'), {
        reportId: 'rep_self',
        reporterUid: 'alice',
        reportedUid: 'alice',
        chatId: null,
        reason: 'Self report invalid',
        createdAt: now,
      }),
    );
  });

  it('prevents cursor spoofing, unauthorized message deletion, forged system messages, and bad media paths', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();

    const chatId = buildPrivateChatId('alice', 'bob');
    await assertSucceeds(setDoc(doc(aliceDb, `chats/${chatId}`), validPrivateChat('alice', 'bob')));
    await assertFails(getDoc(doc(charlieDb, `chats/${chatId}`)));

    const now = Timestamp.now();

    // Own cursor update succeeds; forging another user's read/delivered cursor FAILS
    await assertSucceeds(
      updateDoc(doc(bobDb, `chats/${chatId}`), {
        'deliveredCursors.bob': now,
        'readCursors.bob': now,
        'unreadCounts.bob': 0,
      }),
    );
    await assertFails(
      updateDoc(doc(aliceDb, `chats/${chatId}`), {
        'readCursors.bob': Timestamp.fromMillis(now.toMillis() + 5000),
      }),
    );

    // Client cannot forge a system message
    await assertFails(
      setDoc(doc(aliceDb, `chats/${chatId}/messages/msg-sys`), {
        messageId: 'msg-sys',
        senderId: 'alice',
        text: 'Fake system announcement',
        type: 'system',
        media: null,
        createdAt: now,
        editedAt: null,
        replyTo: null,
        deleted: false,
      }),
    );

    // Valid image media metadata succeeds; mismatched storagePath from another chat FAILS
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
      setDoc(doc(aliceDb, `chats/${chatId}/messages/msg-badpath`), {
        messageId: 'msg-badpath',
        senderId: 'alice',
        text: 'Cross-chat path',
        type: 'image',
        media: {
          url: 'https://firebasestorage.googleapis.com/v0/b/test/o/other.png?alt=media',
          storagePath: 'chats/other_chat/images/msg-badpath/other.png',
          fileName: 'other.png',
          mimeType: 'image/png',
          sizeBytes: 1024,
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

    // Unauthorized message deletion & hard deletion strictly blocked
    await assertSucceeds(
      setDoc(doc(aliceDb, `chats/${chatId}/messages/m-alice`), validTextMessage('m-alice', 'alice', 'Original')),
    );
    // Hard delete forbidden even by original sender
    await assertFails(deleteDoc(doc(aliceDb, `chats/${chatId}/messages/m-alice`)));
    await assertFails(deleteDoc(doc(bobDb, `chats/${chatId}/messages/m-alice`)));
    // Bob cannot soft-delete or edit Alice's message
    await assertFails(
      updateDoc(doc(bobDb, `chats/${chatId}/messages/m-alice`), {
        deleted: true,
        text: '',
        media: null,
        editedAt: now,
      }),
    );
    // Original sender Alice can soft-delete her own message once, and cannot re-edit after deletion
    await assertSucceeds(
      updateDoc(doc(aliceDb, `chats/${chatId}/messages/m-alice`), {
        deleted: true,
        text: '',
        media: null,
        editedAt: now,
      }),
    );
    await assertFails(
      updateDoc(doc(aliceDb, `chats/${chatId}/messages/m-alice`), {
        deleted: false,
        text: 'Resurrected',
        editedAt: now,
      }),
    );

    // Blocking enforcement
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/blocked/bob'), { blockedUid: 'bob', createdAt: now }),
    );
    await assertFails(
      setDoc(
        doc(bobDb, `chats/${chatId}/messages/msg-blocked`),
        validTextMessage('msg-blocked', 'bob', 'Should be blocked'),
      ),
    );
    await assertSucceeds(deleteDoc(doc(aliceDb, 'users/alice/blocked/bob')));
    await assertSucceeds(
      setDoc(
        doc(bobDb, `chats/${chatId}/messages/msg-unblocked`),
        validTextMessage('msg-unblocked', 'bob', 'Back online!'),
      ),
    );
  });

  it('enforces group admin roles, prevents non-admin adminIds tampering on leave, and verifies handoff', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();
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

    // Non-admin Dave CANNOT rename, delete, or tamper with adminIds while leaving
    await assertFails(updateDoc(doc(daveDb, 'chats/grp-1'), { name: 'Hijacked', updatedAt: Timestamp.now() }));
    await assertFails(deleteDoc(doc(daveDb, 'chats/grp-1')));
    await assertFails(
      updateDoc(doc(daveDb, 'chats/grp-1'), {
        members: ['alice', 'bob', 'charlie'],
        adminIds: ['charlie'], // Tampering with adminIds as a non-admin!
        updatedAt: Timestamp.now(),
      }),
    );

    // Non-admin Dave CAN send messages and leave cleanly without altering adminIds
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

    // Co-admin Bob leaves while Alice remains admin: Bob CANNOT also remove Alice from adminIds
    await assertFails(
      updateDoc(doc(bobDb, 'chats/grp-1'), {
        members: ['alice', 'charlie'],
        adminIds: ['charlie'],
        updatedAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(bobDb, 'chats/grp-1'), {
        members: ['alice', 'charlie'],
        adminIds: ['alice'],
        updatedAt: Timestamp.now(),
      }),
    );

    // Last admin Alice leaves -> promotes remaining member Charlie
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'chats/grp-1'), {
        members: ['charlie'],
        adminIds: ['charlie'],
        updatedAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(charlieDb, 'chats/grp-1'), {
        description: 'Charlie is now admin',
        updatedAt: Timestamp.now(),
      }),
    );
  });
});

// ============================================================================
// 2. REALTIME DATABASE SECURITY RULES (Multi-Device Presence & Typing)
// ============================================================================
describe('Realtime Database Security Rules', () => {
  it('enforces multi-device /presence ownership, rejects legacy /status writes and future timestamp spoofing', async () => {
    const anonRtdb = testEnv.unauthenticatedContext().database();
    const aliceRtdb = testEnv.authenticatedContext('alice').database();
    const bobRtdb = testEnv.authenticatedContext('bob').database();

    await assertFails(dbGet(dbRef(anonRtdb, 'presence/alice')));

    // Legacy /status path is locked down
    await assertFails(
      dbSet(dbRef(aliceRtdb, 'status/alice'), { state: 'online', lastChanged: Date.now(), platform: 'web' }),
    );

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

    // Invalid platform or spoofed far-future timestamp rejected
    await assertFails(
      dbSet(dbRef(aliceRtdb, 'presence/alice/connections/bad'), {
        platform: 'toaster',
        connectedAt: Date.now(),
      }),
    );
    await assertFails(
      dbSet(dbRef(aliceRtdb, 'presence/alice/lastSeen'), Date.now() + 3_600_000),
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
// 3. FIREBASE STORAGE SECURITY RULES (Avatars, Group Icons, Immutable Media)
// ============================================================================
describe('Firebase Storage Security Rules', () => {
  it('enforces avatar ownership, group admin avatar uploads, immutable media, and sender/admin-only deletion', async () => {
    const chatId = buildPrivateChatId('alice', 'bob');
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `chats/${chatId}`), validPrivateChat('alice', 'bob'));
      await setDoc(
        doc(ctx.firestore(), `chats/${chatId}/messages/m1`),
        validTextMessage('m1', 'alice', 'Photo'),
      );
      await setDoc(
        doc(ctx.firestore(), 'chats/grp-media'),
        validGroupChat('grp-media', 'alice', ['alice', 'bob']),
      );
      await setDoc(
        doc(ctx.firestore(), 'chats/grp-media/messages/gm1'),
        validTextMessage('gm1', 'bob', 'Bob photo'),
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

    // Chat media uploads: members allowed, non-member Charlie blocked, exe blocked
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

    // Immutable media: Bob CANNOT overwrite or delete Alice's uploaded image in 1:1 chat
    await assertFails(
      uploadBytes(storageRef(bobStorage, `chats/${chatId}/images/m1/pic.png`), sampleBytes, {
        contentType: 'image/png',
      }),
    );
    await assertFails(deleteObject(storageRef(bobStorage, `chats/${chatId}/images/m1/pic.png`)));

    // Original sender Alice CAN delete her own uploaded image
    await assertSucceeds(deleteObject(storageRef(aliceStorage, `chats/${chatId}/images/m1/pic.png`)));

    // Group admin Alice CAN delete regular member Bob's group attachment for moderation
    await assertSucceeds(
      uploadBytes(storageRef(bobStorage, 'chats/grp-media/images/gm1/bob.png'), sampleBytes, {
        contentType: 'image/png',
      }),
    );
    await assertSucceeds(deleteObject(storageRef(aliceStorage, 'chats/grp-media/images/gm1/bob.png')));

    // Non-member Charlie & disallowed MIME types blocked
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

    // Private chat wallpapers: owner-only upload/read, non-owner & invalid MIME rejected
    await assertSucceeds(
      uploadBytes(storageRef(aliceStorage, `wallpapers/alice/${chatId}/wp_1.jpg`), sampleBytes, {
        contentType: 'image/jpeg',
      }),
    );
    await assertSucceeds(getBytes(storageRef(aliceStorage, `wallpapers/alice/${chatId}/wp_1.jpg`)));
    await assertFails(getBytes(storageRef(bobStorage, `wallpapers/alice/${chatId}/wp_1.jpg`)));
    await assertFails(
      uploadBytes(storageRef(bobStorage, `wallpapers/alice/${chatId}/wp_spoof.jpg`), sampleBytes, {
        contentType: 'image/jpeg',
      }),
    );
    await assertFails(
      uploadBytes(storageRef(aliceStorage, `wallpapers/alice/${chatId}/wp_bad.pdf`), sampleBytes, {
        contentType: 'application/pdf',
      }),
    );
  });
});
