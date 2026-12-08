import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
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
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  terminate,
  updateDoc,
} from 'firebase/firestore';
import {
  getFunctions,
  connectFunctionsEmulator,
  httpsCallable,
} from 'firebase/functions';

// Point Admin SDK inside compiled functions/lib/index.js to the local Emulator Suite
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9000';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199';
process.env.GCLOUD_PROJECT = 'nexora-messaging-app';

const require = createRequire(import.meta.url);
const fnLib = require('../functions/lib/index.js');

const PROJECT_ID = 'nexora-messaging-app';

function makeClient(name) {
  const app = initializeApp(
    {
      apiKey: 'demo-emulator-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
    },
    name,
  );
  const auth = getAuth(app);
  const db = getFirestore(app);
  const fns = getFunctions(app, 'asia-south1');

  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);

  return { app, auth, db, fns };
}

const alice = makeClient('nexora-p6-alice');
const bob = makeClient('nexora-p6-bob');
const charlie = makeClient('nexora-p6-charlie');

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
  return uid;
}

after(async () => {
  await Promise.all(
    [alice, bob, charlie].map(async (c) => {
      await terminate(c.db);
      await deleteApp(c.app);
    }),
  );
  setTimeout(() => process.exit(0), 250).unref();
});

describe('NEXORA Phase 6 — Notifications, Multi-Device Token Cleanup & Trusted Cloud Functions', () => {
  let uidAlice = '';
  let uidBob = '';
  let uidCharlie = '';
  let groupChatId = '';

  it('1. Registers multi-device FCM tokens, respects muted/blocked/disabled filters, and prunes invalid tokens', async () => {
    uidAlice = await registerUser(alice, {
      displayName: 'Alice Sec',
      username: 'alice.sec',
      email: 'alice.p6@nexora.app',
      password: 'Password#2026',
    });
    uidBob = await registerUser(bob, {
      displayName: 'Bob Sec',
      username: 'bob.sec',
      email: 'bob.p6@nexora.app',
      password: 'Password#2026',
    });
    uidCharlie = await registerUser(charlie, {
      displayName: 'Charlie Sec',
      username: 'charlie.sec',
      email: 'charlie.p6@nexora.app',
      password: 'Password#2026',
    });

    groupChatId = `grp_p6_${Date.now()}`;
    const now = serverTimestamp();
    await setDoc(doc(alice.db, 'chats', groupChatId), {
      chatId: groupChatId,
      type: 'group',
      members: [uidAlice, uidBob],
      adminIds: [uidAlice],
      name: 'Security Ops',
      description: 'Phase 6 validation group',
      photoUrl: null,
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

    // Register 2 devices for Bob (Web + Android) and 1 device for Charlie (Android)
    await setDoc(doc(bob.db, `users/${uidBob}/devices/web_bob_1`), {
      token: 'fcm_bob_web_token_valid_0001',
      platform: 'web',
      deviceName: 'Chrome Laptop',
      appVersion: '0.6.0',
      notificationsEnabled: true,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(bob.db, `users/${uidBob}/devices/android_bob_1`), {
      token: 'fcm_bob_android_token_expired_0002',
      platform: 'android',
      deviceName: 'Pixel 7',
      appVersion: '0.6.0',
      notificationsEnabled: true,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(charlie.db, `users/${uidCharlie}/devices/android_charlie_1`), {
      token: 'fcm_charlie_android_token_0003',
      platform: 'android',
      deviceName: 'Pixel 8',
      appVersion: '0.6.0',
      notificationsEnabled: true,
      createdAt: now,
      updatedAt: now,
    });

    const chatObj = {
      type: 'group',
      name: 'Security Ops',
      members: [uidAlice, uidBob, uidCharlie],
    };

    // Baseline: all 3 non-sender tokens eligible (Bob's 2 devices + Charlie's 1 device)
    let eligible = await fnLib.resolveEligibleRecipientTokens(groupChatId, chatObj, uidAlice);
    assert.equal(eligible.length, 3);

    // Bob mutes the conversation -> Bob's 2 devices excluded, Charlie still receives push
    await setDoc(doc(bob.db, `users/${uidBob}/chatPrefs/${groupChatId}`), {
      chatId: groupChatId,
      pinned: false,
      archived: false,
      muted: true,
      updatedAt: now,
    });
    eligible = await fnLib.resolveEligibleRecipientTokens(groupChatId, chatObj, uidAlice);
    assert.equal(eligible.length, 1);
    assert.equal(eligible[0].uid, uidCharlie);

    // Charlie blocks Alice -> 0 eligible tokens
    await setDoc(doc(charlie.db, `users/${uidCharlie}/blocked/${uidAlice}`), {
      blockedUid: uidAlice,
      createdAt: now,
    });
    eligible = await fnLib.resolveEligibleRecipientTokens(groupChatId, chatObj, uidAlice);
    assert.equal(eligible.length, 0);

    // Unmute Bob, disable global notifications -> still 0; re-enable -> 2 Bob tokens back
    await updateDoc(doc(bob.db, `users/${uidBob}/chatPrefs/${groupChatId}`), {
      muted: false,
      updatedAt: now,
    });
    await updateDoc(doc(bob.db, `users/${uidBob}`), {
      settings: {
        readReceipts: true,
        lastSeenVisibility: 'everyone',
        notificationsEnabled: false,
      },
      updatedAt: now,
    });
    eligible = await fnLib.resolveEligibleRecipientTokens(groupChatId, chatObj, uidAlice);
    assert.equal(eligible.length, 0);

    await updateDoc(doc(bob.db, `users/${uidBob}`), {
      settings: {
        readReceipts: true,
        lastSeenVisibility: 'everyone',
        notificationsEnabled: true,
      },
      updatedAt: now,
    });
    eligible = await fnLib.resolveEligibleRecipientTokens(groupChatId, chatObj, uidAlice);
    assert.equal(eligible.length, 2);

    // Prune invalid / expired FCM tokens while keeping healthy tokens intact
    const responses = eligible.map((rec) =>
      rec.token.includes('expired')
        ? { success: false, error: { code: 'messaging/registration-token-not-registered' } }
        : { success: true },
    );
    const prunedCount = await fnLib.pruneInvalidDeviceTokens(eligible, responses);
    assert.equal(prunedCount, 1);

    assert.equal((await getDoc(doc(bob.db, `users/${uidBob}/devices/web_bob_1`))).exists(), true);
    assert.equal((await getDoc(doc(bob.db, `users/${uidBob}/devices/android_bob_1`))).exists(), false);
  });

  it('2. Validates sensitive group management, message deletion & username reservation in trusted Cloud Functions', async () => {
    const aliceManageGroup = httpsCallable(alice.fns, 'manageGroupAction');
    const bobManageGroup = httpsCallable(bob.fns, 'manageGroupAction');
    const charlieDeleteMsg = httpsCallable(charlie.fns, 'deleteMessageSecure');
    const bobDeleteMsg = httpsCallable(bob.fns, 'deleteMessageSecure');
    const bobReserveUsername = httpsCallable(bob.fns, 'reserveUsernameSecure');

    // Non-admin Bob cannot add Charlie via trusted callable
    await assert.rejects(
      () => bobManageGroup({ chatId: groupChatId, action: 'addMembers', targetUids: [uidCharlie] }),
      /permission-denied|Only group admins/i,
    );

    // Admin Alice cannot add a non-existent fake UID
    await assert.rejects(
      () => aliceManageGroup({ chatId: groupChatId, action: 'addMembers', targetUids: ['fake_uid_999'] }),
      /not-found|does not exist/i,
    );

    // Admin Alice adds real Charlie and promotes Bob to admin
    const addRes = await aliceManageGroup({
      chatId: groupChatId,
      action: 'addMembers',
      targetUids: [uidCharlie],
    });
    assert.equal(addRes.data.ok, true);
    assert.ok(addRes.data.members.includes(uidCharlie));

    await aliceManageGroup({
      chatId: groupChatId,
      action: 'promoteAdmin',
      targetUid: uidBob,
    });

    // Alice sends a message in the group; non-admin Charlie CANNOT delete it; co-admin Bob CAN moderate-delete it
    const msgRef = doc(alice.db, `chats/${groupChatId}/messages/m_sec_1`);
    await setDoc(msgRef, {
      messageId: 'm_sec_1',
      senderId: uidAlice,
      text: 'Sensitive announcement',
      type: 'text',
      media: null,
      createdAt: serverTimestamp(),
      editedAt: null,
      replyTo: null,
      deleted: false,
    });

    await assert.rejects(
      () => charlieDeleteMsg({ chatId: groupChatId, messageId: 'm_sec_1' }),
      /permission-denied|Only the original sender/i,
    );

    const delRes = await bobDeleteMsg({ chatId: groupChatId, messageId: 'm_sec_1' });
    assert.equal(delRes.data.ok, true);
    const deletedSnap = await getDoc(msgRef);
    assert.equal(deletedSnap.data().deleted, true);
    assert.equal(deletedSnap.data().text, '');

    // Trusted reserveUsernameSecure rejects taken/invalid handles and swaps atomically for valid handle
    await assert.rejects(
      () => bobReserveUsername({ username: 'alice.sec' }),
      /already-exists|already taken/i,
    );
    await assert.rejects(
      () => bobReserveUsername({ username: 'x!' }),
      /invalid-argument|3-30 characters/i,
    );
    const unameRes = await bobReserveUsername({ username: 'Bob.Verified' });
    assert.equal(unameRes.data.usernameLower, 'bob.verified');
    assert.equal((await getDoc(doc(bob.db, 'usernames/bob.sec'))).exists(), false);
    assert.equal((await getDoc(doc(bob.db, 'usernames/bob.verified'))).data().uid, uidBob);
  });
});
