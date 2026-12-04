package com.nexora.messaging.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import com.nexora.messaging.data.PreviewChat
import com.nexora.messaging.data.UiPreviewData
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraSearchBar
import com.nexora.messaging.ui.components.NexoraUnreadBadge
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

private enum class ChatFilter(val label: String) {
    ALL("All"),
    UNREAD("Unread"),
    GROUPS("Groups")
}

@Composable
fun ChatListScreen(
    onOpenConversation: (String) -> Unit,
    onNewChatClick: () -> Unit,
    onToggleTheme: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf(ChatFilter.ALL) }

    val filteredChats = remember(query, filter) {
        val q = query.trim().lowercase()
        UiPreviewData.chats.filter { chat ->
            val filterMatch = when (filter) {
                ChatFilter.ALL -> true
                ChatFilter.UNREAD -> chat.unread > 0
                ChatFilter.GROUPS -> chat.isGroup
            }
            val queryMatch = q.isEmpty() ||
                chat.name.lowercase().contains(q) ||
                chat.lastMessage.lowercase().contains(q)
            filterMatch && queryMatch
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
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text(
                            text = "Messages",
                            style = MaterialTheme.typography.displaySmall,
                            color = colors.textPrimary
                        )
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = colors.brandContainer
                        ) {
                            Text(
                                text = "Preview",
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.brandPrimary,
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                            )
                        }
                    }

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
            }

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(filteredChats, key = { it.id }) { chat ->
                    ChatRowCard(chat = chat, onClick = { onOpenConversation(chat.id) })
                }
                item { Spacer(modifier = Modifier.height(72.dp)) }
            }
        }
    }
}

@Composable
private fun ChatRowCard(
    chat: PreviewChat,
    onClick: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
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
                name = chat.name,
                size = 48.dp,
                online = chat.online,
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
                        text = chat.name,
                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp),
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = chat.time,
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontWeight = if (chat.unread > 0) FontWeight.SemiBold else FontWeight.Normal
                        ),
                        color = if (chat.unread > 0) colors.brandPrimary else colors.textMuted
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = if (chat.typing) "Typing..." else chat.lastMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (chat.typing) colors.online else colors.textSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (chat.unread > 0) {
                        Spacer(modifier = Modifier.width(8.dp))
                        NexoraUnreadBadge(count = chat.unread)
                    }
                }
            }
        }
    }
}
