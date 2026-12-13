package com.nexora.messaging.ui.screens

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Archive
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Wallpaper
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nexora.messaging.chat.ChatMessage
import com.nexora.messaging.chat.ChatTimeFormatter
import com.nexora.messaging.chat.ConversationViewModel
import com.nexora.messaging.chat.UserChatPrefs
import com.nexora.messaging.chat.WallpaperCatalog
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

private enum class InfoConfirmDialog { CLEAR, BLOCK, REPORT, SHARE_CONTACT }

fun exportChatMessagesAndroid(
    context: Context,
    chatTitle: String,
    messages: List<ChatMessage>,
    currentUid: String,
    peerNameLookup: (String) -> String
) {
    val body = buildString {
        appendLine("NEXORA Chat Export — $chatTitle")
        appendLine("------------------------------------------------")
        messages.forEach { msg ->
            val sender = if (msg.senderId == currentUid) "You" else peerNameLookup(msg.senderId)
            val stamp = ChatTimeFormatter.formatChatListTime(msg.createdAtMillis)
            val text = when {
                msg.deleted -> "(deleted message)"
                msg.media != null -> "[${msg.type.uppercase()}: ${msg.media.fileName}] ${msg.text}".trim()
                else -> msg.text
            }
            appendLine("[$stamp] $sender: $text")
        }
    }
    runCatching {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, "NEXORA Chat Export — $chatTitle")
            putExtra(Intent.EXTRA_TEXT, body)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(Intent.createChooser(intent, "Export Chat"))
    }
}

/**
 * Strictly READ-ONLY Contact Profile / Chat Information screen.
 * Binds ConversationViewModel with readOnly = true so opening a user's profile NEVER
 * creates messages, modifies lastMessage/lastMessageAt, or alters unread counts.
 */
