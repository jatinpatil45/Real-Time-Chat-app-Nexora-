package com.nexora.messaging.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nexora.messaging.auth.UserProfile
import com.nexora.messaging.chat.CreateGroupViewModel
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraSearchBar
import com.nexora.messaging.ui.components.NexoraSecondaryButton
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.components.NexoraTextField
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

@Composable
fun CreateGroupScreen(
    currentUid: String,
    onBack: () -> Unit,
    onGroupCreated: (String) -> Unit,
    viewModel: CreateGroupViewModel = viewModel()
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current
    val state by viewModel.uiState.collectAsState()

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
            if (bytes != null && bytes.isNotEmpty()) {
                avatarBytes = bytes
                avatarMimeType = mime
                avatarPreviewUri = uri
                localError = null
            } else {
                localError = "Unable to read the selected group photo."
            }
        }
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
                        text = "New Group",
                        style = MaterialTheme.typography.titleLarge,
                        color = colors.textPrimary
                    )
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
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(1.dp, colors.border)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            NexoraAvatar(
                                name = groupName.ifBlank { "Group" },
                                photoUrl = avatarPreviewUri?.toString(),
                                size = 56.dp,
                                online = false,
                                ringColor = colors.bgPanel
                            )
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Text(
                                    text = "Group Image (optional)",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = colors.textPrimary
                                )
                                NexoraSecondaryButton(
                                    text = if (avatarBytes != null) "Change Group Photo" else "Pick Group Photo",
                                    enabled = !state.isCreating,
                                    onClick = { avatarPicker.launch("image/*") }
                                )
                            }
                        }

                        NexoraTextField(
                            label = "Group Name",
                            value = groupName,
                            onValueChange = { groupName = it; localError = null },
                            placeholder = "e.g. NEXORA Core Team",
                            leadingIcon = Icons.Outlined.Group
                        )

                        NexoraTextField(
                            label = "Description (optional)",
                            value = description,
                            onValueChange = { description = it },
                            placeholder = "What is this group about?",
                            leadingIcon = Icons.Outlined.PhotoCamera,
                            helperText = "${description.length}/500 characters"
                        )
                    }
                }
            }

            if (selectedUsers.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = "Selected Members (${selectedUsers.size})",
                            style = MaterialTheme.typography.labelLarge,
                            color = colors.textPrimary
                        )
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(selectedUsers.values.toList(), key = { it.uid }) { user ->
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = colors.brandContainer,
                                    border = BorderStroke(1.dp, colors.brandPrimary.copy(alpha = 0.35f))
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .clickable { selectedUsers = selectedUsers - user.uid }
                                            .padding(horizontal = 10.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Text(
                                            text = "@${user.username}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = colors.brandPrimary
                                        )
                                        Icon(
                                            imageVector = Icons.Outlined.Close,
                                            contentDescription = "Remove",
                                            tint = colors.brandPrimary,
                                            modifier = Modifier.size(14.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Add Members",
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary
                    )
                    NexoraSearchBar(
                        value = state.searchQuery,
                        onValueChange = { q -> viewModel.search(q, currentUid) },
                        placeholder = "Search users by @username..."
                    )
                }
            }

            if (state.isSearching) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 20.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = colors.brandPrimary)
                    }
                }
            } else {
                items(state.candidates, key = { it.uid }) { user ->
                    val isSelected = selectedUsers.containsKey(user.uid)
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .clickable {
                                selectedUsers = if (isSelected) {
                                    selectedUsers - user.uid
                                } else {
                                    selectedUsers + (user.uid to user)
                                }
                                localError = null
                            },
                        shape = RoundedCornerShape(14.dp),
                        color = if (isSelected) colors.brandContainer else colors.bgPanel,
                        border = BorderStroke(
                            1.dp,
                            if (isSelected) colors.brandPrimary else colors.border
                        )
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            NexoraAvatar(
                                name = user.displayName,
                                photoUrl = user.photoUrl,
                                size = 40.dp,
                                online = false,
                                ringColor = colors.bgPanel
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = user.displayName,
                                    style = MaterialTheme.typography.titleSmall,
                                    color = colors.textPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = "@${user.username}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.textSecondary
                                )
                            }
                            Icon(
                                imageVector = if (isSelected) {
                                    Icons.Outlined.CheckCircle
                                } else {
                                    Icons.Outlined.RadioButtonUnchecked
                                },
                                contentDescription = null,
                                tint = if (isSelected) colors.brandPrimary else colors.textMuted
                            )
                        }
                    }
                }
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.bgSidebar)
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
                text = if (state.isCreating) "Creating Group..." else "Create Group (${selectedUsers.size + 1} members)",
                enabled = !state.isCreating,
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    if (groupName.trim().isEmpty()) {
                        localError = "Enter a group name."
                        return@NexoraPrimaryButton
                    }
                    if (selectedUsers.isEmpty()) {
                        localError = "Select at least one other member."
                        return@NexoraPrimaryButton
                    }
                    viewModel.createGroup(
                        creatorUid = currentUid,
                        name = groupName,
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
