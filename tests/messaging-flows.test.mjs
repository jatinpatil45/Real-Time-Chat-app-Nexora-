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
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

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
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  return { app, auth, db };
}

const clientA = makeClient('nexora-msg-a');
const clientB = makeClient('nexora-msg-b');

async function registerAccount(client, { displayName, username, email, password }) {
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

async function getOrCreatePrivateChat(db, currentUid, otherUid) {
  const members = [currentUid, otherUid].sort();
  const chatId = `dm_${members[0]}_${members[1]}`;
  const chatRef = doc(db, 'chats', chatId);
  await runTransaction(db, async (tx) => {
    const existing = await tx.get(chatRef);
    if (existing.exists()) return;
    const now = serverTimestamp();
    tx.set(chatRef, {
      chatId,
      type: 'private',
      members,
      lastMessage: '',
      lastMessageType: null,
      lastMessageSenderId: null,
      lastMessageAt: null,
      unreadCounts: { [members[0]]: 0, [members[1]]: 0 },
      createdBy: currentUid,
      createdAt: now,
      updatedAt: now,
    });
  });
  return chatId;
}

async function sendText(db, { chatId, senderId, recipientId, text, replyTo = null }) {
  const msgRef = doc(collection(db, 'chats', chatId, 'messages'));
  const chatRef = doc(db, 'chats', chatId);
  const now = serverTimestamp();
  const batch = writeBatch(db);
  batch.set(msgRef, {
    messageId: msgRef.id,
    senderId,
    text,
    type: 'text',
    createdAt: now,
    editedAt: null,
    replyTo,
    deleted: false,
  });
  batch.update(chatRef, {
    lastMessage: text.slice(0, 140),
    lastMessageType: 'text',
    lastMessageSenderId: senderId,
    lastMessageAt: now,
    updatedAt: now,
    [`unreadCounts.${recipientId}`]: increment(1),
  });
  await batch.commit();
  return msgRef.id;
}

after(async () => {
  await deleteApp(clientA.app);
  await deleteApp(clientB.app);
});

describe('NEXORA Phase 3 — Private Real-Time Messaging, Pagination, Replies & Edit/Delete', () => {
  let uidA = '';
  let uidB = '';
  let chatId = '';
  let firstMsgId = '';

  it('1. Searches users by username prefix and creates a single duplicate-free private chat', async () => {
    uidA = await registerAccount(clientA, {
      displayName: 'Account Alpha',
      username: 'Alpha.Web',
      email: 'alpha@nexora.app',
      password: 'Password#2026',
    });
    uidB = await registerAccount(clientB, {
      displayName: 'Account Beta',
      username: 'Beta.Android',
      email: 'beta@nexora.app',
      password: 'Password#2026',
    });

    // Account A searches for "beta"
    const searchSnap = await getDocs(
      query(
        collection(clientA.db, 'users'),
        where('usernameLower', '>=', 'beta'),
        where('usernameLower', '<=', 'beta\uf8ff'),
        orderBy('usernameLower', 'asc'),
      ),
    );
    assert.equal(searchSnap.docs.length, 1);
    assert.equal(searchSnap.docs[0].data().uid, uidB);

    // Calling getOrCreatePrivateChat from both accounts returns identical deterministic chatId
    const idFromA = await getOrCreatePrivateChat(clientA.db, uidA, uidB);
    const idFromB = await getOrCreatePrivateChat(clientB.db, uidB, uidA);
    assert.equal(idFromA, idFromB);
    chatId = idFromA;

    const chatsForA = await getDocs(
      query(collection(clientA.db, 'chats'), where('members', 'array-contains', uidA)),
    );
    assert.equal(chatsForA.docs.length, 1);
  });

  it('2. Delivers messages in real time with server timestamps, unread counts, and replies', async () => {
    const receivedOnB = new Promise((resolve) => {
      const unsub = onSnapshot(
        query(
          collection(clientB.db, 'chats', chatId, 'messages'),
          orderBy('createdAt', 'desc'),
          limit(10),
        ),
        (snap) => {
          const msgs = snap.docs.map((d) => d.data());
          if (msgs.some((m) => m.text === 'Hello from Account A!')) {
            unsub();
            resolve(msgs[0]);
          }
        },
      );
    });

    firstMsgId = await sendText(clientA.db, {
      chatId,
      senderId: uidA,
      recipientId: uidB,
      text: 'Hello from Account A!',
    });

    const delivered = await receivedOnB;
    assert.equal(delivered.messageId, firstMsgId);
    assert.equal(delivered.senderId, uidA);
    assert.ok(delivered.createdAt);

    // Verify unread count incremented for B and lastMessage updated
    const chatSnap = await getDoc(doc(clientB.db, 'chats', chatId));
    assert.equal(chatSnap.data().lastMessage, 'Hello from Account A!');
    assert.equal(chatSnap.data().unreadCounts[uidB], 1);

    // Account B marks chat read and replies to A's message
    await updateDoc(doc(clientB.db, 'chats', chatId), { [`unreadCounts.${uidB}`]: 0 });
    const replyId = await sendText(clientB.db, {
      chatId,
      senderId: uidB,
      recipientId: uidA,
      text: 'Reply from Account B!',
      replyTo: {
        messageId: firstMsgId,
        senderId: uidA,
        senderName: 'Account Alpha',
        text: 'Hello from Account A!',
      },
    });

    const replySnap = await getDoc(doc(clientA.db, 'chats', chatId, 'messages', replyId));
    assert.equal(replySnap.data().replyTo.messageId, firstMsgId);
    const updatedChat = await getDoc(doc(clientA.db, 'chats', chatId));
    assert.equal(updatedChat.data().unreadCounts[uidA], 1);
    assert.equal(updatedChat.data().unreadCounts[uidB], 0);
  });

  it('3. Supports authorized message editing & deletion while blocking unauthorized tampering and Base64', async () => {
    // Unauthorized: B cannot edit or delete A's message
    await assert.rejects(() =>
      updateDoc(doc(clientB.db, 'chats', chatId, 'messages', firstMsgId), {
        text: 'Hacked',
        editedAt: serverTimestamp(),
      }),
    );

    // Base64 payload rejected by security rules
    await assert.rejects(() =>
      sendText(clientA.db, {
        chatId,
        senderId: uidA,
        recipientId: uidB,
        text: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      }),
    );

    // Authorized: A edits and then soft-deletes own message
    await updateDoc(doc(clientA.db, 'chats', chatId, 'messages', firstMsgId), {
      text: 'Hello from Account A! (edited)',
      editedAt: serverTimestamp(),
    });
    let snap = await getDoc(doc(clientA.db, 'chats', chatId, 'messages', firstMsgId));
    assert.equal(snap.data().text, 'Hello from Account A! (edited)');
    assert.ok(snap.data().editedAt);

    await updateDoc(doc(clientA.db, 'chats', chatId, 'messages', firstMsgId), {
      deleted: true,
      text: '',
      editedAt: serverTimestamp(),
    });
    snap = await getDoc(doc(clientA.db, 'chats', chatId, 'messages', firstMsgId));
    assert.equal(snap.data().deleted, true);
    assert.equal(snap.data().text, '');
  });

  it('4. Paginates older messages via cursor-based startAfter without loading all messages at once', async () => {
    // Seed 28 additional messages (total 30 messages in chat)
    for (let i = 1; i <= 28; i += 1) {
      await sendText(clientA.db, {
        chatId,
        senderId: uidA,
        recipientId: uidB,
        text: `History message #${i}`,
      });
    }

    const pageSize = 10;
    const page1 = await getDocs(
      query(
        collection(clientB.db, 'chats', chatId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(pageSize),
      ),
    );
    assert.equal(page1.docs.length, 10);

    const page2 = await getDocs(
      query(
        collection(clientB.db, 'chats', chatId, 'messages'),
        orderBy('createdAt', 'desc'),
        startAfter(page1.docs[page1.docs.length - 1]),
        limit(pageSize),
      ),
    );
    assert.equal(page2.docs.length, 10);

    const page3 = await getDocs(
      query(
        collection(clientB.db, 'chats', chatId, 'messages'),
        orderBy('createdAt', 'desc'),
        startAfter(page2.docs[page2.docs.length - 1]),
        limit(pageSize),
      ),
    );
    assert.equal(page3.docs.length, 10);

    // Ensure all 30 paginated messageIds are strictly unique across pages
    const allIds = new Set([
      ...page1.docs.map((d) => d.id),
      ...page2.docs.map((d) => d.id),
      ...page3.docs.map((d) => d.id),
    ]);
    assert.equal(allIds.size, 30);
  });
});
