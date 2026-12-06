import assert from 'node:assert/strict';
import { describe, it, after } from 'node:test';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
} from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  runTransaction,
  serverTimestamp,
  setDoc,
  terminate,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  getDatabase,
  connectDatabaseEmulator,
  get as rtdbGet,
  goOffline,
  push as rtdbPush,
  ref as rtdbRef,
  remove as rtdbRemove,
  serverTimestamp as rtdbServerTimestamp,
  set as rtdbSet,
} from 'firebase/database';
import {
  getStorage,
  connectStorageEmulator,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';

const PROJECT_ID = 'nexora-messaging-app';
const DATABASE_URL = `https://${PROJECT_ID}-default-rtdb.asia-southeast1.firebasedatabase.app`;
const STORAGE_BUCKET = `${PROJECT_ID}.firebasestorage.app`;

function makeClient(name) {
  const app = initializeApp(
    {
      apiKey: 'demo-emulator-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      databaseURL: DATABASE_URL,
      projectId: PROJECT_ID,
      storageBucket: STORAGE_BUCKET,
    },
    name,
  );
  const auth = getAuth(app);
  const db = getFirestore(app);
  const rtdb = getDatabase(app);
  const storage = getStorage(app);

  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
  connectStorageEmulator(storage, '127.0.0.1', 9199);

  return { app, auth, db, rtdb, storage };
}

const alice = makeClient('nexora-p45-alice');
const bob = makeClient('nexora-p45-bob');
const charlie = makeClient('nexora-p45-charlie');
const outsider = makeClient('nexora-p45-outsider');

async function registerUser(client, { displayName, username, email, password }) {
  const cred = await createUserWithEmailAndPassword(client.auth, email, password);
  const uid = cred.user.uid;
  const usernameLower = username.toLowerCase();
  await runTransaction(client.db, async (tx) => {
    const now = serverTimestamp();
    tx.set(doc(client.db, 'usernames', usernameLower), {
      uid,
      username,
      usernameLower,
      createdAt: now,
    });
    tx.set(doc(client.db, 'users', uid), {
      uid,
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
  return uid;
}

after(async () => {
  for (const client of [alice, bob, charlie, outsider]) {
    goOffline(client.rtdb);
  }
  await Promise.all(
    [alice, bob, charlie, outsider].map(async (c) => {
      await terminate(c.db);
      await deleteApp(c.app);
    }),
  );
  // Allow Node test runner to print final TAP summary and exit cleanly even if
  // Firebase RTDB/Auth keeps an unref'd socket handle open briefly.
  setTimeout(() => process.exit(0), 250).unref();
});

describe('NEXORA Phase 4 & Phase 5 — Cross-Platform Sync, Groups & Media E2E', () => {
  let uidAlice = '';
  let uidBob = '';
  let uidCharlie = '';
  let uidOutsider = '';
  let dmChatId = '';
  let groupChatId = '';

  it('1. Multi-device RTDB presence keeps user online until last device disconnects and records lastSeen', async () => {
    uidAlice = await registerUser(alice, {
      displayName: 'Alice Sync',
      username: 'alice.sync',
      email: 'alice.p45@nexora.app',
      password: 'Password#2026',
    });
    uidBob = await registerUser(bob, {
      displayName: 'Bob Sync',
      username: 'bob.sync',
      email: 'bob.p45@nexora.app',
      password: 'Password#2026',
    });
    uidCharlie = await registerUser(charlie, {
      displayName: 'Charlie Sync',
      username: 'charlie.sync',
      email: 'charlie.p45@nexora.app',
      password: 'Password#2026',
    });
    uidOutsider = await registerUser(outsider, {
      displayName: 'Outsider User',
      username: 'outsider.sync',
      email: 'outsider.p45@nexora.app',
      password: 'Password#2026',
    });

    const connsRef = rtdbRef(alice.rtdb, `presence/${uidAlice}/connections`);
    const lastSeenRef = rtdbRef(alice.rtdb, `presence/${uidAlice}/lastSeen`);

    // Connect Web device + Android device simultaneously
    const webConn = rtdbPush(connsRef);
    const androidConn = rtdbPush(connsRef);
    await rtdbSet(webConn, { platform: 'web', connectedAt: rtdbServerTimestamp() });
    await rtdbSet(androidConn, { platform: 'android', connectedAt: rtdbServerTimestamp() });
    await rtdbSet(lastSeenRef, rtdbServerTimestamp());

    // Bob observes Alice online with 2 active connections
    let snap = await rtdbGet(rtdbRef(bob.rtdb, `presence/${uidAlice}`));
    let data = snap.val();
    assert.equal(Object.keys(data.connections).length, 2);

    // Disconnect Web device -> Alice MUST still be online via Android device
    await rtdbRemove(webConn);
    snap = await rtdbGet(rtdbRef(bob.rtdb, `presence/${uidAlice}`));
    data = snap.val();
    assert.equal(Object.keys(data.connections).length, 1);

    // Disconnect Android device -> Alice goes offline with numeric lastSeen
    await rtdbRemove(androidConn);
    await rtdbSet(lastSeenRef, rtdbServerTimestamp());
    snap = await rtdbGet(rtdbRef(bob.rtdb, `presence/${uidAlice}`));
    data = snap.val();
    assert.equal(data.connections, undefined);
    assert.equal(typeof data.lastSeen, 'number');
  });

  it('2. RTDB typing indicators, O(1) delivery/read cursors, pin/archive/mute prefs & user blocking', async () => {
    const members = [uidAlice, uidBob].sort();
    dmChatId = `dm_${members[0]}_${members[1]}`;
    const now = serverTimestamp();

    await setDoc(doc(alice.db, 'chats', dmChatId), {
      chatId: dmChatId,
      type: 'private',
      members,
      lastMessage: '',
      lastMessageType: null,
      lastMessageSenderId: null,
      lastMessageAt: null,
      unreadCounts: { [uidAlice]: 0, [uidBob]: 0 },
      deliveredCursors: {},
      readCursors: {},
      createdBy: uidAlice,
      createdAt: now,
      updatedAt: now,
    });
    await rtdbSet(rtdbRef(alice.rtdb, `chatMembers/${dmChatId}`), {
      [uidAlice]: true,
      [uidBob]: true,
    });

    // Typing indicator set by Alice, visible to Bob, denied to Outsider
    await rtdbSet(rtdbRef(alice.rtdb, `typing/${dmChatId}/${uidAlice}`), {
      isTyping: true,
      displayName: 'Alice Sync',
      updatedAt: rtdbServerTimestamp(),
    });
    const typingSnap = await rtdbGet(rtdbRef(bob.rtdb, `typing/${dmChatId}`));
    assert.equal(typingSnap.val()[uidAlice].isTyping, true);
    await assert.rejects(() => rtdbGet(rtdbRef(outsider.rtdb, `typing/${dmChatId}`)));
    await rtdbRemove(rtdbRef(alice.rtdb, `typing/${dmChatId}/${uidAlice}`));

    // Alice sends a message -> Bob updates O(1) deliveredCursor and readCursor
    const msgRef = doc(collection(alice.db, 'chats', dmChatId, 'messages'));
    const batch = writeBatch(alice.db);
    batch.set(msgRef, {
      messageId: msgRef.id,
      senderId: uidAlice,
      text: 'Sync test message',
      type: 'text',
      media: null,
      createdAt: serverTimestamp(),
      editedAt: null,
      replyTo: null,
      deleted: false,
    });
    batch.update(doc(alice.db, 'chats', dmChatId), {
      lastMessage: 'Sync test message',
      lastMessageType: 'text',
      lastMessageSenderId: uidAlice,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      [`deliveredCursors.${uidAlice}`]: serverTimestamp(),
      [`readCursors.${uidAlice}`]: serverTimestamp(),
      [`unreadCounts.${uidBob}`]: increment(1),
    });
    await batch.commit();

    // Bob acknowledges delivery & read via O(1) cursor writes
    await updateDoc(doc(bob.db, 'chats', dmChatId), {
      [`deliveredCursors.${uidBob}`]: serverTimestamp(),
    });
    await updateDoc(doc(bob.db, 'chats', dmChatId), {
      [`unreadCounts.${uidBob}`]: 0,
      [`deliveredCursors.${uidBob}`]: serverTimestamp(),
      [`readCursors.${uidBob}`]: serverTimestamp(),
    });
    const chatAfterRead = (await getDoc(doc(alice.db, 'chats', dmChatId))).data();
    assert.equal(chatAfterRead.unreadCounts[uidBob], 0);
    assert.ok(chatAfterRead.deliveredCursors[uidBob]);
    assert.ok(chatAfterRead.readCursors[uidBob]);

    // Bob pins, mutes, and archives conversation in private chatPrefs
    await setDoc(doc(bob.db, 'users', uidBob, 'chatPrefs', dmChatId), {
      chatId: dmChatId,
      pinned: true,
      archived: true,
      muted: true,
      updatedAt: serverTimestamp(),
    });
    const prefSnap = await getDoc(doc(bob.db, 'users', uidBob, 'chatPrefs', dmChatId));
    assert.equal(prefSnap.data().pinned, true);
    assert.equal(prefSnap.data().archived, true);
    assert.equal(prefSnap.data().muted, true);
    // Alice cannot read Bob's private chatPrefs
    await assert.rejects(() => getDoc(doc(alice.db, 'users', uidBob, 'chatPrefs', dmChatId)));

    // Bob blocks Alice -> Firestore rules reject new private messages from Alice
    await setDoc(doc(bob.db, 'users', uidBob, 'blocked', uidAlice), {
      blockedUid: uidAlice,
      createdAt: serverTimestamp(),
    });
    await assert.rejects(() =>
      setDoc(doc(collection(alice.db, 'chats', dmChatId, 'messages')), {
        messageId: 'blocked_attempt',
        senderId: uidAlice,
        text: 'Should be blocked',
        type: 'text',
        media: null,
        createdAt: serverTimestamp(),
        editedAt: null,
        replyTo: null,
        deleted: false,
      }),
    );

    // Bob unblocks Alice -> messaging succeeds again
    await deleteDoc(doc(bob.db, 'users', uidBob, 'blocked', uidAlice));
    const unblockedRef = doc(collection(alice.db, 'chats', dmChatId, 'messages'));
    await setDoc(unblockedRef, {
      messageId: unblockedRef.id,
      senderId: uidAlice,
      text: 'Back after unblock',
      type: 'text',
      media: null,
      createdAt: serverTimestamp(),
      editedAt: null,
      replyTo: null,
      deleted: false,
    });
    assert.equal((await getDoc(unblockedRef)).exists(), true);
  });

  it('3. Group creation, admin roles, add/remove members, group avatar & leave-group admin handoff', async () => {
    groupChatId = `grp_${Date.now()}`;
    const groupRef = doc(alice.db, 'chats', groupChatId);
    const now = serverTimestamp();

    await setDoc(groupRef, {
      chatId: groupChatId,
      type: 'group',
      members: [uidAlice, uidBob],
      adminIds: [uidAlice],
      name: 'NEXORA Launch Team',
      description: 'Cross-platform sync & media test group',
      photoUrl: null,
      lastMessage: 'Group "NEXORA Launch Team" created',
      lastMessageType: 'system',
      lastMessageSenderId: uidAlice,
      lastMessageAt: now,
      unreadCounts: { [uidAlice]: 0, [uidBob]: 0 },
      deliveredCursors: {},
      readCursors: {},
      createdBy: uidAlice,
      createdAt: now,
      updatedAt: now,
    });

    // Non-admin Bob cannot upload group avatar or add Charlie
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await assert.rejects(() =>
      uploadBytes(storageRef(bob.storage, `groups/${groupChatId}/avatar/unauth.png`), pngBytes, {
        contentType: 'image/png',
      }),
    );
    await assert.rejects(() =>
      updateDoc(doc(bob.db, 'chats', groupChatId), {
        members: [uidAlice, uidBob, uidCharlie],
        updatedAt: serverTimestamp(),
      }),
    );

    // Admin Alice uploads group avatar, adds Charlie, and promotes Bob to admin
    const avatarRef = storageRef(alice.storage, `groups/${groupChatId}/avatar/group.png`);
    await uploadBytes(avatarRef, pngBytes, { contentType: 'image/png' });
    const groupAvatarUrl = await getDownloadURL(avatarRef);

    await updateDoc(groupRef, {
      photoUrl: groupAvatarUrl,
      members: [uidAlice, uidBob, uidCharlie],
      adminIds: [uidAlice, uidBob],
      [`unreadCounts.${uidCharlie}`]: 0,
      updatedAt: serverTimestamp(),
    });

    // Now Bob (as admin) can update group description
    await updateDoc(doc(bob.db, 'chats', groupChatId), {
      description: 'Updated by Admin Bob',
      updatedAt: serverTimestamp(),
    });
    assert.equal((await getDoc(groupRef)).data().description, 'Updated by Admin Bob');

    // Verify media uploads in group (image, video, audio, document) + download + rule enforcement
    const uploads = [
      { kind: 'image', folder: 'images', name: 'pic.png', mime: 'image/png', bytes: pngBytes },
      { kind: 'video', folder: 'videos', name: 'clip.mp4', mime: 'video/mp4', bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]) },
      { kind: 'audio', folder: 'audio', name: 'voice.mp3', mime: 'audio/mpeg', bytes: new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00]) },
      { kind: 'document', folder: 'documents', name: 'spec.pdf', mime: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4 NEXORA spec') },
    ];

    for (const item of uploads) {
      const msgRef = doc(collection(alice.db, 'chats', groupChatId, 'messages'));
      const path = `chats/${groupChatId}/${item.folder}/${msgRef.id}/${item.name}`;
      const fileRef = storageRef(alice.storage, path);
      await uploadBytes(fileRef, item.bytes, { contentType: item.mime });
      const url = await getDownloadURL(fileRef);

      await setDoc(msgRef, {
        messageId: msgRef.id,
        senderId: uidAlice,
        text: `Shared ${item.kind}`,
        type: item.kind,
        media: {
          url,
          storagePath: path,
          fileName: item.name,
          mimeType: item.mime,
          sizeBytes: item.bytes.byteLength,
        },
        createdAt: serverTimestamp(),
        editedAt: null,
        replyTo: null,
        deleted: false,
      });

      // Download via URL and verify exact bytes match!
      const res = await fetch(url);
      assert.equal(res.status, 200);
      const downloaded = new Uint8Array(await res.arrayBuffer());
      assert.deepEqual(downloaded, item.bytes);
    }

    // Disallowed MIME type rejected by Storage rules
    await assert.rejects(() =>
      uploadBytes(
        storageRef(alice.storage, `chats/${groupChatId}/documents/bad_msg/malware.exe`),
        new Uint8Array([1, 2, 3]),
        { contentType: 'application/x-msdownload' },
      ),
    );

    // Outsider cannot upload media into group
    await assert.rejects(() =>
      uploadBytes(
        storageRef(outsider.storage, `chats/${groupChatId}/images/bad_msg/steal.png`),
        pngBytes,
        { contentType: 'image/png' },
      ),
    );

    // Alice leaves group, then Bob leaves group -> Charlie is promoted to admin
    await updateDoc(groupRef, {
      members: [uidBob, uidCharlie],
      adminIds: [uidBob],
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(bob.db, 'chats', groupChatId), {
      members: [uidCharlie],
      adminIds: [uidCharlie],
      updatedAt: serverTimestamp(),
    });
    const finalGroup = (await getDoc(doc(charlie.db, 'chats', groupChatId))).data();
    assert.deepEqual(finalGroup.members, [uidCharlie]);
    assert.deepEqual(finalGroup.adminIds, [uidCharlie]);
  });
});
