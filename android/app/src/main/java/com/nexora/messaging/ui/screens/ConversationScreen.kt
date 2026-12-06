package com.nexora.messaging.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nexora.messaging.chat.ChatMessage
import com.nexora.messaging.chat.ChatTimeFormatter
import com.nexora.messaging.chat.ConversationViewModel
import com.nexora.messaging.chat.ReplyToData
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

@Composable
fun ConversationScreen(
    chatId: String,
    currentUid: String,
    currentUserName: String,
    onBack: () -> Unit,
    conversationViewModel: ConversationViewModel = viewModel(key = "conv_$chatId")
) {
    val colors = NexoraThemeDefaults.colors
    val state by conversationViewModel.uiState.collectAsState()
    val listState = rememberLazyListState()

    var draft by remember { mutableStateOf("") }
    var replyingTo by remember { mutableStateOf<ReplyToData?>(null) }
    var editingMsg by remember { mutableStateOf<ChatMessage?>(null) }

    LaunchedEffect(chatId, currentUid) {
        conversationViewModel.bind(chatId, currentUid)
    }

    val lastMsgId = state.messages.lastOrNull()?.messageId
    LaunchedEffect(lastMsgId) {
        if (state.messages.isNotEmpty()) {
            listState.animateScrollToItem(state.messages.size)
        }
    }

    val peerName = state.chat?.name
        ?: state.peer?.displayName?.ifBlank { null }
        ?: "NEXORA User"
    val peerHandle = state.peer?.username?.takeIf { it.isNotBlank() }?.let { "@$it" } ?: ""

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
            .imePadding()
    ) {
        // Header
        Surface(color = colors.bgSidebar) {
            Column(modifier = Modifier.statusBarsPadding()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(64.dp)
                        .padding(horizontal = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = "Back",
                            tint = colors.textPrimary
                        )
                    }
                    NexoraAvatar(
                        name = peerName,
                        photoUrl = state.peer?.photoUrl,
                        size = 40.dp,
                        online = false,
                        ringColor = colors.bgSidebar
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = peerName,
                            style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp),
                            color = colors.textPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (peerHandle.isNotBlank()) {
                            Text(
                                text = peerHandle,
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.textSecondary
                            )
                        }
                    }
                }
                HorizontalDivider(color = colors.border)
            }
        }

        // Scrollable Message History with Pagination
        if (state.isLoading) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(color = colors.brandPrimary)
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item(key = "pagination_header") {
                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        when {
                            state.hasMore -> {
                                TextButton(
                                    enabled = !state.isLoadingOlder,
                                    onClick = { conversationViewModel.loadOlder() }
                                ) {
                                    Text(
                                        text = if (state.isLoadingOlder) {
                                            "Loading older messages..."
                                        } else {
                                            "Load older messages"
                                        },
                                        color = colors.brandPrimary
                                    )
                                }
                            }
                            state.messages.isNotEmpty() -> {
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = colors.brandContainer
                                ) {
                                    Text(
                                        text = "Beginning of conversation",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = colors.brandPrimary,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp)
                                    )
                                }
                            }
                            else -> {
                                Text(
                                    text = "Say hello to $peerName!",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = colors.textSecondary,
                                    modifier = Modifier.padding(vertical = 28.dp)
                                )
                            }
                        }
                    }
                }

                items(state.messages, key = { it.messageId }) { msg ->
                    val isMe = msg.senderId == currentUid
                    val senderName = if (isMe) "You" else peerName
                    MessageBubbleRow(
                        message = msg,
                        isMe = isMe,
                        senderName = senderName,
                        onReply = {
                            if (!msg.deleted) {
                                editingMsg = null
                                replyingTo = ReplyToData(
                                    messageId = msg.messageId,
                                    senderId = msg.senderId,
                                    senderName = if (isMe) currentUserName else peerName,
                                    text = msg.text.take(140)
                                )
                            }
                        },
                        onEdit = {
                            if (!msg.deleted && isMe) {
                                replyingTo = null
                                editingMsg = msg
                                draft = msg.text
                            }
                        },
                        onDelete = {
                            if (!msg.deleted && isMe) {
                                conversationViewModel.deleteMessage(msg.messageId)
                                if (editingMsg?.messageId == msg.messageId) {
                                    editingMsg = null
                                    draft = ""
                                }
                            }
                        }
                    )
                }
            }
        }

        // Composer Area
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.bgCanvas)
                .navigationBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (state.errorMessage != null) {
                NexoraStatusBanner(message = state.errorMessage!!, isError = true)
            }

            if (replyingTo != null) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Replying to ${replyingTo!!.senderName}",
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.brandPrimary
                            )
                            Text(
                                text = replyingTo!!.text,
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.textSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        IconButton(
                            onClick = { replyingTo = null },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Cancel reply",
                                tint = colors.textSecondary,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }

            if (editingMsg != null) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    color = colors.brandContainer,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Editing message",
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.brandPrimary
                        )
                        IconButton(
                            onClick = {
                                editingMsg = null
                                draft = ""
                            },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Cancel edit",
                                tint = colors.brandPrimary,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(999.dp))
                    .background(colors.bgPanel)
                    .border(1.dp, colors.border, RoundedCornerShape(999.dp))
                    .padding(start = 16.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 8.dp)
                ) {
                    if (draft.isEmpty()) {
                        Text(
                            text = if (editingMsg != null) "Edit your message..." else "Type a message...",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textMuted
                        )
                    }
                    BasicTextField(
                        value = draft,
                        onValueChange = { draft = it },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = colors.textPrimary),
                        cursorBrush = SolidColor(colors.brandPrimary),
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                val canSubmit = !state.isSending && draft.trim().isNotEmpty()
                Surface(
                    onClick = {
                        if (!canSubmit) return@Surface
                        if (editingMsg != null) {
                            conversationViewModel.editMessage(
                                messageId = editingMsg!!.messageId,
                                newText = draft,
                                onDone = {
                                    editingMsg = null
                                    draft = ""
                                }
                            )
                        } else {
                            conversationViewModel.sendMessage(
                                currentUid = currentUid,
                                text = draft,
                                replyTo = replyingTo,
                                onSent = {
                                    draft = ""
                                    replyingTo = null
                                }
                            )
                        }
                    },
                    enabled = canSubmit,
                    shape = CircleShape,
                    color = if (canSubmit) colors.brandPrimary else colors.brandPrimary.copy(alpha = 0.45f),
                    modifier = Modifier.size(38.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = if (editingMsg != null) Icons.Outlined.Check else Icons.AutoMirrored.Rounded.Send,
                            contentDescription = if (editingMsg != null) "Save edit" else "Send message",
                            tint = colors.onBrand,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun MessageBubbleRow(
    message: ChatMessage,
    isMe: Boolean,
    senderName: String,
    onReply: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val alignment = if (isMe) Alignment.End else Alignment.Start
    val bubbleShape = if (isMe) {
        RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp, bottomStart = 18.dp, bottomEnd = 5.dp)
    } else {
        RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp, bottomStart = 5.dp, bottomEnd = 18.dp)
    }

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = alignment,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Text(
            text = senderName,
            style = MaterialTheme.typography.labelSmall,
            color = if (isMe) colors.textMuted else colors.brandPrimary,
            modifier = Modifier.padding(horizontal = 6.dp)
        )

        Surface(
            shape = bubbleShape,
            color = when {
                message.deleted -> colors.bgElevated
                isMe -> colors.bubbleOutgoing
                else -> colors.bubbleIncoming
            },
            border = if (message.deleted) BorderStroke(1.dp, colors.border) else null,
            modifier = Modifier.widthIn(max = 296.dp)
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (message.replyTo != null && !message.deleted) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = if (isMe) Color.Black.copy(alpha = 0.16f) else colors.bgElevated
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp)
                        ) {
                            Text(
                                text = message.replyTo.senderName,
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                color = if (isMe) Color.White else colors.brandPrimary
                            )
                            Text(
                                text = message.replyTo.text,
                                style = MaterialTheme.typography.bodySmall,
                                color = if (isMe) Color.White.copy(alpha = 0.85f) else colors.textSecondary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }

                if (message.deleted) {
                    Text(
                        text = "This message was deleted",
                        style = MaterialTheme.typography.bodyMedium.copy(fontStyle = FontStyle.Italic),
                        color = colors.textMuted
                    )
                } else {
                    Text(
                        text = message.text,
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (isMe) colors.bubbleOutgoingText else colors.bubbleIncomingText
                    )
                }
            }
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.padding(horizontal = 4.dp)
        ) {
            val timeStr = ChatTimeFormatter.formatMessageTime(message.createdAtMillis)
            val editedSuffix = if (message.editedAtMillis != null && !message.deleted) " · edited" else ""
            Text(
                text = "$timeStr$editedSuffix",
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp),
                color = colors.textMuted
            )

            if (!message.deleted) {
                Text(
                    text = "Reply",
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.textSecondary,
                    modifier = Modifier.clickable(onClick = onReply)
                )
                if (isMe) {
                    Text(
                        text = "Edit",
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.textSecondary,
                        modifier = Modifier.clickable(onClick = onEdit)
                    )
                    Text(
                        text = "Delete",
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.danger,
                        modifier = Modifier.clickable(onClick = onDelete)
                    )
                }
            }
        }
    }
}
