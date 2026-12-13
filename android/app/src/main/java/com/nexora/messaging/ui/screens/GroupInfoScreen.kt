package com.nexora.messaging.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Archive
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Wallpaper
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nexora.messaging.auth.UserProfile
import com.nexora.messaging.chat.ConversationViewModel
import com.nexora.messaging.chat.UserChatPrefs
import com.nexora.messaging.chat.WallpaperCatalog
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraDangerButton
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraSearchBar
import com.nexora.messaging.ui.components.NexoraSecondaryButton
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.components.NexoraTextField
import com.nexora.messaging.ui.theme.NexoraThemeDefaults
import kotlinx.coroutines.launch

@Composable
fun GroupInfoScreen(
    chatId: String,
    currentUid: String,
    chatPrefs: UserChatPrefs?,
    onUpdatePref: (pinned: Boolean?, archived: Boolean?, muted: Boolean?) -> Unit,
    onOpenWallpaper: () -> Unit,
    onOpenMediaGallery: () -> Unit,
    onClearChat: (onDone: (Result<Unit>) -> Unit) -> Unit,
    onBack: () -> Unit,
    onLeftGroup: () -> Unit,
    conversationViewModel: ConversationViewModel = viewModel(key = "group_info_$chatId")
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val state by conversationViewModel.uiState.collectAsState()

    // Strictly read-only binding so viewing Group Info never alters unread counts or read cursors
    LaunchedEffect(chatId, currentUid) {
        conversationViewModel.bind(chatId, currentUid, readOnly = true)
    }

    val chat = state.chat
    val isAdmin = chat?.adminIds?.contains(currentUid) == true
    var editName by remember(chat?.name) { mutableStateOf(chat?.name.orEmpty()) }
    var editDesc by remember(chat?.description) { mutableStateOf(chat?.description.orEmpty()) }
    var addMemberQuery by remember { mutableStateOf("") }
    var searchResults by remember { mutableStateOf<List<UserProfile>>(emptyList()) }
    var showAddPanel by remember { mutableStateOf(false) }
    var confirmAction by remember { mutableStateOf<String?>(null) }
    var localBanner by remember { mutableStateOf<String?>(null) }

    val avatarPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null && chat != null) {
            val resolver = context.contentResolver
            val mime = resolver.getType(uri) ?: "image/jpeg"
            val bytes = runCatching { resolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
            if (bytes != null && bytes.isNotEmpty()) {
                conversationViewModel.updateGroupDetails(
                    name = editName.ifBlank { chat.name ?: "Group" },
                    description = editDesc,
                    avatarBytes = bytes,
                    avatarMimeType = mime
                )
            }
        }
    }

    if (confirmAction != null) {
        AlertDialog(
            onDismissRequest = { confirmAction = null },
            containerColor = colors.bgPanel,
            title = {
                Text(
                    text = if (confirmAction == "clear") "Clear this group chat?" else "Leave group?",
                    color = colors.textPrimary
                )
            },
            text = {
                Text(
                    text = if (confirmAction == "clear") {
                        "Messages before now will be hidden only for your account."
                    } else {
                        "You will stop receiving messages from ${chat?.name ?: "this group"}."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textSecondary
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val action = confirmAction
                        confirmAction = null
                        if (action == "clear") {
                            onClearChat { res ->
                                res.onSuccess { localBanner = "Chat history cleared for your account." }
                            }
                        } else if (action == "leave") {
                            conversationViewModel.leaveGroup(currentUid, onLeft = onLeftGroup)
                        }
                    }
                ) {
                    Text(
                        text = if (confirmAction == "clear") "Clear" else "Leave",
                        color = colors.danger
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
    ) {
        Surface(color = colors.bgSidebar) {
            Column(modifier = Modifier.statusBarsPadding()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(60.dp)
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
                    Text(
                        text = "Group Info",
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
            if (state.errorMessage != null) {
                item { NexoraStatusBanner(message = state.errorMessage!!, isError = true) }
            }
            if (state.actionMessage != null) {
                item { NexoraStatusBanner(message = state.actionMessage!!, isError = false) }
            }
            if (localBanner != null) {
                item { NexoraStatusBanner(message = localBanner!!, isError = false) }
            }

            // Hero & Edit card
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
                            .padding(18.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        NexoraAvatar(
                            name = chat?.name ?: "Group",
                            photoUrl = chat?.photoUrl,
                            size = 76.dp,
                            online = false,
                            ringColor = colors.bgPanel
                        )
                        Text(
                            text = chat?.name ?: "Group",
                            style = MaterialTheme.typography.headlineSmall,
                            color = colors.textPrimary
                        )
                        Text(
                            text = "${chat?.members?.size ?: 0} members · ${chat?.adminIds?.size ?: 0} admins",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.textSecondary
                        )

                        if (state.uploadProgress != null) {
                            LinearProgressIndicator(
                                progress = { (state.uploadProgress ?: 0) / 100f },
                                modifier = Modifier.fillMaxWidth(),
                                color = colors.brandPrimary
                            )
                            Text(
                                text = "Uploading group photo... ${state.uploadProgress}%",
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.brandPrimary
                            )
                        }

                        if (isAdmin) {
                            NexoraSecondaryButton(
                                text = "Change Group Photo",
                                enabled = !state.isSending,
                                onClick = { avatarPicker.launch("image/*") }
                            )
                            NexoraTextField(
                                label = "Group Name",
                                value = editName,
                                onValueChange = { editName = it },
                                placeholder = "Group name",
                                leadingIcon = Icons.Outlined.Group
                            )
                            NexoraTextField(
                                label = "Description",
                                value = editDesc,
                                onValueChange = { editDesc = it },
                                placeholder = "Add group description..."
                            )
                            NexoraPrimaryButton(
                                text = if (state.isSending) "Saving..." else "Save Group Info",
                                enabled = !state.isSending,
                                modifier = Modifier.fillMaxWidth(),
                                onClick = {
                                    conversationViewModel.updateGroupDetails(editName, editDesc)
                                }
                            )
                        } else if (!chat?.description.isNullOrBlank()) {
                            Text(
                                text = chat!!.description,
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.textSecondary
                            )
                        }
                    }
                }
            }

            // Per-user Chat Preferences (Pin / Mute / Archive)
            item {
                val pinned = chatPrefs?.pinned == true
                val muted = chatPrefs?.muted == true
                val archived = chatPrefs?.archived == true

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    PrefActionChip(
                        label = if (pinned) "Unpin" else "Pin",
                        active = pinned,
                        icon = Icons.Outlined.PushPin,
                        modifier = Modifier.weight(1f),
                        onClick = { onUpdatePref(!pinned, null, null) }
                    )
                    PrefActionChip(
                        label = if (muted) "Unmute" else "Mute",
                        active = muted,
                        icon = if (muted) Icons.Outlined.NotificationsOff else Icons.Outlined.NotificationsActive,
                        modifier = Modifier.weight(1f),
                        onClick = { onUpdatePref(null, null, !muted) }
                    )
                    PrefActionChip(
                        label = if (archived) "Unarchive" else "Archive",
                        active = archived,
                        icon = Icons.Outlined.Archive,
                        modifier = Modifier.weight(1f),
                        onClick = { onUpdatePref(null, !archived, null) }
                    )
                }
            }

            // WhatsApp-Inspired Media, Links & Docs Preview
            item {
                MediaLinksDocsPreviewCard(
                    chatId = chatId,
                    clearedAtMillis = chatPrefs?.clearedAtMillis,
                    onOpenGallery = onOpenMediaGallery
                )
            }

            // Wallpaper, Export & Clear Chat Controls
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Column(modifier = Modifier.padding(vertical = 4.dp)) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(onClick = onOpenWallpaper)
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Outlined.Wallpaper, contentDescription = null, tint = colors.brandPrimary, modifier = Modifier.size(20.dp))
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Chat Wallpaper", style = MaterialTheme.typography.titleSmall, color = colors.textPrimary)
                                Text(WallpaperCatalog.resolveLabel(chatPrefs), style = MaterialTheme.typography.bodySmall, color = colors.textSecondary)
                            }
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    exportChatMessagesAndroid(
                                        context = context,
                                        chatTitle = chat?.name ?: "Group Chat",
                                        messages = state.messages,
                                        currentUid = currentUid,
                                        peerNameLookup = { uid -> state.membersByUid[uid]?.displayName ?: uid.take(8) }
                                    )
                                }
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Outlined.Download, contentDescription = null, tint = colors.textSecondary, modifier = Modifier.size(20.dp))
                            Spacer(modifier = Modifier.width(12.dp))
                            Text("Export Chat", style = MaterialTheme.typography.titleSmall, color = colors.textPrimary)
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { confirmAction = "clear" }
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = colors.danger, modifier = Modifier.size(20.dp))
                            Spacer(modifier = Modifier.width(12.dp))
                            Text("Clear Chat", style = MaterialTheme.typography.titleSmall, color = colors.danger)
                        }
                    }
                }
            }

            // Members Header + Admin Add Member Button
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "Members (${chat?.members?.size ?: 0})",
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary
                    )
                    if (isAdmin) {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = colors.brandContainer,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .clickable {
                                    showAddPanel = !showAddPanel
                                    if (showAddPanel) {
                                        scope.launch {
                                            searchResults = conversationViewModel
                                                .searchUsersForGroup(addMemberQuery, currentUid)
                                                .filter { it.uid !in (chat?.members ?: emptyList()) }
                                        }
                                    }
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PersonAdd,
                                    contentDescription = null,
                                    tint = colors.brandPrimary,
                                    modifier = Modifier.size(16.dp)
                                )
                                Text(
                                    text = if (showAddPanel) "Done" else "Add Member",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = colors.brandPrimary
                                )
                            }
                        }
                    }
                }
            }

            // Admin Add Member Search Box
            if (isAdmin && showAddPanel) {
                item {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                        color = colors.bgPanel,
                        border = BorderStroke(1.dp, colors.border)
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            NexoraSearchBar(
                                value = addMemberQuery,
                                onValueChange = { q ->
                                    addMemberQuery = q
                                    scope.launch {
                                        searchResults = conversationViewModel
                                            .searchUsersForGroup(q, currentUid)
                                            .filter { it.uid !in (chat?.members ?: emptyList()) }
                                    }
                                },
                                placeholder = "Search @username to add..."
                            )
                            if (searchResults.isEmpty()) {
                                Text(
                                    text = "No eligible users found.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.textSecondary
                                )
                            } else {
                                searchResults.forEach { user ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        NexoraAvatar(
                                            name = user.displayName,
                                            photoUrl = user.photoUrl,
                                            size = 36.dp,
                                            ringColor = colors.bgPanel
                                        )
                                        Spacer(modifier = Modifier.width(10.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = user.displayName,
                                                style = MaterialTheme.typography.labelLarge,
                                                color = colors.textPrimary
                                            )
                                            Text(
                                                text = "@${user.username}",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = colors.textSecondary
                                            )
                                        }
                                        Surface(
                                            shape = RoundedCornerShape(999.dp),
                                            color = colors.brandPrimary,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .clickable {
                                                    conversationViewModel.addGroupMember(user.uid)
                                                    searchResults = searchResults.filter { it.uid != user.uid }
                                                }
                                        ) {
                                            Text(
                                                text = "Add",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = colors.onBrand,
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

            // Member List
            val memberIds = chat?.members.orEmpty()
            items(memberIds, key = { it }) { memberUid ->
                val profile = state.membersByUid[memberUid]
                val presence = state.presenceByUid[memberUid]
                val memberIsAdmin = chat?.adminIds?.contains(memberUid) == true
                val isSelf = memberUid == currentUid

                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            NexoraAvatar(
                                name = profile?.displayName ?: memberUid,
                                photoUrl = profile?.photoUrl,
                                size = 42.dp,
                                online = if (isSelf) true else presence?.isOnline == true,
                                ringColor = colors.bgPanel
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Text(
                                        text = (profile?.displayName ?: memberUid) + if (isSelf) " (You)" else "",
                                        style = MaterialTheme.typography.titleSmall,
                                        color = colors.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    if (memberIsAdmin) {
                                        Surface(
                                            shape = RoundedCornerShape(999.dp),
                                            color = colors.brandContainer
                                        ) {
                                            Text(
                                                text = "Admin",
                                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                                color = colors.brandPrimary,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                            )
                                        }
                                    }
                                }
                                Text(
                                    text = profile?.username?.takeIf { it.isNotBlank() }?.let { "@$it" }
                                        ?: if (presence?.isOnline == true) "Online" else "Offline",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.textSecondary
                                )
                            }
                        }

                        if (isAdmin && !isSelf) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = colors.bgElevated,
                                    border = BorderStroke(1.dp, colors.border),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable {
                                            conversationViewModel.setGroupAdmin(memberUid, !memberIsAdmin)
                                        }
                                ) {
                                    Text(
                                        text = if (memberIsAdmin) "Remove Admin" else "Make Admin",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = colors.textPrimary,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                    )
                                }
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = colors.danger.copy(alpha = 0.14f),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable {
                                            conversationViewModel.removeGroupMember(memberUid)
                                        }
                                ) {
                                    Text(
                                        text = "Remove",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = colors.danger,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Leave Group Button (Confirmation-Guarded)
            item {
                Spacer(modifier = Modifier.height(6.dp))
                NexoraDangerButton(
                    text = "Leave Group",
                    modifier = Modifier.fillMaxWidth(),
                    onClick = { confirmAction = "leave" }
                )
                Spacer(modifier = Modifier.height(20.dp))
            }
        }
    }
}

@Composable
private fun PrefActionChip(
    label: String,
    active: Boolean,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    Surface(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(12.dp),
        color = if (active) colors.brandContainer else colors.bgPanel,
        border = BorderStroke(1.dp, if (active) colors.brandPrimary else colors.border)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = if (active) colors.brandPrimary else colors.textSecondary,
                modifier = Modifier.size(16.dp)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = if (active) colors.brandPrimary else colors.textPrimary,
                maxLines = 1
            )
        }
    }
}
