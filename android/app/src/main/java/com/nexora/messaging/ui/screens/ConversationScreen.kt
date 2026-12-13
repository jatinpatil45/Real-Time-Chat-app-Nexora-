package com.nexora.messaging.ui.screens

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.outlined.Archive
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.AudioFile
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Done
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.VideoFile
import androidx.compose.material.icons.outlined.Wallpaper
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.SubcomposeAsyncImage
import com.nexora.messaging.chat.ChatMessage
import com.nexora.messaging.chat.ChatSummary
import com.nexora.messaging.chat.ChatTimeFormatter
import com.nexora.messaging.chat.ChatWallpaperSurface
import com.nexora.messaging.chat.ConversationViewModel
import com.nexora.messaging.chat.MediaAttachmentData
import com.nexora.messaging.chat.ReplyToData
import com.nexora.messaging.chat.UserChatPrefs
import com.nexora.messaging.chat.WallpaperCatalog
import com.nexora.messaging.firebase.FirebaseEmulatorConfig
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraDangerButton
import com.nexora.messaging.ui.components.NexoraSecondaryButton
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

private enum class ReceiptState { SENDING, SENT, DELIVERED, READ }

private fun computeReceiptState(
    message: ChatMessage,
    chat: ChatSummary?,
    currentUid: String
): ReceiptState {
    val msgMs = message.createdAtMillis ?: return ReceiptState.SENDING
    val others = chat?.members?.filter { it != currentUid }.orEmpty()
    if (others.isEmpty()) return ReceiptState.SENT

    val allRead = others.all { uid -> (chat?.readCursors?.get(uid) ?: 0L) >= msgMs }
    if (allRead) return ReceiptState.READ

    val anyDelivered = others.any { uid -> (chat?.deliveredCursors?.get(uid) ?: 0L) >= msgMs }
    if (anyDelivered) return ReceiptState.DELIVERED

    return ReceiptState.SENT
}

private fun resolveFileNameFromUri(context: Context, uri: Uri): String {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (idx >= 0 && c.moveToFirst()) {
            val name = c.getString(idx)
            if (!name.isNullOrBlank()) return name
        }
    }
    return uri.lastPathSegment?.substringAfterLast('/') ?: "attachment_${System.currentTimeMillis()}"
}

private fun openAttachmentUrl(context: Context, rawUrl: String) {
    val resolved = FirebaseEmulatorConfig.resolveStorageUrl(rawUrl) ?: return
    runCatching {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(resolved)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }
}

