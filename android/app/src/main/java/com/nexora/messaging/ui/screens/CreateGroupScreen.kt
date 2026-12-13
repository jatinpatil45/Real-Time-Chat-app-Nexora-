package com.nexora.messaging.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nexora.messaging.auth.UserProfile
import com.nexora.messaging.chat.ChatRepository
import com.nexora.messaging.chat.ChatSummary
import com.nexora.messaging.chat.ComputedPresence
import com.nexora.messaging.chat.CreateGroupViewModel
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraSecondaryButton
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.components.NexoraTextField
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

private enum class CreateGroupStep { SELECT, DETAILS }

private const val MAX_SELECTABLE_PARTICIPANTS = ChatRepository.MAX_GROUP_MEMBERS - 1

@Composable
fun CreateGroupScreen(
    currentUid: String,
    chats: List<ChatSummary> = emptyList(),
    peersByUid: Map<String, UserProfile> = emptyMap(),
    presenceByUid: Map<String, ComputedPresence> = emptyMap(),
    onBack: () -> Unit,
    onGroupCreated: (String) -> Unit,
    viewModel: CreateGroupViewModel = viewModel()
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current
    val state by viewModel.uiState.collectAsState()

    var step by remember { mutableStateOf(CreateGroupStep.SELECT) }
    var groupName by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var selectedUsers by remember { mutableStateOf<Map<String, UserProfile>>(emptyMap()) }
    var avatarBytes by remember { mutableStateOf<ByteArray?>(null) }
    var avatarMimeType by remember { mutableStateOf<String?>(null) }
    var avatarPreviewUri by remember { mutableStateOf<Uri?>(null) }
    var localError by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(currentUid) {
        if (currentUid.isNotBlank()) {
            viewModel.search("", currentUid)
        }
    }

    val avatarPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null) {
            val resolver = context.contentResolver
            val mime = resolver.getType(uri) ?: "image/jpeg"
            val bytes = runCatching { resolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
            when {
                bytes == null || bytes.isEmpty() -> localError = "Unable to read the selected group photo."
                bytes.size > 5 * 1024 * 1024 -> localError = "Group image must be 5 MB or smaller."
                mime !in setOf("image/jpeg", "image/jpg", "image/png", "image/webp") ->
                    localError = "Group image must be JPEG, PNG, or WebP."
                else -> {
                    avatarBytes = bytes
                    avatarMimeType = mime
                    avatarPreviewUri = uri
                    localError = null
                }
            }
        }
    }

    // Build categorized real Firebase sections: Frequently contacted, Contacts, All users
    // Never includes currentUid and never exposes private email/phone fields.
    val (frequentUsers, contactUsers, allOtherUsers) = remember(
        chats,
        peersByUid,
        state.candidates,
        state.searchQuery,
        currentUid
    ) {
        val normalized = state.searchQuery.trim().removePrefix("@").lowercase()
        fun matches(u: UserProfile): Boolean {
            if (normalized.isEmpty()) return true
            return u.displayName.lowercase().contains(normalized) ||
                u.usernameLower.lowercase().contains(normalized) ||
                u.username.lowercase().contains(normalized)
        }

        val recencyByUid = mutableMapOf<String, Long>()
        chats.filter { it.hasVisibleActivity }.forEach { chat ->
            val ts = chat.lastMessageAtMillis ?: chat.updatedAtMillis ?: 0L
            chat.members.forEach { memberUid ->
                if (memberUid != currentUid) {
                    val prev = recencyByUid[memberUid] ?: -1L
                    if (ts > prev) recencyByUid[memberUid] = ts
                }
            }
        }

        val profileMap = LinkedHashMap<String, UserProfile>()
        state.candidates.forEach { u ->
            if (u.uid.isNotBlank() && u.uid != currentUid) profileMap[u.uid] = u
        }
        peersByUid.forEach { (uid, u) ->
            if (uid.isNotBlank() && uid != currentUid) profileMap[uid] = u
        }

        val chattedUids = recencyByUid.keys
            .filter { profileMap.containsKey(it) }
            .sortedByDescending { recencyByUid[it] ?: 0L }

        val frequentIds = chattedUids.take(6).toSet()
        val contactIds = chattedUids.drop(6).toSet()

        val frequent = chattedUids.take(6)
            .mapNotNull { profileMap[it] }
            .filter(::matches)
        val contacts = chattedUids.drop(6)
            .mapNotNull { profileMap[it] }
            .filter(::matches)
            .sortedBy { it.displayName.lowercase() }
        val others = profileMap.values
            .filter { it.uid !in frequentIds && it.uid !in contactIds }
            .filter(::matches)
            .sortedBy { it.displayName.lowercase() }

        Triple(frequent, contacts, others)
    }

    fun isUserOnlineVisible(u: UserProfile): Boolean {
        if (u.lastSeenVisibility == "nobody") return false
        return presenceByUid[u.uid]?.isOnline == true
    }

    fun toggleParticipant(user: UserProfile) {
        if (user.uid == currentUid) return
        localError = null
        viewModel.clearError()
        selectedUsers = if (selectedUsers.containsKey(user.uid)) {
            selectedUsers - user.uid
        } else {
            if (selectedUsers.size >= MAX_SELECTABLE_PARTICIPANTS) {
                localError = "You can select up to $MAX_SELECTABLE_PARTICIPANTS participants."
                selectedUsers
            } else {
                selectedUsers + (user.uid to user)
            }
        }
    }

    if (step == CreateGroupStep.SELECT) {
        // =====================================================================
        // STEP 1: SELECT GROUP PARTICIPANTS SCREEN (WhatsApp-inspired)
        // =====================================================================
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.bgPanel)
        ) {
            // Top Bar: Back Arrow + Rounded Light-Grey Search Input
            Surface(color = colors.bgPanel) {
                Column(modifier = Modifier.statusBarsPadding()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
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
                                .height(44.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(colors.bgElevated)
                                .padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Search,
                                contentDescription = null,
                                tint = colors.textMuted,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Box(modifier = Modifier.weight(1f)) {
                                if (state.searchQuery.isEmpty()) {
                                    Text(
                                        text = "Name, number, @username, or group",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = colors.textMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                BasicTextField(
                                    value = state.searchQuery,
                                    onValueChange = { q -> viewModel.search(q, currentUid) },
                                    singleLine = true,
                                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = colors.textPrimary),
                                    cursorBrush = SolidColor(colors.brandPrimary),
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                            if (state.searchQuery.isNotEmpty()) {
                                IconButton(
                                    onClick = { viewModel.search("", currentUid) },
                                    modifier = Modifier.size(28.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.Close,
                                        contentDescription = "Clear search",
                                        tint = colors.textSecondary,
                                        modifier = Modifier.size(16.dp)
                                    )
                                }
                            }
                        }
                    }
                    HorizontalDivider(color = colors.border)
                }
            }

            // Selected Participants Circular Avatar Row with Overlapping X Remove Button
            AnimatedVisibility(
                visible = selectedUsers.isNotEmpty(),
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut()
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        items(selectedUsers.values.toList(), key = { it.uid }) { user ->
                            SelectedParticipantAvatarItem(
                                user = user,
                                ringColor = colors.bgPanel,
                                onRemove = { selectedUsers = selectedUsers - user.uid }
                            )
                        }
                    }
                    HorizontalDivider(color = colors.border)
                }
            }

            // Categorized Contact List
            val totalVisible = frequentUsers.size + contactUsers.size + allOtherUsers.size
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(bottom = 14.dp)
            ) {
                val err = localError ?: state.errorMessage
                if (err != null) {
                    item {
                        Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                            NexoraStatusBanner(message = err, isError = true)
                        }
                    }
                }

                if (state.isSearching && totalVisible == 0) {
                    item {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 36.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            CircularProgressIndicator(color = colors.brandPrimary)
                        }
                    }
                } else if (totalVisible == 0) {
                    item {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 24.dp, vertical = 48.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Group,
                                contentDescription = null,
                                tint = colors.textMuted,
                                modifier = Modifier.size(32.dp)
                            )
                            Text(
                                text = "No matching users found",
                                style = MaterialTheme.typography.titleSmall,
                                color = colors.textPrimary
                            )
                            Text(
                                text = if (state.searchQuery.isNotBlank()) {
                                    "Try another display name or @username."
                                } else {
                                    "Register another NEXORA account to add participants."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.textSecondary,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                } else {
                    if (frequentUsers.isNotEmpty()) {
                        item(key = "header_frequent") {
                            SectionHeader("Frequently contacted")
                        }
                        items(frequentUsers, key = { "freq_${it.uid}" }) { user ->
                            ParticipantRow(
                                user = user,
                                isSelected = selectedUsers.containsKey(user.uid),
                                isOnline = isUserOnlineVisible(user),
                                onToggle = { toggleParticipant(user) }
                            )
                        }
                    }

                    if (contactUsers.isNotEmpty()) {
                        if (frequentUsers.isNotEmpty()) {
                            item(key = "div_contacts") {
                                HorizontalDivider(
                                    color = colors.border,
                                    modifier = Modifier.padding(top = 6.dp)
                                )
                            }
                        }
                        item(key = "header_contacts") {
                            SectionHeader("Contacts")
                        }
                        items(contactUsers, key = { "contact_${it.uid}" }) { user ->
                            ParticipantRow(
                                user = user,
                                isSelected = selectedUsers.containsKey(user.uid),
                                isOnline = isUserOnlineVisible(user),
                                onToggle = { toggleParticipant(user) }
                            )
                        }
                    }

                    if (allOtherUsers.isNotEmpty()) {
                        if (frequentUsers.isNotEmpty() || contactUsers.isNotEmpty()) {
                            item(key = "div_all") {
                                HorizontalDivider(
                                    color = colors.border,
                                    modifier = Modifier.padding(top = 6.dp)
                                )
                            }
                        }
                        item(key = "header_all") {
                            SectionHeader("All users")
                        }
                        items(allOtherUsers, key = { "all_${it.uid}" }) { user ->
                            ParticipantRow(
                                user = user,
                                isSelected = selectedUsers.containsKey(user.uid),
                                isOnline = isUserOnlineVisible(user),
                                onToggle = { toggleParticipant(user) }
                            )
                        }
                    }
                }
            }

            // Bottom Sticky Next Bar
            Surface(color = colors.bgPanel) {
                Column(modifier = Modifier.navigationBarsPadding()) {
                    HorizontalDivider(color = colors.border)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = if (selectedUsers.isNotEmpty()) {
                                "${selectedUsers.size} participant${if (selectedUsers.size > 1) "s" else ""} selected"
                            } else {
                                "Select participants"
                            },
                            style = MaterialTheme.typography.labelLarge,
                            color = colors.textSecondary
                        )

                        NexoraPrimaryButton(
                            text = "Next",
                            enabled = selectedUsers.isNotEmpty(),
                            onClick = {
                                if (selectedUsers.isNotEmpty()) {
                                    localError = null
                                    step = CreateGroupStep.DETAILS
                                }
                            }
                        )
                    }
                }
            }
        }
    } else {
        // =====================================================================
        // STEP 2: GROUP DETAILS SCREEN
        // =====================================================================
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
                        IconButton(
                            enabled = !state.isCreating,
                            onClick = {
                                localError = null
                                step = CreateGroupStep.SELECT
                            }
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                                contentDescription = "Back to participants",
                                tint = colors.textPrimary
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "New Group",
                                style = MaterialTheme.typography.titleMedium,
                                color = colors.textPrimary
                            )
                            Text(
                                text = "Add group details",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.textSecondary
                            )
                        }
                    }
                    HorizontalDivider(color = colors.border)
                }
            }

            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                // Group Image + Name + Description Card
                item {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp),
                        color = colors.bgPanel,
                        border = BorderStroke(1.dp, colors.border)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(14.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .clickable(enabled = !state.isCreating) {
                                            avatarPicker.launch("image/*")
                                        }
                                ) {
                                    NexoraAvatar(
                                        name = groupName.ifBlank { "Group" },
                                        photoUrl = avatarPreviewUri?.toString(),
                                        size = 72.dp,
                                        online = false,
                                        ringColor = colors.bgPanel
                                    )
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.BottomEnd)
                                            .size(26.dp)
                                            .clip(CircleShape)
                                            .background(colors.brandPrimary)
                                            .border(2.dp, colors.bgPanel, CircleShape),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.PhotoCamera,
                                            contentDescription = "Upload group image",
                                            tint = Color.White,
                                            modifier = Modifier.size(14.dp)
                                        )
                                    }
                                }

                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Text(
                                        text = "Group Profile Photo",
                                        style = MaterialTheme.typography.titleSmall,
                                        color = colors.textPrimary
                                    )
                                    Text(
                                        text = "Optional · JPEG, PNG, or WebP (max 5 MB)",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.textSecondary
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        NexoraSecondaryButton(
                                            text = if (avatarBytes != null) "Change" else "Upload Photo",
                                            enabled = !state.isCreating,
                                            onClick = { avatarPicker.launch("image/*") }
                                        )
                                        if (avatarBytes != null) {
                                            TextButton(
                                                enabled = !state.isCreating,
                                                onClick = {
                                                    avatarBytes = null
                                                    avatarMimeType = null
                                                    avatarPreviewUri = null
                                                }
                                            ) {
                                                Text("Remove", color = colors.textSecondary)
                                            }
                                        }
                                    }
                                }
                            }

                            NexoraTextField(
                                label = "Group Name *",
                                value = groupName,
                                onValueChange = {
                                    groupName = it.take(100)
                                    localError = null
                                },
                                placeholder = "e.g. NEXORA Core Team",
                                leadingIcon = Icons.Outlined.Group,
                                helperText = "${groupName.trim().length}/100 characters · Required"
                            )

                            NexoraTextField(
                                label = "Description (optional)",
                                value = description,
                                onValueChange = { description = it.take(500) },
                                placeholder = "What is this group about?",
                                helperText = "${description.length}/500 characters"
                            )
                        }
                    }
                }

                // Selected Participants Preview + Edit Option
                item {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp),
                        color = colors.bgPanel,
                        border = BorderStroke(1.dp, colors.border)
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column {
                                    Text(
                                        text = "Participants: ${selectedUsers.size + 1}",
                                        style = MaterialTheme.typography.titleSmall,
                                        color = colors.textPrimary
                                    )
                                    Text(
                                        text = "You (Admin) + ${selectedUsers.size} selected",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.textSecondary
                                    )
                                }
                                TextButton(
                                    enabled = !state.isCreating,
                                    onClick = { step = CreateGroupStep.SELECT }
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.Edit,
                                        contentDescription = null,
                                        tint = colors.brandPrimary,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Edit participants", color = colors.brandPrimary)
                                }
                            }

                            LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                items(selectedUsers.values.toList(), key = { it.uid }) { user ->
                                    SelectedParticipantAvatarItem(
                                        user = user,
                                        ringColor = colors.bgPanel,
                                        showRemove = selectedUsers.size > 1 && !state.isCreating,
                                        onRemove = { selectedUsers = selectedUsers - user.uid }
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Bottom Sticky Create Group Bar
            Surface(color = colors.bgSidebar) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    val err = localError ?: state.errorMessage
                    if (err != null) {
                        NexoraStatusBanner(message = err, isError = true)
                    }
                    if (state.uploadProgress != null) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = "Uploading group photo... ${state.uploadProgress}%",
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
                    NexoraPrimaryButton(
                        text = if (state.isCreating) "Creating Group..." else "Create Group",
                        enabled = !state.isCreating && groupName.trim().isNotEmpty() && selectedUsers.isNotEmpty(),
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            val cleanName = groupName.trim()
                            if (cleanName.isEmpty()) {
                                localError = "Group name is required."
                                return@NexoraPrimaryButton
                            }
                            if (selectedUsers.isEmpty()) {
                                localError = "Select at least one participant."
                                return@NexoraPrimaryButton
                            }
                            viewModel.createGroup(
                                creatorUid = currentUid,
                                name = cleanName,
                                description = description,
                                memberUids = selectedUsers.keys.toList(),
                                avatarBytes = avatarBytes,
                                avatarMimeType = avatarMimeType,
                                onCreated = onGroupCreated
                            )
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun SectionHeader(title: String) {
    val colors = NexoraThemeDefaults.colors
    Text(
        text = title,
        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
        color = colors.textSecondary,
        modifier = Modifier.padding(horizontal = 18.dp, vertical = 10.dp)
    )
}

@Composable
private fun SelectedParticipantAvatarItem(
    user: UserProfile,
    ringColor: Color,
    showRemove: Boolean = true,
    onRemove: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val shortName = user.displayName.trim().substringBefore(' ').ifBlank { user.username }

    Column(
        modifier = Modifier.width(64.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Box(
            modifier = Modifier.size(56.dp),
            contentAlignment = Alignment.Center
        ) {
            NexoraAvatar(
                name = user.displayName,
                photoUrl = user.photoUrl,
                size = 54.dp,
                online = false,
                ringColor = ringColor
            )
            if (showRemove) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .size(21.dp)
                        .clip(CircleShape)
                        .background(colors.textSecondary)
                        .border(2.dp, ringColor, CircleShape)
                        .clickable(onClick = onRemove),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Close,
                        contentDescription = "Remove ${user.displayName}",
                        tint = Color.White,
                        modifier = Modifier.size(12.dp)
                    )
                }
            }
        }
        Text(
            text = shortName,
            style = MaterialTheme.typography.labelSmall,
            color = colors.textPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center
        )
    }
}

@Composable
private fun ParticipantRow(
    user: UserProfile,
    isSelected: Boolean,
    isOnline: Boolean,
    onToggle: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(if (isSelected) colors.brandContainer else Color.Transparent)
            .clickable(onClick = onToggle)
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        NexoraAvatar(
            name = user.displayName,
            photoUrl = user.photoUrl,
            size = 44.dp,
            online = isOnline,
            ringColor = colors.bgPanel
        )
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = user.displayName,
                style = MaterialTheme.typography.titleSmall,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = "@${user.username}" + if (isOnline) " · Online" else "",
                style = MaterialTheme.typography.bodySmall,
                color = if (isOnline) colors.online else colors.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Box(
            modifier = Modifier
                .size(24.dp)
                .clip(CircleShape)
                .background(if (isSelected) colors.brandPrimary else Color.Transparent)
                .border(
                    width = 2.dp,
                    color = if (isSelected) colors.brandPrimary else colors.border,
                    shape = CircleShape
                ),
            contentAlignment = Alignment.Center
        ) {
            if (isSelected) {
                Icon(
                    imageVector = Icons.Outlined.Check,
                    contentDescription = "Selected",
                    tint = Color.White,
                    modifier = Modifier.size(14.dp)
                )
            }
        }
    }
}
