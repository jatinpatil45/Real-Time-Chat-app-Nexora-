import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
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
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  getStorage,
  connectStorageEmulator,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
} from 'firebase/storage';

const PROJECT_ID = 'nexora-messaging-app';

function createClient(name) {
  const app = initializeApp(
    {
      apiKey: 'demo-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
      storageBucket: `${PROJECT_ID}.firebasestorage.app`,
    },
    name,
  );
  const auth = getAuth(app);
  const db = getFirestore(app);
  const storage = getStorage(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  return { app, auth, db, storage };
}

async function registerUser(client, username, email, displayName) {
  const cred = await createUserWithEmailAndPassword(client.auth, email, 'Password123!');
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

describe('NEXORA Redesigned Create Group Flow (Search, Idempotency, Image, Permissions)', () => {
  let alice;
  let bob;
  let charlie;
  let outsider;
  let aliceUid;
  let bobUid;
  let charlieUid;

  before(async () => {
    alice = createClient('cg-alice');
    bob = createClient('cg-bob');
    charlie = createClient('cg-charlie');
    outsider = createClient('cg-outsider');

    aliceUid = await registerUser(alice, 'alice_lead', 'alice_cg@nexora.test', 'Alice Mercer');
    bobUid = await registerUser(bob, 'bob_eng', 'bob_cg@nexora.test', 'Robert Builder');
    charlieUid = await registerUser(charlie, 'charlie_des', 'charlie_cg@nexora.test', 'Charlie Designer');
    await registerUser(outsider, 'outsider_u', 'outsider_cg@nexora.test', 'Dave Outsider');
  });

  after(async () => {
    await Promise.all([
      deleteApp(alice.app),
      deleteApp(bob.app),
      deleteApp(charlie.app),
      deleteApp(outsider.app),
    ]);
  });

  it('searches real users by display name AND @username, excludes creator, creates idempotent group with image, and grants member/admin visibility', async () => {
    // 1. Dynamic directory fetch matching by display name ("Robert") & username ("charlie")
    const dirSnap = await getDocs(
      query(collection(alice.db, 'users'), orderBy('usernameLower', 'asc')),
    );
    const allExcludingSelf = dirSnap.docs
      .map((d) => d.data())
      .filter((u) => u.uid !== aliceUid);

    assert.equal(allExcludingSelf.some((u) => u.uid === aliceUid), false);
    const byDisplayName = allExcludingSelf.filter((u) =>
      u.displayName.toLowerCase().includes('robert'),
    );
    assert.equal(byDisplayName.length, 1);
    assert.equal(byDisplayName[0].uid, bobUid);

    const byUsername = allExcludingSelf.filter((u) =>
      u.usernameLower.includes('charlie'),
    );
    assert.equal(byUsername.length, 1);
    assert.equal(byUsername[0].uid, charlieUid);

    // 2. Atomic idempotent Create Group transaction (calling twice with same pendingChatId produces only 1 group!)
    const rawId = doc(collection(alice.db, 'chats')).id.replace(/[^A-Za-z0-9]/g, '');
    const chatId = `grp_${aliceUid}_${rawId}`;
    const members = Array.from(new Set([aliceUid, bobUid, charlieUid, bobUid])); // dedup test
    assert.equal(members.length, 3);

    async function runCreateTx() {
      const chatRef = doc(alice.db, 'chats', chatId);
      const prefsRef = doc(alice.db, 'users', aliceUid, 'chatPrefs', chatId);
      await runTransaction(alice.db, async (tx) => {
        const existing = await tx.get(chatRef);
        if (existing.exists()) return;
        const now = serverTimestamp();
        tx.set(chatRef, {
          chatId,
          type: 'group',
          members,
          adminIds: [aliceUid],
          name: 'NEXORA Design Squad',
          description: 'Cross-platform launch group',
          photoUrl: null,
          lastMessage: 'Group "NEXORA Design Squad" created',
          lastMessageType: 'system',
          lastMessageSenderId: aliceUid,
          lastMessageAt: now,
          unreadCounts: { [aliceUid]: 0, [bobUid]: 0, [charlieUid]: 0 },
          deliveredCursors: {},
          readCursors: {},
          createdBy: aliceUid,
          createdAt: now,
          updatedAt: now,
        });
        tx.set(prefsRef, {
          chatId,
          pinned: false,
          archived: false,
          muted: false,
          updatedAt: now,
        });
      });
    }

    await runCreateTx();
    await runCreateTx(); // Simulated double-tap — must NOT duplicate or error!

    // 3. Upload group image to Firebase Storage and update group photoUrl
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const avatarPath = `groups/${chatId}/avatar/avatar_test.png`;
    await uploadBytes(storageRef(alice.storage, avatarPath), pngBytes, { contentType: 'image/png' });
    const photoUrl = await getDownloadURL(storageRef(alice.storage, avatarPath));
    await updateDoc(doc(alice.db, 'chats', chatId), {
      photoUrl,
      updatedAt: serverTimestamp(),
    });

    // 4. Verify all selected members can see the group & creator is admin
    const bobChats = await getDocs(
      query(collection(bob.db, 'chats'), where('members', 'array-contains', bobUid)),
    );
    const charlieChats = await getDocs(
      query(collection(charlie.db, 'chats'), where('members', 'array-contains', charlieUid)),
    );
    assert.equal(bobChats.size, 1);
    assert.equal(charlieChats.size, 1);

    const groupData = bobChats.docs[0].data();
    assert.equal(groupData.chatId, chatId);
    assert.equal(groupData.name, 'NEXORA Design Squad');
    assert.equal(groupData.photoUrl, photoUrl);
    assert.deepEqual(groupData.adminIds, [aliceUid]);
    assert.equal(groupData.members.length, 3);

    // 5. Verify creator's chatPrefs initialized
    const creatorPrefs = await getDoc(doc(alice.db, 'users', aliceUid, 'chatPrefs', chatId));
    assert.equal(creatorPrefs.exists(), true);

    // 6. Verify unauthorized outsider cannot access the group
    await assert.rejects(
      () => getDoc(doc(outsider.db, 'chats', chatId)),
      /permission|PERMISSION_DENIED/i,
    );
  });
});
