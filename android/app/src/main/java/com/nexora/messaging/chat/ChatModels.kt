package com.nexora.messaging.chat

import com.google.firebase.firestore.DocumentSnapshot

data class ReplyToData(
    val messageId: String = "",
    val senderId: String = "",
    val senderName: String = "",
    val text: String = ""
)

data class ChatMessage(
    val messageId: String = "",
    val senderId: String = "",
    val text: String = "",
    val type: String = "text",
    val createdAtMillis: Long? = null,
    val editedAtMillis: Long? = null,
    val replyTo: ReplyToData? = null,
    val deleted: Boolean = false
)

data class ChatSummary(
    val chatId: String = "",
    val type: String = "private",
    val members: List<String> = emptyList(),
    val lastMessage: String = "",
    val lastMessageType: String? = null,
    val lastMessageSenderId: String? = null,
    val lastMessageAtMillis: Long? = null,
    val updatedAtMillis: Long? = null,
    val unreadCounts: Map<String, Int> = emptyMap(),
    val createdBy: String = "",
    val name: String? = null
)

data class MessagePageResult(
    val messages: List<ChatMessage>,
    val oldestSnapshot: DocumentSnapshot?,
    val hasMore: Boolean
)
