package com.nexora.messaging.chat

import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.nexora.messaging.auth.UserProfile
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class ChatRepository(
    private val firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
) {
    companion object {
        const val MESSAGE_PAGE_SIZE = 25L
        private val base64Regex = Regex(
            "data:[A-Za-z0-9.+-]+/[A-Za-z0-9.+-]+;base64,",
            RegexOption.IGNORE_CASE
        )

        fun buildPrivateChatId(uidA: String, uidB: String): String {
            val sorted = listOf(uidA, uidB).sorted()
            return "dm_${sorted[0]}_${sorted[1]}"
        }

        fun validateMessageText(text: String): String? {
            val trimmed = text.trim()
            return when {
                trimmed.isEmpty() -> "Message cannot be empty."
                trimmed.length > 4000 -> "Message cannot exceed 4,000 characters."
                base64Regex.containsMatchIn(trimmed) -> "Files cannot be sent as Base64 in Firestore."
                else -> null
            }
        }
    }

    suspend fun searchUsersByUsername(searchText: String, excludeUid: String): List<UserProfile> {
        val prefix = searchText.trim().removePrefix("@").lowercase()
        val usersCol = firestore.collection("users")

        val query = if (prefix.isNotEmpty()) {
            usersCol
                .whereGreaterThanOrEqualTo("usernameLower", prefix)
                .whereLessThanOrEqualTo("usernameLower", "$prefix\uf8ff")
                .orderBy("usernameLower", Query.Direction.ASCENDING)
                .limit(25)
        } else {
            usersCol
                .orderBy("usernameLower", Query.Direction.ASCENDING)
                .limit(25)
        }

        val snap = query.get().await()
        return snap.documents
            .mapNotNull { it.toUserProfile() }
            .filter { it.uid != excludeUid }
    }

    /**
     * Atomically retrieves an existing 1:1 private chat or creates one with a deterministic
     * dm_<minUid>_<maxUid> ID matching Web 1:1, preventing duplicate private chats.
     */
    suspend fun getOrCreatePrivateChat(currentUid: String, otherUid: String): String {
        require(currentUid.isNotBlank() && otherUid.isNotBlank() && currentUid != otherUid) {
            "Cannot start a private chat with yourself."
        }

        val members = listOf(currentUid, otherUid).sorted()
        val chatId = "dm_${members[0]}_${members[1]}"
        val chatRef = firestore.collection("chats").document(chatId)

        firestore.runTransaction { tx ->
            val existing = tx.get(chatRef)
            if (!existing.exists()) {
                val now = FieldValue.serverTimestamp()
                tx.set(
                    chatRef,
                    mapOf(
                        "chatId" to chatId,
                        "type" to "private",
                        "members" to members,
                        "lastMessage" to "",
                        "lastMessageType" to null,
                        "lastMessageSenderId" to null,
                        "lastMessageAt" to null,
                        "unreadCounts" to mapOf(
                            members[0] to 0,
                            members[1] to 0
                        ),
                        "createdBy" to currentUid,
                        "createdAt" to now,
                        "updatedAt" to now
                    )
                )
            }
        }.await()

        return chatId
    }

    fun observeUserChats(uid: String): Flow<List<ChatSummary>> = callbackFlow {
        val registration = firestore.collection("chats")
            .whereArrayContains("members", uid)
            .orderBy("updatedAt", Query.Direction.DESCENDING)
            .limit(50)
            .addSnapshotListener { snap, error ->
                if (error != null) {
                    close(error)
                    return@addSnapshotListener
                }
                val list = snap?.documents?.mapNotNull { it.toChatSummary() }.orEmpty()
                trySend(list)
            }
        awaitClose { registration.remove() }
    }

    fun observeChat(chatId: String): Flow<ChatSummary?> = callbackFlow {
        val registration = firestore.collection("chats").document(chatId)
            .addSnapshotListener { snap, error ->
                if (error != null) {
                    close(error)
                    return@addSnapshotListener
                }
                trySend(snap?.toChatSummary())
            }
        awaitClose { registration.remove() }
    }

    fun observeUserProfile(uid: String): Flow<UserProfile?> = callbackFlow {
        val registration = firestore.collection("users").document(uid)
            .addSnapshotListener { snap, _ ->
                trySend(snap?.toUserProfile())
            }
        awaitClose { registration.remove() }
    }

    fun observeLatestMessages(
        chatId: String,
        pageSize: Long = MESSAGE_PAGE_SIZE
    ): Flow<MessagePageResult> = callbackFlow {
        val registration = firestore.collection("chats")
            .document(chatId)
            .collection("messages")
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(pageSize)
            .addSnapshotListener { snap, error ->
                if (error != null) {
                    close(error)
                    return@addSnapshotListener
                }
                val docs = snap?.documents.orEmpty()
                val oldest = docs.lastOrNull()
                val messages = docs.mapNotNull { it.toChatMessage() }.reversed()
                trySend(
                    MessagePageResult(
                        messages = messages,
                        oldestSnapshot = oldest,
                        hasMore = docs.size >= pageSize
                    )
                )
            }
        awaitClose { registration.remove() }
    }

    suspend fun loadOlderMessages(
        chatId: String,
        beforeCursor: DocumentSnapshot,
        pageSize: Long = MESSAGE_PAGE_SIZE
    ): MessagePageResult {
        val snap = firestore.collection("chats")
            .document(chatId)
            .collection("messages")
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .startAfter(beforeCursor)
            .limit(pageSize)
            .get()
            .await()

        val docs = snap.documents
        return MessagePageResult(
            messages = docs.mapNotNull { it.toChatMessage() }.reversed(),
            oldestSnapshot = docs.lastOrNull(),
            hasMore = docs.size >= pageSize
        )
    }

    suspend fun sendTextMessage(
        chatId: String,
        senderId: String,
        recipientId: String,
        text: String,
        replyTo: ReplyToData? = null
    ): String {
        val err = validateMessageText(text)
        if (err != null) throw IllegalArgumentException(err)

        val trimmed = text.trim()
        val chatRef = firestore.collection("chats").document(chatId)
        val messageRef = chatRef.collection("messages").document()
        val now = FieldValue.serverTimestamp()

        val replyMap: Map<String, Any>? = replyTo?.let {
            mapOf(
                "messageId" to it.messageId,
                "senderId" to it.senderId,
                "senderName" to it.senderName.take(80),
                "text" to it.text.take(200)
            )
        }

        val batch = firestore.batch()
        batch.set(
            messageRef,
            mapOf(
                "messageId" to messageRef.id,
                "senderId" to senderId,
                "text" to trimmed,
                "type" to "text",
                "createdAt" to now,
                "editedAt" to null,
                "replyTo" to replyMap,
                "deleted" to false
            )
        )
        batch.update(
            chatRef,
            mapOf(
                "lastMessage" to trimmed.take(140),
                "lastMessageType" to "text",
                "lastMessageSenderId" to senderId,
                "lastMessageAt" to now,
                "updatedAt" to now,
                "unreadCounts.$recipientId" to FieldValue.increment(1)
            )
        )
        batch.commit().await()
        return messageRef.id
    }

    suspend fun markChatAsRead(chatId: String, uid: String) {
        firestore.collection("chats")
            .document(chatId)
            .update("unreadCounts.$uid", 0)
            .await()
    }

    suspend fun editTextMessage(
        chatId: String,
        messageId: String,
        newText: String,
        isLatestMessage: Boolean
    ) {
        val err = validateMessageText(newText)
        if (err != null) throw IllegalArgumentException(err)

        val trimmed = newText.trim()
        val now = FieldValue.serverTimestamp()
        val chatRef = firestore.collection("chats").document(chatId)
        val msgRef = chatRef.collection("messages").document(messageId)

        val batch = firestore.batch()
        batch.update(
            msgRef,
            mapOf(
                "text" to trimmed,
                "editedAt" to now,
                "deleted" to false
            )
        )
        if (isLatestMessage) {
            batch.update(
                chatRef,
                mapOf(
                    "lastMessage" to trimmed.take(140),
                    "updatedAt" to now
                )
            )
        }
        batch.commit().await()
    }

    suspend fun deleteOwnMessage(
        chatId: String,
        messageId: String,
        isLatestMessage: Boolean
    ) {
        val now = FieldValue.serverTimestamp()
        val chatRef = firestore.collection("chats").document(chatId)
        val msgRef = chatRef.collection("messages").document(messageId)

        val batch = firestore.batch()
        batch.update(
            msgRef,
            mapOf(
                "deleted" to true,
                "text" to "",
                "editedAt" to now
            )
        )
        if (isLatestMessage) {
            batch.update(
                chatRef,
                mapOf(
                    "lastMessage" to "Message deleted",
                    "updatedAt" to now
                )
            )
        }
        batch.commit().await()
    }

    @Suppress("UNCHECKED_CAST")
    private fun DocumentSnapshot.toChatSummary(): ChatSummary? {
        if (!exists()) return null
        val members = (get("members") as? List<*>)?.filterIsInstance<String>().orEmpty()
        val rawUnread = (get("unreadCounts") as? Map<*, *>).orEmpty()
        val unreadCounts = rawUnread.entries.mapNotNull { (k, v) ->
            val key = k as? String ?: return@mapNotNull null
            val num = (v as? Number)?.toInt() ?: 0
            key to num
        }.toMap()

        return ChatSummary(
            chatId = getString("chatId") ?: id,
            type = getString("type") ?: "private",
            members = members,
            lastMessage = getString("lastMessage").orEmpty(),
            lastMessageType = getString("lastMessageType"),
            lastMessageSenderId = getString("lastMessageSenderId"),
            lastMessageAtMillis = getTimestamp("lastMessageAt")?.toDate()?.time,
            updatedAtMillis = getTimestamp("updatedAt")?.toDate()?.time,
            unreadCounts = unreadCounts,
            createdBy = getString("createdBy").orEmpty(),
            name = getString("name")
        )
    }

    private fun DocumentSnapshot.toChatMessage(): ChatMessage? {
        if (!exists()) return null
        val replyMap = get("replyTo") as? Map<*, *>
        val replyTo = replyMap?.let {
            ReplyToData(
                messageId = it["messageId"] as? String ?: "",
                senderId = it["senderId"] as? String ?: "",
                senderName = it["senderName"] as? String ?: "",
                text = it["text"] as? String ?: ""
            )
        }

        return ChatMessage(
            messageId = getString("messageId") ?: id,
            senderId = getString("senderId").orEmpty(),
            text = getString("text").orEmpty(),
            type = getString("type") ?: "text",
            createdAtMillis = getTimestamp("createdAt")?.toDate()?.time,
            editedAtMillis = getTimestamp("editedAt")?.toDate()?.time,
            replyTo = replyTo,
            deleted = getBoolean("deleted") ?: false
        )
    }

    private fun DocumentSnapshot.toUserProfile(): UserProfile? {
        if (!exists()) return null
        return UserProfile(
            uid = getString("uid") ?: id,
            username = getString("username").orEmpty(),
            usernameLower = getString("usernameLower").orEmpty(),
            displayName = getString("displayName").orEmpty(),
            email = getString("email").orEmpty(),
            photoUrl = getString("photoUrl"),
            bio = getString("bio").orEmpty(),
            createdAtMillis = getTimestamp("createdAt")?.toDate()?.time,
            updatedAtMillis = getTimestamp("updatedAt")?.toDate()?.time,
            lastSeenMillis = getTimestamp("lastSeen")?.toDate()?.time
        )
    }
}
