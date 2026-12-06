package com.nexora.messaging.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.nexora.messaging.auth.AuthUiState
import com.nexora.messaging.auth.AuthValidation
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraDangerButton
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraSecondaryButton
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.components.NexoraTextField
import com.nexora.messaging.ui.theme.NexoraThemeDefaults
import com.nexora.messaging.ui.theme.NexoraWarning

@Composable
fun ProfileScreen(
    uiState: AuthUiState,
    onUpdateProfile: (displayName: String, bio: String, username: String) -> Unit,
    onUploadPhoto: (bytes: ByteArray, mimeType: String) -> Unit,
    onResendVerification: () -> Unit,
    onRefreshVerification: () -> Unit,
    onLogout: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current
    val profile = uiState.profile
    val firebaseUser = uiState.firebaseUser

    var displayName by remember { mutableStateOf(profile?.displayName ?: firebaseUser?.displayName.orEmpty()) }
    var username by remember { mutableStateOf(profile?.username.orEmpty()) }
    var bio by remember { mutableStateOf(profile?.bio.orEmpty()) }
    var localError by remember { mutableStateOf<String?>(null) }

    // Keep form fields synchronized whenever Firestore emits cross-platform updates
    LaunchedEffect(profile?.displayName, profile?.username, profile?.bio) {
        if (profile != null) {
            displayName = profile.displayName
            username = profile.username
            bio = profile.bio
        }
    }

    val photoPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null) {
            val resolver = context.contentResolver
            val mimeType = resolver.getType(uri) ?: "image/jpeg"
            val bytes = runCatching {
                resolver.openInputStream(uri)?.use { it.readBytes() }
            }.getOrNull()
            if (bytes != null && bytes.isNotEmpty()) {
                localError = null
                onUploadPhoto(bytes, mimeType)
            } else {
                localError = "Unable to read the selected image."
            }
        }
    }

    val effectiveName = profile?.displayName?.ifBlank { null }
        ?: firebaseUser?.displayName?.ifBlank { null }
        ?: "NEXORA User"
    val effectiveEmail = profile?.email?.ifBlank { null } ?: firebaseUser?.email.orEmpty()
    val effectivePhoto = profile?.photoUrl ?: firebaseUser?.photoUrl?.toString()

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
            NexoraDangerButton(text = "Sign Out", onClick = onLogout)
        }

        // Email Verification Status Card
        if (!uiState.emailVerified) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                color = NexoraWarning.copy(alpha = 0.14f),
                border = BorderStroke(1.dp, NexoraWarning.copy(alpha = 0.35f))
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "Verify your email address",
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary
                    )
                    Text(
                        text = "Verification link sent to $effectiveEmail.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textSecondary
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        NexoraSecondaryButton(
                            text = "Resend",
                            enabled = !uiState.isSubmitting,
                            onClick = onResendVerification,
                            modifier = Modifier.weight(1f)
                        )
                        NexoraPrimaryButton(
                            text = "Refresh",
                            enabled = !uiState.isSubmitting,
                            onClick = onRefreshVerification,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }

        // Profile Hero Card with Photo Upload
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
                    name = effectiveName,
                    photoUrl = effectivePhoto,
                    size = 82.dp,
                    online = true,
                    ringColor = colors.bgPanel
                )
                Text(
                    text = effectiveName,
                    style = MaterialTheme.typography.headlineSmall,
                    color = colors.textPrimary
                )
                Text(
                    text = if (profile?.username.isNullOrBlank()) effectiveEmail else "@${profile?.username}",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textSecondary
                )
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (uiState.emailVerified) {
                        colors.online.copy(alpha = 0.14f)
                    } else {
                        NexoraWarning.copy(alpha = 0.16f)
                    }
                ) {
                    Text(
                        text = if (uiState.emailVerified) "Email Verified" else "Verification Pending",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (uiState.emailVerified) colors.online else NexoraWarning,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                    )
                }

                if (uiState.isUploadingPhoto && uiState.uploadPhotoProgress != null) {
                    androidx.compose.material3.LinearProgressIndicator(
                        progress = { (uiState.uploadPhotoProgress ?: 0) / 100f },
                        modifier = Modifier.fillMaxWidth(),
                        color = colors.brandPrimary
                    )
                }

                NexoraSecondaryButton(
                    text = if (uiState.isUploadingPhoto) {
                        "Uploading Photo... ${uiState.uploadPhotoProgress ?: 0}%"
                    } else {
                        "Upload Profile Photo"
                    },
                    enabled = !uiState.isUploadingPhoto,
                    onClick = { photoPicker.launch("image/*") }
                )
            }
        }

        // Editable Profile Details Form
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
                    text = "Edit Profile",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary
                )

                NexoraTextField(
                    label = "Display Name",
                    value = displayName,
                    onValueChange = { displayName = it },
                    placeholder = "Your full name",
                    leadingIcon = Icons.Outlined.Person
                )

                NexoraTextField(
                    label = "Unique Username",
                    value = username,
                    onValueChange = { username = it },
                    placeholder = "username",
                    leadingIcon = Icons.Outlined.AlternateEmail,
                    helperText = "Normalized key: ${username.trim().lowercase().ifEmpty { "—" }}"
                )

                NexoraTextField(
                    label = "Email",
                    value = effectiveEmail,
                    onValueChange = {},
                    placeholder = "email",
                    readOnly = true,
                    leadingIcon = Icons.Outlined.Email,
                    helperText = "UID: ${firebaseUser?.uid.orEmpty()}"
                )

                NexoraTextField(
                    label = "Bio",
                    value = bio,
                    onValueChange = { bio = it },
                    placeholder = "Add a short bio...",
                    helperText = "${bio.length}/250 characters"
                )

                val errorToShow = localError ?: uiState.errorMessage
                if (errorToShow != null) {
                    NexoraStatusBanner(message = errorToShow, isError = true)
                }
                if (uiState.successMessage != null) {
                    NexoraStatusBanner(message = uiState.successMessage, isError = false)
                }

                NexoraPrimaryButton(
                    text = if (uiState.isSubmitting) "Saving..." else "Save Profile",
                    enabled = !uiState.isSubmitting,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        val err = AuthValidation.validateDisplayName(displayName)
                            ?: AuthValidation.validateUsername(username)
                            ?: AuthValidation.validateBio(bio)
                        localError = err
                        if (err == null) {
                            onUpdateProfile(displayName, bio, username)
                        }
                    }
                )
            }
        }

        Spacer(modifier = Modifier.height(12.dp))
    }
}
