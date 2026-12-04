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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.unit.dp
import com.nexora.messaging.data.UiPreviewData
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraPhaseBanner
import com.nexora.messaging.ui.components.NexoraSearchBar
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

@Composable
fun ContactsScreen(
    onOpenConversation: (String) -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    var query by remember { mutableStateOf("") }
    var onlineOnly by remember { mutableStateOf(false) }

    val contacts = remember(query, onlineOnly) {
        val q = query.trim().lowercase()
        UiPreviewData.chats.filter { !it.isGroup }.filter { c ->
            (!onlineOnly || c.online) && (
                q.isEmpty() ||
                    c.name.lowercase().contains(q) ||
                    c.handle.lowercase().contains(q) ||
                    c.role.lowercase().contains(q)
                )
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
            NexoraPhaseBanner(
                message = "Phase 1 UI preview contacts. Live @username discovery connects to Cloud Firestore in Phase 2."
            )
            NexoraSearchBar(
                value = query,
                onValueChange = { query = it },
                placeholder = "Search contacts..."
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(false to "All Contacts", true to "Online Only").forEach { (flag, label) ->
                    val active = onlineOnly == flag
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (active) colors.brandPrimary else colors.bgPanel,
                        border = if (active) null else BorderStroke(1.dp, colors.border),
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .clickable { onlineOnly = flag }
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
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(contacts, key = { it.id }) { contact ->
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .clickable { onOpenConversation(contact.id) },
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
                            name = contact.name,
                            size = 46.dp,
                            online = contact.online,
                            ringColor = colors.bgPanel
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = contact.name,
                                style = MaterialTheme.typography.titleMedium,
                                color = colors.textPrimary
                            )
                            Text(
                                text = "${contact.handle} · ${contact.role}",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.textSecondary
                            )
                        }
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (contact.online) colors.online.copy(alpha = 0.14f) else colors.brandContainer
                        ) {
                            Text(
                                text = if (contact.online) "Online" else "Away",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (contact.online) colors.online else colors.brandPrimary,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}
