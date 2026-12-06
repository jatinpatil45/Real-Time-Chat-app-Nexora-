package com.nexora.messaging.chat

import com.google.firebase.Timestamp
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
    private val firestore: FirebaseFirestore = FirebaseFirestore.getInstance(),
    private val presenceRepository: PresenceRepository = PresenceRepository(),
    private val mediaStorage: MediaStorageRepository = MediaStorageRepository()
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
                        "deliveredCursors" to emptyMap<String, Any>(),
                        "readCursors" to emptyMap<String, Any>(),
                        "createdBy" to currentUid,
                        "createdAt" to now,
                        "updatedAt" to now
                    )
                )
            }
        }.await()

        presenceRepository.syncChatMembersInRtdb(chatId, members)
        return chatId
    }

    // ============================================================================
    // PHASE 5 — GROUP CHAT MANAGEMENT
    // ============================================================================
    suspend fun createGroupChat(
        creatorUid: String,
        name: String,
        description: String,
        memberUids: List<String>,
        avatarBytes: ByteArray? = null,
        avatarMimeType: String? = null,
        onProgress: (Int) -> Unit = {}
    ): String {
        val cleanName = name.trim()
        val cleanDesc = description.trim()
        require(cleanName.length in 1..100) { "Group name must be between 1 and 100 characters." }
        require(cleanDesc.length <= 500) { "Group description must be 500 characters or fewer." }

        val uniqueMembers = (listOf(creatorUid) + memberUids).distinct()
        require(uniqueMembers.size >= 2) { "Select at least one other member to create a group." }

        val rawId = firestore.collection("chats").document().id
        val chatId = "grp_$rawId"
        val chatRef = firestore.collection("chats").document(chatId)
        val now = FieldValue.serverTimestamp()

        val unreadCounts = uniqueMembers.associateWith { 0 }

        chatRef.set(
            mapOf(
                "chatId" to chatId,
                "type" to "group",
                "members" to uniqueMembers,
                "adminIds" to listOf(creatorUid),
                "name" to cleanName,
                "description" to cleanDesc,
                "photoUrl" to null,
                "lastMessage" to "Group \"$cleanName\" created",
                "lastMessageType" to "system",
                "lastMessageSenderId" to creatorUid,
                "lastMessageAt" to now,
                "unreadCounts" to unreadCounts,
                "deliveredCursors" to emptyMap<String, Any>(),
                "readCursors" to emptyMap<String, Any>(),
                "createdBy" to creatorUid,
                "createdAt" to now,
                "updatedAt" to now
            )
        ).await()

        presenceRepository.syncChatMembersInRtdb(chatId, uniqueMembers)

        if (avatarBytes != null && avatarBytes.isNotEmpty()) {
            val photoUrl = mediaStorage.uploadGroupAvatarWithProgress(
                chatId = chatId,
                bytes = avatarBytes,
                rawMimeType = avatarMimeType,
                onProgress = onProgress
            )
            chatRef.update(
                mapOf(
                    "photoUrl" to photoUrl,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }

        return chatId
    }

    suspend fun updateGroupDetails(
        chatId: String,
        name: String,
        description: String,
        avatarBytes: ByteArray? = null,
        avatarMimeType: String? = null,
        onProgress: (Int) -> Unit = {}
    ) {
        val cleanName = name.trim()
        val cleanDesc = description.trim()
        require(cleanName.length in 1..100) { "Group name must be 1–100 characters." }
        require(cleanDesc.length <= 500) { "Group description must be 500 characters or fewer." }

        val patch = mutableMapOf<String, Any?>(
            "name" to cleanName,
            "description" to cleanDesc,
            "updatedAt" to FieldValue.serverTimestamp()
        )
        if (avatarBytes != null && avatarBytes.isNotEmpty()) {
            patch["photoUrl"] = mediaStorage.uploadGroupAvatarWithProgress(
                chatId = chatId,
                bytes = avatarBytes,
                rawMimeType = avatarMimeType,
                onProgress = onProgress
            )
        }
        firestore.collection("chats").document(chatId).update(patch).await()
    }

    suspend fun addGroupMembers(chatId: String, newMemberUids: List<String>) {
        if (newMemberUids.isEmpty()) return
        val chatRef = firestore.collection("chats").document(chatId)
        firestore.runTransaction { tx ->
            val snap = tx.get(chatRef)
            require(snap.exists()) { "Group not found." }
            val currentMembers = (snap.get("members") as? List<*>)?.filterIsInstance<String>().orEmpty()
            val merged = (currentMembers + newMemberUids).distinct()
            val rawUnread = (snap.get("unreadCounts") as? Map<*, *>).orEmpty()
            val nextUnread = mutableMapOf<String, Int>()
            rawUnread.forEach { (k, v) ->
                if (k is String) nextUnread[k] = (v as? Number)?.toInt() ?: 0
            }
            newMemberUids.forEach { uid ->
                if (!nextUnread.containsKey(uid)) nextUnread[uid] = 0
            }
            tx.update(
                chatRef,
                mapOf(
                    "members" to merged,
                    "unreadCounts" to nextUnread,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }.await()
        presenceRepository.addChatMembersInRtdb(chatId, newMemberUids)
    }

    suspend fun removeGroupMember(chatId: String, targetUid: String) {
        val chatRef = firestore.collection("chats").document(chatId)
        firestore.runTransaction { tx ->
            val snap = tx.get(chatRef)
            require(snap.exists()) { "Group not found." }
            val currentMembers = (snap.get("members") as? List<*>)?.filterIsInstance<String>().orEmpty()
            val currentAdmins = (snap.get("adminIds") as? List<*>)?.filterIsInstance<String>().orEmpty()
            val nextMembers = currentMembers.filter { it != targetUid }
            val nextAdmins = currentAdmins.filter { it != targetUid }
            require(nextMembers.isNotEmpty() && nextAdmins.isNotEmpty()) {
                "Group must retain at least one admin."
            }
            tx.update(
                chatRef,
                mapOf(
                    "members" to nextMembers,
                    "adminIds" to nextAdmins,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }.await()
        presenceRepository.removeChatMemberInRtdb(chatId, targetUid)
    }

    suspend fun setGroupAdminRole(chatId: String, targetUid: String, makeAdmin: Boolean) {
        val chatRef = firestore.collection("chats").document(chatId)
        firestore.runTransaction { tx ->
            val snap = tx.get(chatRef)
            require(snap.exists()) { "Group not found." }
            val currentAdmins = ((snap.get("adminIds") as? List<*>)?.filterIsInstance<String>().orEmpty())
                .toMutableSet()
            if (makeAdmin) {
                currentAdmins.add(targetUid)
            } else {
                currentAdmins.remove(targetUid)
                require(currentAdmins.isNotEmpty()) { "At least one admin must remain in the group." }
            }
            tx.update(
                chatRef,
                mapOf(
                    "adminIds" to currentAdmins.toList(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }.await()
    }

    suspend fun leaveGroupChat(chatId: String, uid: String) {
        val chatRef = firestore.collection("chats").document(chatId)
        firestore.runTransaction { tx ->
            val snap = tx.get(chatRef)
            if (!snap.exists()) return@runTransaction
            val currentMembers = (snap.get("members") as? List<*>)?.filterIsInstance<String>().orEmpty()
            val currentAdmins = (snap.get("adminIds") as? List<*>)?.filterIsInstance<String>().orEmpty()
            val nextMembers = currentMembers.filter { it != uid }
            var nextAdmins = currentAdmins.filter { it != uid }
            if (nextMembers.isNotEmpty() && nextAdmins.isEmpty()) {
                nextAdmins = listOf(nextMembers.first())
            }
            tx.update(
                chatRef,
                mapOf(
                    "members" to nextMembers,
                    "adminIds" to nextAdmins,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }.await()
        presenceRepository.removeChatMemberInRtdb(chatId, uid)
    }

    // ============================================================================
    // REAL-TIME LISTENERS & PAGINATION
    // ============================================================================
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

    // ============================================================================
    // TEXT & MEDIA MESSAGES + O(1) DELIVERY/READ CURSORS
    // ============================================================================
    suspend fun sendTextMessage(
        chatId: String,
        senderId: String,
        recipientIds: List<String>,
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

        val chatPatch = mutableMapOf<String, Any>(
            "lastMessage" to trimmed.take(140),
            "lastMessageType" to "text",
            "lastMessageSenderId" to senderId,
            "lastMessageAt" to now,
            "updatedAt" to now,
            "deliveredCursors.$senderId" to now,
            "readCursors.$senderId" to now
        )
        recipientIds.forEach { recipientUid ->
            if (recipientUid.isNotBlank() && recipientUid != senderId) {
                chatPatch["unreadCounts.$recipientUid"] = FieldValue.increment(1)
            }
        }

        val batch = firestore.batch()
        batch.set(
            messageRef,
            mapOf(
                "messageId" to messageRef.id,
                "senderId" to senderId,
                "text" to trimmed,
                "type" to "text",
                "media" to null,
                "createdAt" to now,
                "editedAt" to null,
                "replyTo" to replyMap,
                "deleted" to false
            )
        )
        batch.update(chatRef, chatPatch)
        batch.commit().await()
        return messageRef.id
    }

    private fun previewForMedia(kind: String, fileName: String, caption: String): String {
        val clean = caption.trim()
        if (clean.isNotEmpty()) return clean.take(140)
        return when (kind) {
            "image" -> "Photo"
            "video" -> "Video"
            "audio" -> "Audio message"
            else -> "Document: $fileName".take(140)
        }
    }

    suspend fun sendMediaMessage(
        chatId: String,
        senderId: String,
        recipientIds: List<String>,
        fileName: String,
        rawMimeType: String?,
        bytes: ByteArray,
        caption: String = "",
        replyTo: ReplyToData? = null,
        onProgress: (Int) -> Unit = {}
    ): String {
        val cleanCaption = caption.trim()
        if (cleanCaption.isNotEmpty() && base64Regex.containsMatchIn(cleanCaption)) {
            throw IllegalArgumentException("Base64 file data cannot be stored in Firestore.")
        }

        val chatRef = firestore.collection("chats").document(chatId)
        val messageRef = chatRef.collection("messages").document()

        val (kind, media) = mediaStorage.uploadChatMediaWithProgress(
            chatId = chatId,
            messageId = messageRef.id,
            fileName = fileName,
            rawMimeType = rawMimeType,
            bytes = bytes,
            onProgress = onProgress
        )

        val now = FieldValue.serverTimestamp()
        val replyMap: Map<String, Any>? = replyTo?.let {
            mapOf(
                "messageId" to it.messageId,
                "senderId" to it.senderId,
                "senderName" to it.senderName.take(80),
                "text" to it.text.take(200)
            )
        }

        val canonicalUrl = com.nexora.messaging.firebase.FirebaseEmulatorConfig.canonicalizeUploadedUrl(media.url)
        val mediaMap = mapOf(
            "url" to canonicalUrl,
            "storagePath" to media.storagePath,
            "fileName" to media.fileName,
            "mimeType" to media.mimeType,
            "sizeBytes" to media.sizeBytes
        )

        val chatPatch = mutableMapOf<String, Any>(
            "lastMessage" to previewForMedia(kind, media.fileName, cleanCaption),
            "lastMessageType" to kind,
            "lastMessageSenderId" to senderId,
            "lastMessageAt" to now,
            "updatedAt" to now,
            "deliveredCursors.$senderId" to now,
            "readCursors.$senderId" to now
        )
        recipientIds.forEach { recipientUid ->
            if (recipientUid.isNotBlank() && recipientUid != senderId) {
                chatPatch["unreadCounts.$recipientUid"] = FieldValue.increment(1)
            }
        }

        val batch = firestore.batch()
        batch.set(
            messageRef,
            mapOf(
                "messageId" to messageRef.id,
                "senderId" to senderId,
                "text" to cleanCaption,
                "type" to kind,
                "media" to mediaMap,
                "createdAt" to now,
                "editedAt" to null,
                "replyTo" to replyMap,
                "deleted" to false
            )
        )
        batch.update(chatRef, chatPatch)
        batch.commit().await()
        return messageRef.id
    }

    /** O(1) per-user delivery cursor update on chats/{chatId} */
    suspend fun markChatDelivered(chatId: String, uid: String) {
        firestore.collection("chats")
            .document(chatId)
            .update("deliveredCursors.$uid", FieldValue.serverTimestamp())
            .await()
    }

    /** O(1) per-user read cursor & unread counter clear on chats/{chatId} */
    suspend fun markChatAsRead(chatId: String, uid: String) {
        val now = FieldValue.serverTimestamp()
        firestore.collection("chats")
            .document(chatId)
            .update(
                mapOf(
                    "unreadCounts.$uid" to 0,
                    "deliveredCursors.$uid" to now,
                    "readCursors.$uid" to now
                )
            )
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
                "media" to null,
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

    // ============================================================================
    // PHASE 4 — PER-USER CHAT PREFERENCES (PIN, ARCHIVE, MUTE) & BLOCKING
    // ============================================================================
    fun observeUserChatPrefs(uid: String): Flow<Map<String, UserChatPrefs>> = callbackFlow {
        val registration = firestore.collection("users")
            .document(uid)
            .collection("chatPrefs")
            .addSnapshotListener { snap, _ ->
                val map = mutableMapOf<String, UserChatPrefs>()
                snap?.documents?.forEach { d ->
                    map[d.id] = UserChatPrefs(
                        chatId = d.getString("chatId") ?: d.id,
                        pinned = d.getBoolean("pinned") ?: false,
                        archived = d.getBoolean("archived") ?: false,
                        muted = d.getBoolean("muted") ?: false
                    )
                }
                trySend(map)
            }
        awaitClose { registration.remove() }
    }

    suspend fun updateChatPrefs(
        uid: String,
        chatId: String,
        current: UserChatPrefs?,
        pinned: Boolean? = null,
        archived: Boolean? = null,
        muted: Boolean? = null
    ) {
        firestore.collection("users")
            .document(uid)
            .collection("chatPrefs")
            .document(chatId)
            .set(
                mapOf(
                    "chatId" to chatId,
                    "pinned" to (pinned ?: current?.pinned ?: false),
                    "archived" to (archived ?: current?.archived ?: false),
                    "muted" to (muted ?: current?.muted ?: false),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
            .await()
    }

    fun observeBlockedUsers(uid: String): Flow<Set<String>> = callbackFlow {
        val registration = firestore.collection("users")
            .document(uid)
            .collection("blocked")
            .addSnapshotListener { snap, _ ->
                val set = snap?.documents?.map { it.id }?.toSet().orEmpty()
                trySend(set)
            }
        awaitClose { registration.remove() }
    }

    suspend fun blockUser(uid: String, blockedUid: String) {
        if (uid == blockedUid) return
        firestore.collection("users")
            .document(uid)
            .collection("blocked")
            .document(blockedUid)
            .set(
                mapOf(
                    "blockedUid" to blockedUid,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            )
            .await()
    }

    suspend fun unblockUser(uid: String, blockedUid: String) {
        firestore.collection("users")
            .document(uid)
            .collection("blocked")
            .document(blockedUid)
            .delete()
            .await()
    }

    // ============================================================================
    // SNAPSHOT MAPPERS
    // ============================================================================
    private fun parseCursorMap(raw: Any?): Map<String, Long> {
        val map = raw as? Map<*, *> ?: return emptyMap()
        return map.entries.mapNotNull { (k, v) ->
            val key = k as? String ?: return@mapNotNull null
            val millis = when (v) {
                is Timestamp -> v.toDate().time
                is Number -> v.toLong()
                else -> return@mapNotNull null
            }
            key to millis
        }.toMap()
    }

    private fun DocumentSnapshot.toChatSummary(): ChatSummary? {
        if (!exists()) return null
        val members = (get("members") as? List<*>)?.filterIsInstance<String>().orEmpty()
        val adminIds = (get("adminIds") as? List<*>)?.filterIsInstance<String>().orEmpty()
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
            adminIds = adminIds,
            lastMessage = getString("lastMessage").orEmpty(),
            lastMessageType = getString("lastMessageType"),
            lastMessageSenderId = getString("lastMessageSenderId"),
            lastMessageAtMillis = getTimestamp("lastMessageAt")?.toDate()?.time,
            updatedAtMillis = getTimestamp("updatedAt")?.toDate()?.time,
            unreadCounts = unreadCounts,
            deliveredCursors = parseCursorMap(get("deliveredCursors")),
            readCursors = parseCursorMap(get("readCursors")),
            createdBy = getString("createdBy").orEmpty(),
            name = getString("name"),
            description = getString("description").orEmpty(),
            photoUrl = getString("photoUrl")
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
        val mediaMap = get("media") as? Map<*, *>
        val media = mediaMap?.let {
            MediaAttachmentData(
                url = it["url"] as? String ?: "",
                storagePath = it["storagePath"] as? String ?: "",
                fileName = it["fileName"] as? String ?: "attachment",
                mimeType = it["mimeType"] as? String ?: "",
                sizeBytes = (it["sizeBytes"] as? Number)?.toLong() ?: 0L
            )
        }

        return ChatMessage(
            messageId = getString("messageId") ?: id,
            senderId = getString("senderId").orEmpty(),
            text = getString("text").orEmpty(),
            type = getString("type") ?: "text",
            media = media,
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
