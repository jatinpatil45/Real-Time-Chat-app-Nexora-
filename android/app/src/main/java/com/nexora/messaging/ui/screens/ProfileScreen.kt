package com.nexora.messaging.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AlternateEmail
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Phone
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.nexora.messaging.data.UiPreviewData
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraPhaseBanner
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraTextField
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

@Composable
fun ProfileScreen(
    onOpenLoginPreview: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val user = UiPreviewData.currentUser
    var displayName by remember { mutableStateOf(user.displayName) }
    var bio by remember { mutableStateOf(user.bio) }
    var saveNotice by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "Profile",
                style = MaterialTheme.typography.displaySmall,
                color = colors.textPrimary
            )
            TextButton(onClick = onOpenLoginPreview) {
                Text(text = "Auth UI", color = colors.brandPrimary)
            }
        }

        NexoraPhaseBanner(
            message = "Phase 1 profile UI preview. Authenticated user profile data loads from Firestore users/{uid} in Phase 2."
        )

        // Hero Card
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
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                NexoraAvatar(
                    name = displayName,
                    size = 76.dp,
                    online = true,
                    ringColor = colors.bgPanel
                )
                Text(
                    text = displayName,
                    style = MaterialTheme.typography.headlineSmall,
                    color = colors.textPrimary
                )
                Text(
                    text = "@${user.username} · ${user.location}",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textSecondary
                )
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = colors.online.copy(alpha = 0.14f)
                ) {
                    Text(
                        text = "Online Preview",
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.online,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                    )
                }
            }
        }

        // Editable Fields Preview Card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = colors.bgPanel,
            border = BorderStroke(1.dp, colors.border)
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Text(
                    text = "Account Details",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary
                )

                NexoraTextField(
                    label = "Display Name",
                    value = displayName,
                    onValueChange = { displayName = it },
                    placeholder = "Your name",
                    leadingIcon = Icons.Outlined.Person
                )

                NexoraTextField(
                    label = "Username",
                    value = user.username,
                    onValueChange = {},
                    placeholder = "username",
                    readOnly = true,
                    leadingIcon = Icons.Outlined.AlternateEmail,
                    helperText = "Reserved globally in Firestore usernames/{handle}"
                )

                NexoraTextField(
                    label = "Email",
                    value = user.email,
                    onValueChange = {},
                    placeholder = "email",
                    readOnly = true,
                    leadingIcon = Icons.Outlined.Email
                )

                NexoraTextField(
                    label = "Phone",
                    value = user.phone,
                    onValueChange = {},
                    placeholder = "phone",
                    readOnly = true,
                    leadingIcon = Icons.Outlined.Phone
                )

                NexoraTextField(
                    label = "Bio",
                    value = bio,
                    onValueChange = { bio = it },
                    placeholder = "About you"
                )

                if (saveNotice != null) {
                    NexoraPhaseBanner(title = "Phase 1 Preview", message = saveNotice!!)
                }

                NexoraPrimaryButton(
                    text = "Save Profile",
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        saveNotice = "Profile changes will write to Firestore users/{uid} once Phase 2 Auth is active."
                    }
                )
            }
        }

        Spacer(modifier = Modifier.height(12.dp))
    }
}
