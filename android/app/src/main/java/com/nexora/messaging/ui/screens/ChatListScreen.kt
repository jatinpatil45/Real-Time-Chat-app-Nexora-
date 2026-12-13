package com.nexora.messaging.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.GroupAdd
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nexora.messaging.auth.UserProfile
import com.nexora.messaging.chat.ChatListUiState
import com.nexora.messaging.chat.ChatSummary
import com.nexora.messaging.chat.ChatTimeFormatter
import com.nexora.messaging.chat.ComputedPresence
import com.nexora.messaging.chat.UserChatPrefs
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraSearchBar
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.components.NexoraUnreadBadge
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

private enum class ChatFilter(val label: String) {
    ALL("All"),
    UNREAD("Unread"),
    GROUPS("Groups"),
    ARCHIVED("Archived")
}

@Composable
fun ChatListScreen(
    currentUid: String,
    uiState: ChatListUiState,
    onOpenConversation: (String) -> Unit,
    onNewChatClick: () -> Unit,
    onNewGroupClick: () -> Unit,
    onToggleTheme: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf(ChatFilter.ALL) }

    val activeChats = remember(uiState.chats) {
        uiState.chats.filter { it.hasVisibleActivity }
    }

    val archivedCount = remember(activeChats, uiState.chatPrefsById) {
        activeChats.count { uiState.chatPrefsById[it.chatId]?.archived == true }
    }

    val filteredChats = remember(
        activeChats,
        uiState.peersByUid,
        uiState.chatPrefsById,
        query,
        filter,
        currentUid
    ) {
        val q = query.trim().lowercase()
        activeChats.filter { chat ->
            val pref = uiState.chatPrefsById[chat.chatId]
            val isArchived = pref?.archived == true
            val unread = chat.unreadCounts[currentUid] ?: 0

            val filterMatch = when (filter) {
                ChatFilter.ALL -> !isArchived
                ChatFilter.UNREAD -> !isArchived && unread > 0
                ChatFilter.GROUPS -> !isArchived && chat.type == "group"
                ChatFilter.ARCHIVED -> isArchived
            }
            if (!filterMatch) return@filter false
            if (q.isEmpty()) return@filter true

            val peerUid = chat.members.firstOrNull { it != currentUid }.orEmpty()
            val peer = uiState.peersByUid[peerUid]
            val title = (chat.name ?: peer?.displayName ?: peerUid).lowercase()
            title.contains(q) ||
                (peer?.usernameLower ?: "").contains(q) ||
                chat.lastMessage.lowercase().contains(q)
        }
    }

    Scaffold(
        containerColor = colors.bgCanvas,
        floatingActionButton = {
            FloatingActionButton(
                onClick = onNewChatClick,
                containerColor = colors.brandPrimary,
                contentColor = colors.onBrand,
                shape = RoundedCornerShape(16.dp)
            ) {
                Icon(imageVector = Icons.Outlined.Add, contentDescription = "New Chat")
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(innerPadding)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "Messages",
                        style = MaterialTheme.typography.displaySmall,
                        color = colors.textPrimary
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = onNewGroupClick) {
                            Icon(
                                imageVector = Icons.Outlined.GroupAdd,
                                contentDescription = "New Group",
                                tint = colors.brandPrimary
                            )
                        }
                        IconButton(onClick = onToggleTheme) {
                            Icon(
                                imageVector = if (colors.isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                                contentDescription = "Toggle theme",
                                tint = colors.textPrimary
                            )
                        }
                    }
                }

                NexoraSearchBar(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = "Search conversations..."
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    ChatFilter.entries.forEach { tab ->
                        val active = filter == tab
                        val label = if (tab == ChatFilter.ARCHIVED && archivedCount > 0) {
                            "${tab.label} ($archivedCount)"
                        } else {
                            tab.label
                        }
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (active) colors.brandPrimary else colors.bgPanel,
                            border = if (active) null else BorderStroke(1.dp, colors.border),
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .clickable { filter = tab }
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelSmall,
                                color = if (active) colors.onBrand else colors.textSecondary,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
                            )
                        }
                    }
                }

                if (uiState.errorMessage != null) {
                    NexoraStatusBanner(message = uiState.errorMessage, isError = true)
                }
            }

            when {
                uiState.isLoading -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = colors.brandPrimary)
                    }
                }
                filteredChats.isEmpty() -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically)
                    ) {
                        Text(
                            text = when {
                                query.isNotBlank() -> "No matching chats"
                                filter == ChatFilter.ARCHIVED -> "No archived chats"
                                filter == ChatFilter.GROUPS -> "No group chats yet"
                                else -> "No conversations yet"
                            },
                            style = MaterialTheme.typography.titleMedium,
                            color = colors.textPrimary
                        )
                        Text(
                            text = if (filter == ChatFilter.GROUPS) {
                                "Create a group conversation to message multiple people at once."
                            } else {
                                "Search users by username in Contacts or create a new group."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.textSecondary
                        )
                        if (query.isBlank() && filter != ChatFilter.ARCHIVED) {
                            Spacer(modifier = Modifier.height(4.dp))
                            NexoraPrimaryButton(
                                text = if (filter == ChatFilter.GROUPS) "New Group" else "Find Users",
                                onClick = if (filter == ChatFilter.GROUPS) onNewGroupClick else onNewChatClick
                            )
                        }
                    }
                }
                else -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(filteredChats, key = { it.chatId }) { chat ->
                            val isGroup = chat.type == "group"
                            val peerUid = chat.members.firstOrNull { it != currentUid }.orEmpty()
                            ChatRowCard(
                                currentUid = currentUid,
                                chat = chat,
                                peer = if (isGroup) null else uiState.peersByUid[peerUid],
                                peerPresence = if (isGroup) null else uiState.presenceByUid[peerUid],
                                prefs = uiState.chatPrefsById[chat.chatId],
                                onClick = { onOpenConversation(chat.chatId) }
                            )
                        }
                        item { Spacer(modifier = Modifier.height(72.dp)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun ChatRowCard(
    currentUid: String,
    chat: ChatSummary,
    peer: UserProfile?,
    peerPresence: ComputedPresence?,
    prefs: UserChatPrefs?,
    onClick: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val isGroup = chat.type == "group"
    val title = if (isGroup) {
        chat.name?.ifBlank { null } ?: "Group Chat"
    } else {
        chat.name ?: peer?.displayName?.ifBlank { null } ?: "NEXORA User"
    }
    val photoUrl = if (isGroup) chat.photoUrl else peer?.photoUrl
    val isOnline = !isGroup && peerPresence?.isOnline == true
    val isPinned = prefs?.pinned == true
    val isMuted = prefs?.muted == true
    val unread = chat.unreadCounts[currentUid] ?: 0
    val preview = when {
        chat.lastMessage.isBlank() -> "No messages yet"
        chat.lastMessageSenderId == currentUid -> "You: ${chat.lastMessage}"
        else -> chat.lastMessage
    }
    val timeLabel = ChatTimeFormatter.formatChatListTime(chat.lastMessageAtMillis ?: chat.updatedAtMillis)

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        color = colors.bgPanel,
        border = BorderStroke(1.dp, if (isPinned) colors.brandPrimary.copy(alpha = 0.4f) else colors.border)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            NexoraAvatar(
                name = title,
                photoUrl = photoUrl,
                size = 48.dp,
                online = isOnline,
                ringColor = colors.bgPanel
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        if (isGroup) {
                            Icon(
                                imageVector = Icons.Outlined.Group,
                                contentDescription = "Group",
                                tint = colors.brandPrimary,
                                modifier = Modifier.size(15.dp)
                            )
                        }
                        Text(
                            text = title,
                            style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp),
                            color = colors.textPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false)
                        )
                        if (isPinned) {
                            Icon(
                                imageVector = Icons.Outlined.PushPin,
                                contentDescription = "Pinned",
                                tint = colors.brandPrimary,
                                modifier = Modifier.size(14.dp)
                            )
                        }
                        if (isMuted) {
                            Icon(
                                imageVector = Icons.Outlined.NotificationsOff,
                                contentDescription = "Muted",
                                tint = colors.textMuted,
                                modifier = Modifier.size(14.dp)
                            )
                        }
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = timeLabel,
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontWeight = if (unread > 0 && !isMuted) FontWeight.SemiBold else FontWeight.Normal
                        ),
                        color = if (unread > 0 && !isMuted) colors.brandPrimary else colors.textMuted
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = preview,
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontWeight = if (unread > 0) FontWeight.SemiBold else FontWeight.Normal
                        ),
                        color = if (unread > 0) colors.textPrimary else colors.textSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (unread > 0) {
                        Spacer(modifier = Modifier.width(8.dp))
                        NexoraUnreadBadge(count = unread)
                    }
                }
            }
        }
    }
}
