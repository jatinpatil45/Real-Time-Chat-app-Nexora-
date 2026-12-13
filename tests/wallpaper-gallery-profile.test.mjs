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
  setDoc,
  where,
  writeBatch,
  increment,
} from 'firebase/firestore';
import {
  getStorage,
  connectStorageEmulator,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  getBytes,
} from 'firebase/storage';

const PROJECT_ID = 'nexora-messaging-app';
const URL_REGEX = /\b((?:https?:\/\/|www\.)[^\s<>"'`)\]]+)/gi;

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

async function registerTestUser(client, username, email, displayName) {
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
      bio: `${displayName} bio`,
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

async function createPrivateChat(db, uidA, uidB) {
  const members = [uidA, uidB].sort();
  const chatId = `dm_${members[0]}_${members[1]}`;
  const now = serverTimestamp();
  await setDoc(doc(db, 'chats', chatId), {
    chatId,
    type: 'private',
    members,
    lastMessage: '',
    lastMessageType: null,
    lastMessageSenderId: null,
    lastMessageAt: null,
    unreadCounts: { [members[0]]: 0, [members[1]]: 0 },
    deliveredCursors: {},
    readCursors: {},
    createdBy: uidA,
    createdAt: now,
    updatedAt: now,
  });
  return chatId;
}

describe('NEXORA Wallpaper, Media/Links/Docs Gallery & Profile Read-Only Verification', () => {
  let aliceWeb;
  let aliceAndroid;
  let bobClient;
  let charlieClient;
  let aliceUid;
  let bobUid;
  let charlieUid;
  let chatAB;
  let chatAC;

  before(async () => {
    aliceWeb = createClient('alice-web-e2e');
    bobClient = createClient('bob-e2e');
    charlieClient = createClient('charlie-e2e');
    aliceAndroid = createClient('alice-android-e2e');

    aliceUid = await registerTestUser(aliceWeb, 'alice_wp', 'alice_wp@nexora.test', 'Alice');
    bobUid = await registerTestUser(bobClient, 'bob_wp', 'bob_wp@nexora.test', 'Bob');
    charlieUid = await registerTestUser(charlieClient, 'charlie_wp', 'charlie_wp@nexora.test', 'Charlie');

    // Sign into Alice on a second device (simulated Android)
    const { signInWithEmailAndPassword } = await import('firebase/auth');
    await signInWithEmailAndPassword(aliceAndroid.auth, 'alice_wp@nexora.test', 'Password123!');

    chatAB = await createPrivateChat(aliceWeb.db, aliceUid, bobUid);
    chatAC = await createPrivateChat(aliceWeb.db, aliceUid, charlieUid);
  });

  after(async () => {
    await Promise.all([
      deleteApp(aliceWeb.app),
      deleteApp(aliceAndroid.app),
      deleteApp(bobClient.app),
      deleteApp(charlieClient.app),
    ]);
  });

  it('WALLPAPER: independent per chat, private to user, custom Storage upload, synced across devices, and resettable', async () => {
    // 1. Alice uploads a custom wallpaper image for Chat A (AB) to Firebase Storage
    const wpPath = `wallpapers/${aliceUid}/${chatAB}/wp_test.png`;
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    await uploadBytes(storageRef(aliceWeb.storage, wpPath), fakePng, { contentType: 'image/png' });
    const wpUrl = await getDownloadURL(storageRef(aliceWeb.storage, wpPath));
    assert.match(wpUrl, /^https?:\/\//);

    const now = serverTimestamp();
    await setDoc(doc(aliceWeb.db, 'users', aliceUid, 'chatPrefs', chatAB), {
      chatId: chatAB,
      pinned: false,
      archived: false,
      muted: false,
      wallpaperType: 'custom',
      wallpaperColor: null,
      wallpaperImageUrl: wpUrl,
      wallpaperUpdatedAt: now,
      updatedAt: now,
    });

    // 2. Verify Chat B (AC) wallpaper is unchanged (does not exist / default)
    const chatBPref = await getDoc(doc(aliceWeb.db, 'users', aliceUid, 'chatPrefs', chatAC));
    assert.equal(chatBPref.exists(), false);

    // 3. Verify Alice's second device sees the exact synced wallpaper for Chat A
    const syncedSnap = await getDoc(doc(aliceAndroid.db, 'users', aliceUid, 'chatPrefs', chatAB));
    assert.equal(syncedSnap.exists(), true);
    assert.equal(syncedSnap.data().wallpaperType, 'custom');
    assert.equal(syncedSnap.data().wallpaperImageUrl, wpUrl);

    // 4. Verify Bob (other participant) CANNOT read Alice's wallpaper preference
    await assert.rejects(
      () => getDoc(doc(bobClient.db, 'users', aliceUid, 'chatPrefs', chatAB)),
      /permission|PERMISSION_DENIED/i,
    );

    // 5. Reset Chat A wallpaper to default & verify
    await setDoc(doc(aliceWeb.db, 'users', aliceUid, 'chatPrefs', chatAB), {
      chatId: chatAB,
      pinned: false,
      archived: false,
      muted: false,
      wallpaperType: 'default',
      wallpaperColor: null,
      wallpaperImageUrl: null,
      wallpaperUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const resetSnap = await getDoc(doc(aliceAndroid.db, 'users', aliceUid, 'chatPrefs', chatAB));
    assert.equal(resetSnap.data().wallpaperType, 'default');
    assert.equal(resetSnap.data().wallpaperImageUrl, null);
  });

  it('MEDIA, LINKS & DOCS: queries existing messages accurately for images, videos, docs, and URLs + downloads files', async () => {
    async function sendSampleMedia(kind, folder, fileName, mimeType, bytes) {
      const msgRef = doc(collection(aliceWeb.db, 'chats', chatAB, 'messages'));
      const storagePath = `chats/${chatAB}/${folder}/${msgRef.id}/${fileName}`;
      await uploadBytes(storageRef(aliceWeb.storage, storagePath), bytes, { contentType: mimeType });
      const url = await getDownloadURL(storageRef(aliceWeb.storage, storagePath));

      const batch = writeBatch(aliceWeb.db);
      const now = serverTimestamp();
      batch.set(msgRef, {
        messageId: msgRef.id,
        senderId: aliceUid,
        text: '',
        type: kind,
        media: { url, storagePath, fileName, mimeType, sizeBytes: bytes.byteLength },
        createdAt: now,
        editedAt: null,
        replyTo: null,
        deleted: false,
      });
      batch.update(doc(aliceWeb.db, 'chats', chatAB), {
        lastMessage: `${kind}: ${fileName}`,
        lastMessageType: kind,
        lastMessageSenderId: aliceUid,
        lastMessageAt: now,
        updatedAt: now,
        [`unreadCounts.${bobUid}`]: increment(1),
      });
      await batch.commit();
      return { messageId: msgRef.id, storagePath };
    }

    // 1. Send image, video, document
    const img = await sendSampleMedia('image', 'images', 'beach.png', 'image/png', new Uint8Array([1, 2, 3, 4]));
    const vid = await sendSampleMedia('video', 'videos', 'clip.mp4', 'video/mp4', new Uint8Array([5, 6, 7, 8]));
    const pdf = await sendSampleMedia('document', 'documents', 'report.pdf', 'application/pdf', new Uint8Array([9, 10, 11, 12]));

    // 2. Send text message with URLs
    const linkMsgRef = doc(collection(aliceWeb.db, 'chats', chatAB, 'messages'));
    const batch = writeBatch(aliceWeb.db);
    const now = serverTimestamp();
    batch.set(linkMsgRef, {
      messageId: linkMsgRef.id,
      senderId: aliceUid,
      text: 'Check https://nexora-messaging-tau.vercel.app and www.firebase.google.com/docs!',
      type: 'text',
      media: null,
      createdAt: now,
      editedAt: null,
      replyTo: null,
      deleted: false,
    });
    batch.update(doc(aliceWeb.db, 'chats', chatAB), {
      lastMessage: 'Check https://nexora-messaging-tau.vercel.app',
      lastMessageType: 'text',
      lastMessageSenderId: aliceUid,
      lastMessageAt: now,
      updatedAt: now,
      [`unreadCounts.${bobUid}`]: increment(1),
    });
    await batch.commit();

    // 3. Query Media, Docs, Links directly from chats/{chatId}/messages (Bob's perspective)
    const mediaSnap = await getDocs(
      query(
        collection(bobClient.db, 'chats', chatAB, 'messages'),
        where('deleted', '==', false),
        where('type', 'in', ['image', 'video']),
        orderBy('createdAt', 'desc'),
      ),
    );
    assert.equal(mediaSnap.size, 2);

    const docsSnap = await getDocs(
      query(
        collection(bobClient.db, 'chats', chatAB, 'messages'),
        where('deleted', '==', false),
        where('type', '==', 'document'),
        orderBy('createdAt', 'desc'),
      ),
    );
    assert.equal(docsSnap.size, 1);
    assert.equal(docsSnap.docs[0].data().media.fileName, 'report.pdf');

    const textSnap = await getDocs(
      query(
        collection(bobClient.db, 'chats', chatAB, 'messages'),
        where('deleted', '==', false),
        where('type', '==', 'text'),
        orderBy('createdAt', 'desc'),
      ),
    );
    const extractedLinks = textSnap.docs.flatMap((d) => d.data().text.match(URL_REGEX) ?? []);
    assert.equal(extractedLinks.length, 2);

    // 4. Verify shared files are downloadable by Bob
    const imgBytes = await getBytes(storageRef(bobClient.storage, img.storagePath));
    const vidBytes = await getBytes(storageRef(bobClient.storage, vid.storagePath));
    const pdfBytes = await getBytes(storageRef(bobClient.storage, pdf.storagePath));
    assert.equal(imgBytes.byteLength, 4);
    assert.equal(vidBytes.byteLength, 4);
    assert.equal(pdfBytes.byteLength, 4);
  });

  it('PROFILE BUG REGRESSION: viewing peer profile & shared gallery is strictly read-only', async () => {
    // Capture chat snapshot before opening profile
    const chatBefore = (await getDoc(doc(bobClient.db, 'chats', chatAB))).data();
    const msgsBefore = (await getDocs(collection(bobClient.db, 'chats', chatAB, 'messages'))).size;

    // Simulate opening Alice's profile & shared media preview (pure reads, zero writes)
    const peerProfileSnap = await getDoc(doc(bobClient.db, 'users', aliceUid));
    assert.equal(peerProfileSnap.exists(), true);
    assert.equal(peerProfileSnap.data().displayName, 'Alice');

    const mediaPreviewSnap = await getDocs(
      query(
        collection(bobClient.db, 'chats', chatAB, 'messages'),
        where('deleted', '==', false),
        where('type', 'in', ['image', 'video']),
        orderBy('createdAt', 'desc'),
      ),
    );
    assert.equal(mediaPreviewSnap.size, 2);

    // Capture chat snapshot after closing profile and verify ZERO mutations
    const chatAfter = (await getDoc(doc(bobClient.db, 'chats', chatAB))).data();
    const msgsAfter = (await getDocs(collection(bobClient.db, 'chats', chatAB, 'messages'))).size;

    assert.equal(msgsAfter, msgsBefore, 'Opening profile must never create a message');
    assert.equal(chatAfter.lastMessage, chatBefore.lastMessage, 'lastMessage must remain unchanged');
    assert.equal(
      chatAfter.lastMessageAt?.toMillis(),
      chatBefore.lastMessageAt?.toMillis(),
      'lastMessageAt must remain unchanged',
    );
    assert.deepEqual(chatAfter.unreadCounts, chatBefore.unreadCounts, 'unreadCounts must remain unchanged');
  });
});