@Composable
fun ChatInfoScreen(
    chatId: String,
    currentUid: String,
    chatPrefs: UserChatPrefs?,
    blockedUids: Set<String>,
    onUpdatePref: (pinned: Boolean?, archived: Boolean?, muted: Boolean?) -> Unit,
    onOpenWallpaper: () -> Unit,
    onOpenMediaGallery: () -> Unit,
    onClearChat: (onDone: (Result<Unit>) -> Unit) -> Unit,
    onReportUser: (reportedUid: String, reason: String, onDone: (Result<Unit>) -> Unit) -> Unit,
    onBack: () -> Unit,
    conversationViewModel: ConversationViewModel = viewModel(key = "chat_info_ro_$chatId")
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current
    val state by conversationViewModel.uiState.collectAsState()

    // Strictly READ-ONLY binding: never calls markChatAsRead() or sends messages!
    LaunchedEffect(chatId, currentUid) {
        conversationViewModel.bind(chatId, currentUid, readOnly = true)
    }

    val peerUid = state.chat?.members?.firstOrNull { it != currentUid }
    val peer = state.peer
    val peerPresence = peerUid?.let { state.presenceByUid[it] }
    val isBlocked = peerUid != null && blockedUids.contains(peerUid)
    val displayName = peer?.displayName?.ifBlank { null } ?: "NEXORA User"
    val username = peer?.username?.takeIf { it.isNotBlank() }?.let { "@$it" }
    val canShowPresence = !isBlocked && (peer?.lastSeenVisibility ?: "everyone") != "nobody"

    val statusText = when {
        isBlocked -> "Blocked contact"
        !canShowPresence -> "Last seen hidden"
        peerPresence?.isOnline == true -> "Online"
        else -> ChatTimeFormatter.formatLastSeen(peerPresence?.lastSeenMillis ?: peer?.lastSeenMillis)
    }

    var activeConfirm by remember { mutableStateOf<InfoConfirmDialog?>(null) }
    var reportReason by remember { mutableStateOf("") }
    var feedbackMsg by remember { mutableStateOf<String?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    if (activeConfirm != null) {
        AlertDialog(
            onDismissRequest = { activeConfirm = null },
            containerColor = colors.bgPanel,
            title = {
                Text(
                    text = when (activeConfirm!!) {
                        InfoConfirmDialog.CLEAR -> "Clear this chat?"
                        InfoConfirmDialog.BLOCK -> if (isBlocked) "Unblock $displayName?" else "Block $displayName?"
                        InfoConfirmDialog.REPORT -> "Report $displayName"
                        InfoConfirmDialog.SHARE_CONTACT -> "Share $displayName's contact?"
                    },
                    color = colors.textPrimary
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = when (activeConfirm!!) {
                            InfoConfirmDialog.CLEAR -> "Messages before now will be hidden only for your account across your devices."
                            InfoConfirmDialog.BLOCK -> if (isBlocked) "Allow $displayName to message you again." else "Blocked contacts can no longer message you."
                            InfoConfirmDialog.REPORT -> "Submit a private safety report for moderation review."
                            InfoConfirmDialog.SHARE_CONTACT -> "Explicitly send $displayName (${username ?: peerUid.orEmpty()}) in this chat."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textSecondary
                    )
                    if (activeConfirm == InfoConfirmDialog.REPORT) {
                        OutlinedTextField(
                            value = reportReason,
                            onValueChange = { reportReason = it.take(500) },
                            placeholder = { Text("Describe the issue (min 3 chars)...") },
                            modifier = Modifier.fillMaxWidth(),
                            minLines = 2
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = activeConfirm != InfoConfirmDialog.REPORT || reportReason.trim().length >= 3,
                    onClick = {
                        when (activeConfirm!!) {
                            InfoConfirmDialog.CLEAR -> {
                                onClearChat { res ->
                                    res.onSuccess { feedbackMsg = "Chat cleared for your account." }
                                        .onFailure { errorMsg = it.localizedMessage }
                                }
                            }
                            InfoConfirmDialog.BLOCK -> {
                                if (peerUid != null) {
                                    if (isBlocked) {
                                        conversationViewModel.unblockUser(currentUid, peerUid)
                                        feedbackMsg = "Unblocked $displayName."
                                    } else {
                                        conversationViewModel.blockUser(currentUid, peerUid)
                                        feedbackMsg = "Blocked $displayName."
                                    }
                                }
                            }
                            InfoConfirmDialog.REPORT -> {
                                if (peerUid != null) {
                                    val reason = reportReason.trim()
                                    onReportUser(peerUid, reason) { res ->
                                        res.onSuccess {
                                            reportReason = ""
                                            feedbackMsg = "Report submitted privately."
                                        }.onFailure { errorMsg = it.localizedMessage }
                                    }
                                }
                            }
                            InfoConfirmDialog.SHARE_CONTACT -> {
                                if (!isBlocked) {
                                    val handle = username ?: peerUid.orEmpty()
                                    conversationViewModel.sendMessage(
                                        currentUid = currentUid,
                                        text = "Contact: $displayName ($handle)",
                                        replyTo = null,
                                        onSent = { feedbackMsg = "Contact shared in chat." }
                                    )
                                }
                            }
                        }
                        activeConfirm = null
                    }
                ) {
                    Text(
                        text = when (activeConfirm!!) {
                            InfoConfirmDialog.CLEAR -> "Clear"
                            InfoConfirmDialog.BLOCK -> if (isBlocked) "Unblock" else "Block"
                            InfoConfirmDialog.REPORT -> "Submit"
                            InfoConfirmDialog.SHARE_CONTACT -> "Send Contact"
                        },
                        color = if (activeConfirm == InfoConfirmDialog.SHARE_CONTACT ||
                            (activeConfirm == InfoConfirmDialog.BLOCK && isBlocked)
                        ) colors.brandPrimary else colors.danger
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { activeConfirm = null }) {
                    Text("Cancel", color = colors.textSecondary)
                }
            }
        )
    }

    val isPinned = chatPrefs?.pinned == true
    val isMuted = chatPrefs?.muted == true
    val isArchived = chatPrefs?.archived == true

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
    ) {
        Surface(color = colors.bgSidebar) {
            Column(modifier = Modifier.statusBarsPadding()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(60.dp)
                        .padding(horizontal = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = "Back",
                            tint = colors.textPrimary
                        )
                    }
                    Text(
                        text = "Contact Info",
                        style = MaterialTheme.typography.titleLarge,
                        color = colors.textPrimary
                    )
                }
                HorizontalDivider(color = colors.border)
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            if (errorMsg != null) {
                item { NexoraStatusBanner(message = errorMsg!!, isError = true) }
            }
            if (feedbackMsg != null) {
                item { NexoraStatusBanner(message = feedbackMsg!!, isError = false) }
            }

            // Hero Profile Card
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        NexoraAvatar(
                            name = displayName,
                            photoUrl = peer?.photoUrl,
                            size = 82.dp,
                            online = canShowPresence && peerPresence?.isOnline == true,
                            ringColor = colors.bgPanel
                        )
                        Text(
                            text = displayName,
                            style = MaterialTheme.typography.headlineSmall,
                            color = colors.textPrimary
                        )
                        if (username != null) {
                            Text(
                                text = username,
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.brandPrimary
                            )
                        }
                        Text(
                            text = statusText,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (canShowPresence && peerPresence?.isOnline == true) colors.online else colors.textSecondary
                        )
                    }
                }
            }

            // About / Bio
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text(
                            text = "ABOUT",
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.textSecondary
                        )
                        Text(
                            text = peer?.bio?.ifBlank { null } ?: "Hey there! I am using NEXORA.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textPrimary
                        )
                    }
                }
            }

            // WhatsApp-Inspired Media, Links and Docs Preview
            item {
                MediaLinksDocsPreviewCard(
                    chatId = chatId,
                    clearedAtMillis = chatPrefs?.clearedAtMillis,
                    onOpenGallery = onOpenMediaGallery
                )
            }

            // Chat Settings & Actions
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Column(modifier = Modifier.padding(vertical = 4.dp)) {
                        InfoActionRow(
                            icon = Icons.Outlined.Wallpaper,
                            title = "Chat Wallpaper",
                            subtitle = WallpaperCatalog.resolveLabel(chatPrefs),
                            tint = colors.brandPrimary,
                            onClick = onOpenWallpaper
                        )
                        InfoActionRow(
                            icon = if (isMuted) Icons.Outlined.NotificationsOff else Icons.Outlined.NotificationsActive,
                            title = "Notifications",
                            subtitle = if (isMuted) "Muted for this conversation" else "Enabled for this conversation",
                            tint = if (isMuted) colors.brandPrimary else colors.textSecondary,
                            onClick = { onUpdatePref(null, null, !isMuted) }
                        )
                        InfoActionRow(
                            icon = Icons.Outlined.PushPin,
                            title = if (isPinned) "Unpin Conversation" else "Pin Conversation",
                            subtitle = "Keep at the top of Chats",
                            tint = if (isPinned) colors.brandPrimary else colors.textSecondary,
                            onClick = { onUpdatePref(!isPinned, null, null) }
                        )
                        InfoActionRow(
                            icon = Icons.Outlined.Archive,
                            title = if (isArchived) "Unarchive Conversation" else "Archive Conversation",
                            subtitle = "Move to archived chats",
                            tint = if (isArchived) colors.brandPrimary else colors.textSecondary,
                            onClick = { onUpdatePref(null, !isArchived, null) }
                        )
                        InfoActionRow(
                            icon = Icons.Outlined.Download,
                            title = "Export Chat",
                            subtitle = "Share readable text transcript",
                            tint = colors.textSecondary,
                            onClick = {
                                exportChatMessagesAndroid(
                                    context = context,
                                    chatTitle = displayName,
                                    messages = state.messages,
                                    currentUid = currentUid,
                                    peerNameLookup = { uid -> state.membersByUid[uid]?.displayName ?: displayName }
                                )
                            }
                        )
                        InfoActionRow(
                            icon = Icons.Outlined.Share,
                            title = "Share Contact",
                            subtitle = "Explicitly send contact handle in chat",
                            tint = colors.textSecondary,
                            onClick = { if (!isBlocked) activeConfirm = InfoConfirmDialog.SHARE_CONTACT }
                        )
                    }
                }
            }

            // Destructive & Safety Actions
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Column(modifier = Modifier.padding(vertical = 4.dp)) {
                        InfoActionRow(
                            icon = Icons.Outlined.DeleteOutline,
                            title = "Clear Chat",
                            subtitle = "Clears history only for you",
                            tint = colors.danger,
                            titleColor = colors.danger,
                            onClick = { activeConfirm = InfoConfirmDialog.CLEAR }
                        )
                        if (peerUid != null) {
                            InfoActionRow(
                                icon = Icons.Outlined.Block,
                                title = if (isBlocked) "Unblock $displayName" else "Block $displayName",
                                subtitle = if (isBlocked) "Allow messages again" else "Stop receiving messages",
                                tint = colors.danger,
                                titleColor = colors.danger,
                                onClick = { activeConfirm = InfoConfirmDialog.BLOCK }
                            )
                            InfoActionRow(
                                icon = Icons.Outlined.Flag,
                                title = "Report $displayName",
                                subtitle = "Submit a private safety report",
                                tint = colors.danger,
                                titleColor = colors.danger,
                                onClick = { activeConfirm = InfoConfirmDialog.REPORT }
                            )
                        }
                    }
                }
                Spacer(modifier = Modifier.height(16.dp))
            }
        }
    }
}

@Composable
private fun InfoActionRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    tint: Color,
    titleColor: Color? = null,
    onClick: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = title,
            tint = tint,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(14.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = titleColor ?: colors.textPrimary
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary
            )
        }
    }
}
