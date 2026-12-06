package com.nexora.messaging.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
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
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraSearchBar
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.components.NexoraUnreadBadge
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

private enum class ChatFilter(val label: String) {
    ALL("All"),
    UNREAD("Unread")
}

@Composable
fun ChatListScreen(
    currentUid: String,
    uiState: ChatListUiState,
    onOpenConversation: (String) -> Unit,
    onNewChatClick: () -> Unit,
    onToggleTheme: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf(ChatFilter.ALL) }

    val filteredChats = remember(uiState.chats, uiState.peersByUid, query, filter, currentUid) {
        val q = query.trim().lowercase()
        uiState.chats.filter { chat ->
            val unread = chat.unreadCounts[currentUid] ?: 0
            val filterMatch = when (filter) {
                ChatFilter.ALL -> true
                ChatFilter.UNREAD -> unread > 0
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
                verticalArrangement = Arrangement.spacedBy(14.dp)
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
                    IconButton(onClick = onToggleTheme) {
                        Icon(
                            imageVector = if (colors.isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                            contentDescription = "Toggle theme",
                            tint = colors.textPrimary
                        )
                    }
                }

                NexoraSearchBar(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = "Search conversations..."
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ChatFilter.entries.forEach { tab ->
                        val active = filter == tab
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (active) colors.brandPrimary else colors.bgPanel,
                            border = if (active) null else BorderStroke(1.dp, colors.border),
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .clickable { filter = tab }
                        ) {
                            Text(
                                text = tab.label,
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
                            text = if (query.isBlank()) "No conversations yet" else "No matching chats",
                            style = MaterialTheme.typography.titleMedium,
                            color = colors.textPrimary
                        )
                        Text(
                            text = "Search users by username in Contacts to start a live chat.",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.textSecondary
                        )
                        if (query.isBlank()) {
                            Spacer(modifier = Modifier.height(4.dp))
                            NexoraPrimaryButton(text = "Find Users", onClick = onNewChatClick)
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
                            val peerUid = chat.members.firstOrNull { it != currentUid }.orEmpty()
                            ChatRowCard(
                                currentUid = currentUid,
                                chat = chat,
                                peer = uiState.peersByUid[peerUid],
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
    onClick: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val title = chat.name ?: peer?.displayName?.ifBlank { null } ?: "NEXORA User"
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
        border = BorderStroke(1.dp, colors.border)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            NexoraAvatar(
                name = title,
                photoUrl = peer?.photoUrl,
                size = 48.dp,
                online = false,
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
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp),
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = timeLabel,
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontWeight = if (unread > 0) FontWeight.SemiBold else FontWeight.Normal
                        ),
                        color = if (unread > 0) colors.brandPrimary else colors.textMuted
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
