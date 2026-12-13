package com.nexora.messaging.ui.screens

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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nexora.messaging.chat.ContactsViewModel
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraSearchBar
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

@Composable
fun ContactsScreen(
    currentUid: String,
    onOpenConversation: (chatId: String, peerUid: String) -> Unit,
    contactsViewModel: ContactsViewModel = viewModel()
) {
    val colors = NexoraThemeDefaults.colors
    val state by contactsViewModel.uiState.collectAsState()

    LaunchedEffect(currentUid) {
        if (currentUid.isNotBlank()) {
            contactsViewModel.search(state.query, currentUid)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
            .statusBarsPadding()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Contacts",
                style = MaterialTheme.typography.displaySmall,
                color = colors.textPrimary
            )
            Text(
                text = "Search users by @username to open a private 1:1 chat.",
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary
            )
            NexoraSearchBar(
                value = state.query,
                onValueChange = { q -> contactsViewModel.search(q, currentUid) },
                placeholder = "Search by @username..."
            )
            if (state.errorMessage != null) {
                NexoraStatusBanner(message = state.errorMessage!!, isError = true)
            }
        }

        when {
            state.isSearching -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = colors.brandPrimary)
                }
            }
            state.users.isEmpty() -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(24.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = if (state.query.isBlank()) {
                            "No other registered users yet."
                        } else {
                            "No users found starting with \"${state.query.trim()}\"."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.textSecondary
                    )
                }
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(state.users, key = { it.uid }) { user ->
                        val isOpening = state.openingUid == user.uid
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .clickable(enabled = !isOpening) {
                                    contactsViewModel.openPrivateChat(
                                        currentUid = currentUid,
                                        otherUid = user.uid,
                                        onOpened = onOpenConversation
                                    )
                                },
                            shape = RoundedCornerShape(16.dp),
                            color = colors.bgPanel,
                            border = BorderStroke(1.dp, colors.border)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                NexoraAvatar(
                                    name = user.displayName,
                                    photoUrl = user.photoUrl,
                                    size = 46.dp,
                                    online = false,
                                    ringColor = colors.bgPanel
                                )
                                Spacer(modifier = Modifier.width(12.dp))
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(2.dp)
                                ) {
                                    Text(
                                        text = user.displayName,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = colors.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "@${user.username}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.textSecondary
                                    )
                                    if (user.bio.isNotBlank()) {
                                        Text(
                                            text = user.bio,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = colors.textMuted,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = colors.brandContainer
                                ) {
                                    Text(
                                        text = if (isOpening) "..." else "Message",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = colors.brandPrimary,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
