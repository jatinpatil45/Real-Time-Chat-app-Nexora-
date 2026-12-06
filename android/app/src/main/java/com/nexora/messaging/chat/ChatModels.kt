package com.nexora.messaging.chat

import com.google.firebase.firestore.DocumentSnapshot

data class ReplyToData(
    val messageId: String = "",
    val senderId: String = "",
    val senderName: String = "",
    val text: String = ""
)

data class MediaAttachmentData(
    val url: String = "",
    val storagePath: String = "",
    val fileName: String = "",
    val mimeType: String = "",
    val sizeBytes: Long = 0L
)

data class ComputedPresence(
    val isOnline: Boolean = false,
    val activeDeviceCount: Int = 0,
    val lastSeenMillis: Long? = null
)

data class UserChatPrefs(
    val chatId: String = "",
    val pinned: Boolean = false,
    val archived: Boolean = false,
    val muted: Boolean = false
)

data class ChatMessage(
    val messageId: String = "",
    val senderId: String = "",
    val text: String = "",
    val type: String = "text",
    val media: MediaAttachmentData? = null,
    val createdAtMillis: Long? = null,
    val editedAtMillis: Long? = null,
    val replyTo: ReplyToData? = null,
    val deleted: Boolean = false
)

data class ChatSummary(
    val chatId: String = "",
    val type: String = "private",
    val members: List<String> = emptyList(),
    val adminIds: List<String> = emptyList(),
    val lastMessage: String = "",
    val lastMessageType: String? = null,
    val lastMessageSenderId: String? = null,
    val lastMessageAtMillis: Long? = null,
    val updatedAtMillis: Long? = null,
    val unreadCounts: Map<String, Int> = emptyMap(),
    val deliveredCursors: Map<String, Long> = emptyMap(),
    val readCursors: Map<String, Long> = emptyMap(),
    val createdBy: String = "",
    val name: String? = null,
    val description: String = "",
    val photoUrl: String? = null
)

data class MessagePageResult(
    val messages: List<ChatMessage>,
    val oldestSnapshot: DocumentSnapshot?,
    val hasMore: Boolean
)
