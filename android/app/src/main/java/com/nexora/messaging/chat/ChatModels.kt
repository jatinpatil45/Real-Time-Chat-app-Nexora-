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
    val muted: Boolean = false,
    val wallpaperType: String = "default", // "default" | "solid" | "gradient" | "preset" | "custom"
    val wallpaperColor: String? = null,
    val wallpaperImageUrl: String? = null,
    val wallpaperUpdatedAtMillis: Long? = null,
    val clearedAtMillis: Long? = null
)

data class SharedLinkItem(
    val id: String,
    val url: String,
    val domain: String,
    val title: String,
    val messageId: String,
    val senderId: String,
    val messageText: String,
    val createdAtMillis: Long?
)

data class ChatSharedOverview(
    val mediaPreview: List<ChatMessage> = emptyList(),
    val mediaCount: Int = 0,
    val linksCount: Int = 0,
    val docsCount: Int = 0
) {
    val totalCount: Int get() = mediaCount + linksCount + docsCount
}

data class LinkPageResult(
    val items: List<SharedLinkItem>,
    val lastSnapshot: DocumentSnapshot?,
    val hasMore: Boolean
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
) {
    /** Group chats appear immediately; private 1:1 chats appear only after at least one message exists. */
    val hasVisibleActivity: Boolean
        get() = type == "group" || lastMessageAtMillis != null || lastMessage.isNotBlank()
}

data class MessagePageResult(
    val messages: List<ChatMessage>,
    val oldestSnapshot: DocumentSnapshot?,
    val hasMore: Boolean
)