@Composable
fun ConversationScreen(
    chatId: String,
    initialPeerUid: String? = null,
    currentUid: String,
    currentUserName: String,
    chatPrefs: UserChatPrefs?,
    blockedUids: Set<String>,
    onUpdatePref: (pinned: Boolean?, archived: Boolean?, muted: Boolean?) -> Unit,
    onOpenChatInfo: (String) -> Unit,
    onOpenGroupInfo: (String) -> Unit,
    onOpenWallpaper: (String) -> Unit,
    onOpenMediaGallery: (String) -> Unit,
    onClearChat: (onDone: (Result<Unit>) -> Unit) -> Unit,
    onReportUser: (reportedUid: String, reason: String, onDone: (Result<Unit>) -> Unit) -> Unit,
    onBack: () -> Unit,
    conversationViewModel: ConversationViewModel = viewModel(key = "conv_$chatId")
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current
    val state by conversationViewModel.uiState.collectAsState()
    val listState = rememberLazyListState()

    var draft by rememberSaveable(chatId) { mutableStateOf("") }
    var replyingTo by remember { mutableStateOf<ReplyToData?>(null) }
    var editingMsg by remember { mutableStateOf<ChatMessage?>(null) }
    var showOverflowMenu by remember { mutableStateOf(false) }
    var searchOpen by rememberSaveable(chatId) { mutableStateOf(false) }
    var searchQuery by rememberSaveable(chatId) { mutableStateOf("") }
    var confirmAction by remember { mutableStateOf<String?>(null) }
    var reportReason by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }
    var localNotice by remember { mutableStateOf<String?>(null) }
    var lastScrolledMessageId by rememberSaveable(chatId) { mutableStateOf<String?>(null) }

    LaunchedEffect(chatId, currentUid, initialPeerUid) {
        conversationViewModel.bind(
            chatId = chatId,
            currentUid = currentUid,
            readOnly = false,
            initialPeerUid = initialPeerUid
        )
    }

    DisposableEffect(chatId, currentUid) {
        com.nexora.messaging.firebase.ActiveChatTracker.currentChatId = chatId
        onDispose {
            if (com.nexora.messaging.firebase.ActiveChatTracker.currentChatId == chatId) {
                com.nexora.messaging.firebase.ActiveChatTracker.currentChatId = null
            }
            conversationViewModel.clearTyping(currentUid, currentUserName)
        }
    }

    // Filter messages by per-user clearedAtMillis & optional search query
    val clearedAtMs = chatPrefs?.clearedAtMillis
    val visibleMessages = remember(state.messages, clearedAtMs, searchOpen, searchQuery) {
        val afterClear = if (clearedAtMs == null) {
            state.messages
        } else {
            state.messages.filter { (it.createdAtMillis ?: Long.MAX_VALUE) > clearedAtMs }
        }
        val q = searchQuery.trim()
        if (searchOpen && q.isNotEmpty()) {
            afterClear.filter {
                !it.deleted && (
                    it.text.contains(q, ignoreCase = true) ||
                        it.media?.fileName?.contains(q, ignoreCase = true) == true
                    )
            }
        } else {
            afterClear
        }
    }

    // Preserve exact scroll position when returning from Profile/Wallpaper/Media screens;
    // only auto-scroll when a genuinely NEW message arrives.
    val lastMsgId = visibleMessages.lastOrNull()?.messageId
    LaunchedEffect(lastMsgId) {
        if (lastMsgId != null && lastMsgId != lastScrolledMessageId && visibleMessages.isNotEmpty()) {
            listState.animateScrollToItem(visibleMessages.size)
            lastScrolledMessageId = lastMsgId
        }
    }

    val attachmentPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            val resolver = context.contentResolver
            val fileName = resolveFileNameFromUri(context, uri)
            val mimeType = resolver.getType(uri)
            val bytes = runCatching { resolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
            if (bytes != null && bytes.isNotEmpty()) {
                localError = null
                conversationViewModel.sendMedia(
                    currentUid = currentUid,
                    fileName = fileName,
                    mimeType = mimeType,
                    bytes = bytes,
                    caption = draft,
                    replyTo = replyingTo,
                    onSent = {
                        draft = ""
                        replyingTo = null
                    }
                )
            } else {
                localError = "Unable to read the selected file."
            }
        }
    }

    val chat = state.chat
    val isGroup = chat?.type == "group"
    val peerUid = if (!isGroup) chat?.members?.firstOrNull { it != currentUid } else null
    val peerPresence = peerUid?.let { state.presenceByUid[it] }
    val isPeerBlocked = peerUid != null && blockedUids.contains(peerUid)

    val title = if (isGroup) {
        chat?.name?.ifBlank { null } ?: "Group Chat"
    } else {
        chat?.name ?: state.peer?.displayName?.ifBlank { null } ?: "NEXORA User"
    }
    val headerPhotoUrl = if (isGroup) chat?.photoUrl else state.peer?.photoUrl
    val onlineCount = if (isGroup) {
        chat?.members?.count { it == currentUid || state.presenceByUid[it]?.isOnline == true } ?: 1
    } else {
        0
    }

    val peerCanShowPresence = !isGroup && !isPeerBlocked &&
        (state.peer?.lastSeenVisibility ?: "everyone") != "nobody"

    val subtitleText: String
    val subtitleColor: Color
    when {
        state.typingNames.isNotEmpty() -> {
            subtitleText = if (state.typingNames.size == 1) {
                "${state.typingNames.first()} is typing..."
            } else {
                "${state.typingNames.joinToString(", ")} are typing..."
            }
            subtitleColor = colors.brandPrimary
        }
        isGroup -> {
            subtitleText = "${chat?.members?.size ?: 0} members · $onlineCount online"
            subtitleColor = colors.textSecondary
        }
        isPeerBlocked -> {
            subtitleText = "Blocked"
            subtitleColor = colors.danger
        }
        !peerCanShowPresence -> {
            subtitleText = "Tap for contact info"
            subtitleColor = colors.textSecondary
        }
        peerPresence?.isOnline == true -> {
            subtitleText = "Online"
            subtitleColor = colors.online
        }
        else -> {
            subtitleText = ChatTimeFormatter.formatLastSeen(
                peerPresence?.lastSeenMillis ?: state.peer?.lastSeenMillis
            )
            subtitleColor = colors.textSecondary
        }
    }

    val isPinned = chatPrefs?.pinned == true
    val isMuted = chatPrefs?.muted == true
    val isArchived = chatPrefs?.archived == true

    if (confirmAction != null) {
        AlertDialog(
            onDismissRequest = { confirmAction = null },
            containerColor = colors.bgPanel,
            title = {
                Text(
                    text = when (confirmAction) {
                        "clear" -> "Clear this chat?"
                        "block" -> if (isPeerBlocked) "Unblock $title?" else "Block $title?"
                        else -> "Report $title"
                    },
                    color = colors.textPrimary
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = when (confirmAction) {
                            "clear" -> "Messages before now will be hidden only for your account across devices."
                            "block" -> if (isPeerBlocked) "Allow $title to message you again." else "Blocked contacts cannot send you messages."
                            else -> "Submit a private safety report for moderation review."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textSecondary
                    )
                    if (confirmAction == "report") {
                        OutlinedTextField(
                            value = reportReason,
                            onValueChange = { reportReason = it.take(500) },
                            placeholder = { Text("Describe spam, abuse, or issue (min 3 chars)...") },
                            modifier = Modifier.fillMaxWidth(),
                            minLines = 2
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = confirmAction != "report" || reportReason.trim().length >= 3,
                    onClick = {
                        when (confirmAction) {
                            "clear" -> onClearChat { res ->
                                res.onSuccess { localNotice = "Chat cleared for your account." }
                                    .onFailure { localError = it.localizedMessage }
                            }
                            "block" -> if (peerUid != null) {
                                if (isPeerBlocked) {
                                    conversationViewModel.unblockUser(currentUid, peerUid)
                                } else {
                                    conversationViewModel.blockUser(currentUid, peerUid)
                                }
                            }
                            "report" -> if (peerUid != null) {
                                val reason = reportReason.trim()
                                onReportUser(peerUid, reason) { res ->
                                    res.onSuccess {
                                        reportReason = ""
                                        localNotice = "Report submitted privately."
                                    }.onFailure { localError = it.localizedMessage }
                                }
                            }
                        }
                        confirmAction = null
                    }
                ) {
                    Text(
                        text = when (confirmAction) {
                            "clear" -> "Clear"
                            "block" -> if (isPeerBlocked) "Unblock" else "Block"
                            else -> "Submit"
                        },
                        color = if (confirmAction == "block" && isPeerBlocked) colors.brandPrimary else colors.danger
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmAction = null }) {
                    Text("Cancel", color = colors.textSecondary)
                }
            }
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
            .imePadding()
    ) {
        // Header with Live Presence, Typing, Pin/Mute/Archive & Info Controls
        Surface(color = colors.bgSidebar) {
            Column(modifier = Modifier.statusBarsPadding()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(64.dp)
                        .padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = "Back",
                            tint = colors.textPrimary
                        )
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable {
                                // Strictly read-only navigation to dedicated Profile / Group Info route
                                if (isGroup) onOpenGroupInfo(chatId) else onOpenChatInfo(chatId)
                            }
                            .padding(vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        NexoraAvatar(
                            name = title,
                            photoUrl = headerPhotoUrl,
                            size = 38.dp,
                            online = peerCanShowPresence && peerPresence?.isOnline == true,
                            ringColor = colors.bgSidebar
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = title,
                                style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp),
                                color = colors.textPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = subtitleText,
                                style = MaterialTheme.typography.bodySmall,
                                color = subtitleColor,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }

                    IconButton(
                        onClick = { searchOpen = !searchOpen },
                        modifier = Modifier.size(36.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Search,
                            contentDescription = "Search messages",
                            tint = if (searchOpen) colors.brandPrimary else colors.textSecondary,
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    Box {
                        IconButton(
                            onClick = { showOverflowMenu = true },
                            modifier = Modifier.size(36.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.MoreVert,
                                contentDescription = "More chat options",
                                tint = colors.textPrimary,
                                modifier = Modifier.size(20.dp)
                            )
                        }

                        DropdownMenu(
                            expanded = showOverflowMenu,
                            onDismissRequest = { showOverflowMenu = false }
                        ) {
                            DropdownMenuItem(
                                text = { Text(if (isGroup) "Group Info" else "Contact Info") },
                                leadingIcon = { Icon(Icons.Outlined.Info, contentDescription = null) },
                                onClick = {
                                    showOverflowMenu = false
                                    if (isGroup) onOpenGroupInfo(chatId) else onOpenChatInfo(chatId)
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Chat Wallpaper") },
                                leadingIcon = { Icon(Icons.Outlined.Wallpaper, contentDescription = null) },
                                onClick = {
                                    showOverflowMenu = false
                                    onOpenWallpaper(chatId)
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Media, Links and Docs") },
                                leadingIcon = { Icon(Icons.Outlined.PhotoLibrary, contentDescription = null) },
                                onClick = {
                                    showOverflowMenu = false
                                    onOpenMediaGallery(chatId)
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Search Messages") },
                                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                                onClick = {
                                    showOverflowMenu = false
                                    searchOpen = true
                                }
                            )
                            HorizontalDivider()
                            DropdownMenuItem(
                                text = { Text(if (isMuted) "Unmute Notifications" else "Mute Notifications") },
                                leadingIcon = {
                                    Icon(
                                        if (isMuted) Icons.Outlined.NotificationsActive else Icons.Outlined.NotificationsOff,
                                        contentDescription = null
                                    )
                                },
                                onClick = {
                                    showOverflowMenu = false
                                    onUpdatePref(null, null, !isMuted)
                                }
                            )
                            DropdownMenuItem(
                                text = { Text(if (isPinned) "Unpin Chat" else "Pin Chat") },
                                leadingIcon = { Icon(Icons.Outlined.PushPin, contentDescription = null) },
                                onClick = {
                                    showOverflowMenu = false
                                    onUpdatePref(!isPinned, null, null)
                                }
                            )
                            DropdownMenuItem(
                                text = { Text(if (isArchived) "Unarchive Chat" else "Archive Chat") },
                                leadingIcon = { Icon(Icons.Outlined.Archive, contentDescription = null) },
                                onClick = {
                                    showOverflowMenu = false
                                    onUpdatePref(null, !isArchived, null)
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Export Chat") },
                                leadingIcon = { Icon(Icons.Outlined.Download, contentDescription = null) },
                                onClick = {
                                    showOverflowMenu = false
                                    exportChatMessagesAndroid(
                                        context = context,
                                        chatTitle = title,
                                        messages = visibleMessages,
                                        currentUid = currentUid,
                                        peerNameLookup = { uid -> state.membersByUid[uid]?.displayName ?: title }
                                    )
                                }
                            )
                            HorizontalDivider()
                            DropdownMenuItem(
                                text = { Text("Clear Chat", color = colors.danger) },
                                leadingIcon = {
                                    Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = colors.danger)
                                },
                                onClick = {
                                    showOverflowMenu = false
                                    confirmAction = "clear"
                                }
                            )
                            if (!isGroup && peerUid != null) {
                                DropdownMenuItem(
                                    text = {
                                        Text(
                                            if (isPeerBlocked) "Unblock User" else "Block User",
                                            color = colors.danger
                                        )
                                    },
                                    leadingIcon = {
                                        Icon(Icons.Outlined.Block, contentDescription = null, tint = colors.danger)
                                    },
                                    onClick = {
                                        showOverflowMenu = false
                                        confirmAction = "block"
                                    }
                                )
                                DropdownMenuItem(
                                    text = { Text("Report User", color = colors.danger) },
                                    leadingIcon = {
                                        Icon(Icons.Outlined.Flag, contentDescription = null, tint = colors.danger)
                                    },
                                    onClick = {
                                        showOverflowMenu = false
                                        confirmAction = "report"
                                    }
                                )
                            }
                        }
                    }
                }
                if (searchOpen) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(colors.bgPanel)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Search,
                            contentDescription = null,
                            tint = colors.textSecondary,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        BasicTextField(
                            value = searchQuery,
                            onValueChange = { searchQuery = it },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyMedium.copy(color = colors.textPrimary),
                            cursorBrush = SolidColor(colors.brandPrimary),
                            modifier = Modifier.weight(1f),
                            decorationBox = { inner ->
                                if (searchQuery.isEmpty()) {
                                    Text(
                                        text = "Search in conversation...",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = colors.textMuted
                                    )
                                }
                                inner()
                            }
                        )
                        IconButton(
                            onClick = {
                                searchOpen = false
                                searchQuery = ""
                            },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Close search",
                                tint = colors.textSecondary,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
                HorizontalDivider(color = colors.border)
            }
        }

        // Scrollable Message History with Per-User Per-Chat Wallpaper Background
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
        ) {
            ChatWallpaperSurface(
                wallpaperType = chatPrefs?.wallpaperType ?: "default",
                wallpaperColor = chatPrefs?.wallpaperColor,
                wallpaperImageUrl = chatPrefs?.wallpaperImageUrl,
                modifier = Modifier.fillMaxSize()
            )

            if (state.isLoading) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator(color = colors.brandPrimary)
                }
            } else {
                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    item(key = "pagination_header") {
                        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            when {
                                state.hasMore && clearedAtMs == null -> {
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
                                visibleMessages.isNotEmpty() -> {
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = colors.brandContainer
                                    ) {
                                        Text(
                                            text = if (searchOpen && searchQuery.isNotBlank()) {
                                                "${visibleMessages.size} matching messages"
                                            } else {
                                                "Beginning of conversation"
                                            },
                                            style = MaterialTheme.typography.labelSmall,
                                            color = colors.brandPrimary,
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp)
                                        )
                                    }
                                }
                                else -> {
                                    Surface(
                                        shape = RoundedCornerShape(14.dp),
                                        color = colors.bgPanel.copy(alpha = 0.85f)
                                    ) {
                                        Text(
                                            text = if (clearedAtMs != null) "Chat cleared" else "Say hello to $title!",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = colors.textSecondary,
                                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }

                    items(visibleMessages, key = { it.messageId }) { msg ->
                        val isMe = msg.senderId == currentUid
                        val senderProfile = state.membersByUid[msg.senderId]
                        val senderName = when {
                            isMe -> "You"
                            senderProfile?.displayName?.isNotBlank() == true -> senderProfile.displayName
                            !isGroup -> title
                            else -> msg.senderId.take(8)
                        }
                        val receipt = if (isMe && !msg.deleted) {
                            computeReceiptState(msg, chat, currentUid)
                        } else null

                        MessageBubbleRow(
                            message = msg,
                            isMe = isMe,
                            senderName = senderName,
                            receiptState = receipt,
                            onOpenMedia = { url -> openAttachmentUrl(context, url) },
                            onReply = {
                                if (!msg.deleted) {
                                    editingMsg = null
                                    val snippet = msg.text.ifBlank { msg.media?.fileName ?: "[Media]" }
                                    replyingTo = ReplyToData(
                                        messageId = msg.messageId,
                                        senderId = msg.senderId,
                                        senderName = if (isMe) currentUserName else senderName,
                                        text = snippet.take(140)
                                    )
                                }
                            },
                            onEdit = {
                                if (!msg.deleted && isMe && msg.type == "text") {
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

                    if (state.typingNames.isNotEmpty()) {
                        item(key = "typing_pill") {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = colors.bubbleIncoming,
                                border = BorderStroke(1.dp, colors.border)
                            ) {
                                Text(
                                    text = subtitleText,
                                    style = MaterialTheme.typography.bodySmall.copy(fontStyle = FontStyle.Italic),
                                    color = colors.brandPrimary,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                                )
                            }
                        }
                    }
                }
            }
        }

        // Composer / Upload Progress / Blocked Banner Area
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.bgCanvas)
                .navigationBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            val errBanner = localError ?: state.errorMessage
            if (errBanner != null) {
                NexoraStatusBanner(message = errBanner, isError = true)
            }
            if (state.actionMessage != null) {
                NexoraStatusBanner(message = state.actionMessage!!, isError = false)
            }
            if (localNotice != null) {
                NexoraStatusBanner(message = localNotice!!, isError = false)
            }

            if (state.uploadProgress != null) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text(
                            text = "Uploading attachment to Firebase Storage... ${state.uploadProgress}%",
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.brandPrimary
                        )
                        LinearProgressIndicator(
                            progress = { (state.uploadProgress ?: 0) / 100f },
                            modifier = Modifier.fillMaxWidth(),
                            color = colors.brandPrimary
                        )
                    }
                }
            }

            if (isPeerBlocked && peerUid != null) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    color = colors.danger.copy(alpha = 0.12f),
                    border = BorderStroke(1.dp, colors.danger.copy(alpha = 0.35f))
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Block,
                                contentDescription = null,
                                tint = colors.danger,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = "You blocked this user. Unblock to send messages.",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.danger
                            )
                        }
                        TextButton(onClick = { conversationViewModel.unblockUser(currentUid, peerUid) }) {
                            Text(text = "Unblock", color = colors.brandPrimary)
                        }
                    }
                }
            } else {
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
                        .padding(start = 6.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (editingMsg == null) {
                        IconButton(
                            onClick = { attachmentPicker.launch(arrayOf("*/*")) },
                            enabled = !state.isSending,
                            modifier = Modifier.size(36.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.AttachFile,
                                contentDescription = "Attach file",
                                tint = colors.textSecondary,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    } else {
                        Spacer(modifier = Modifier.width(10.dp))
                    }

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
                            onValueChange = { next ->
                                draft = next
                                if (editingMsg == null) {
                                    conversationViewModel.onDraftChanged(currentUid, currentUserName, next)
                                }
                            },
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
                            localError = null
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
}

@Composable
private fun MessageBubbleRow(
    message: ChatMessage,
    isMe: Boolean,
    senderName: String,
    receiptState: ReceiptState?,
    onOpenMedia: (String) -> Unit,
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
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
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
                    if (message.media != null) {
                        MediaAttachmentBlock(
                            kind = message.type,
                            media = message.media,
                            isMe = isMe,
                            onOpen = { onOpenMedia(message.media.url) }
                        )
                    }
                    if (message.text.isNotBlank()) {
                        Text(
                            text = message.text,
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (isMe) colors.bubbleOutgoingText else colors.bubbleIncomingText
                        )
                    }
                }
            }
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.padding(horizontal = 4.dp)
        ) {
            val timeStr = ChatTimeFormatter.formatMessageTime(message.createdAtMillis)
            val editedSuffix = if (message.editedAtMillis != null && !message.deleted) " · edited" else ""
            Text(
                text = "$timeStr$editedSuffix",
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp),
                color = colors.textMuted
            )

            if (receiptState != null) {
                val (icon, tint, label) = when (receiptState) {
                    ReceiptState.SENDING -> Triple(Icons.Outlined.Schedule, colors.textMuted, "Sending")
                    ReceiptState.SENT -> Triple(Icons.Outlined.Done, colors.textMuted, "Sent")
                    ReceiptState.DELIVERED -> Triple(Icons.Outlined.DoneAll, colors.textMuted, "Delivered")
                    ReceiptState.READ -> Triple(Icons.Outlined.DoneAll, colors.brandPrimary, "Read")
                }
                Icon(
                    imageVector = icon,
                    contentDescription = label,
                    tint = tint,
                    modifier = Modifier.size(14.dp)
                )
            }

            if (!message.deleted) {
                Text(
                    text = "Reply",
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.textSecondary,
                    modifier = Modifier.clickable(onClick = onReply)
                )
                if (isMe && message.type == "text") {
                    Text(
                        text = "Edit",
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.textSecondary,
                        modifier = Modifier.clickable(onClick = onEdit)
                    )
                }
                if (isMe) {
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

@Composable
private fun MediaAttachmentBlock(
    kind: String,
    media: MediaAttachmentData,
    isMe: Boolean,
    onOpen: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val resolvedUrl = FirebaseEmulatorConfig.resolveStorageUrl(media.url) ?: media.url

    if (kind == "image") {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            SubcomposeAsyncImage(
                model = resolvedUrl,
                contentDescription = media.fileName,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(190.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(onClick = onOpen),
                loading = {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(colors.bgElevated),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(
                            color = colors.brandPrimary,
                            modifier = Modifier.size(22.dp)
                        )
                    }
                }
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onOpen),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "${media.fileName} · ${ChatTimeFormatter.formatFileSize(media.sizeBytes)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (isMe) Color.White.copy(alpha = 0.85f) else colors.textSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Icon(
                    imageVector = Icons.Outlined.Download,
                    contentDescription = "Download image",
                    tint = if (isMe) Color.White else colors.brandPrimary,
                    modifier = Modifier.size(16.dp)
                )
            }
        }
    } else {
        val icon = when (kind) {
            "video" -> Icons.Outlined.VideoFile
            "audio" -> Icons.Outlined.AudioFile
            else -> Icons.Outlined.Description
        }
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = if (isMe) Color.Black.copy(alpha = 0.16f) else colors.bgElevated,
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .clickable(onClick = onOpen)
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = kind,
                    tint = if (isMe) Color.White else colors.brandPrimary,
                    modifier = Modifier.size(24.dp)
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = media.fileName,
                        style = MaterialTheme.typography.labelLarge,
                        color = if (isMe) Color.White else colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${kind.replaceFirstChar { it.uppercase() }} · ${ChatTimeFormatter.formatFileSize(media.sizeBytes)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = if (isMe) Color.White.copy(alpha = 0.8f) else colors.textSecondary
                    )
                }
                Icon(
                    imageVector = Icons.Outlined.Download,
                    contentDescription = "Download attachment",
                    tint = if (isMe) Color.White else colors.brandPrimary,
                    modifier = Modifier.size(18.dp)
                )
            }
        }
    }
}
