package com.nexora.messaging.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Laptop
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.PhoneAndroid
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Smartphone
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.nexora.messaging.BuildConfig
import com.nexora.messaging.auth.AuthUiState
import com.nexora.messaging.auth.UserProfile
import com.nexora.messaging.firebase.PushNotificationManager
import com.nexora.messaging.firebase.RegisteredDevice
import com.nexora.messaging.ui.components.NexoraAvatar
import com.nexora.messaging.ui.components.NexoraDangerButton
import com.nexora.messaging.ui.components.NexoraSecondaryButton
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.theme.NexoraThemeDefaults
import com.nexora.messaging.ui.theme.ThemeMode
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    uiState: AuthUiState,
    blockedUids: Set<String>,
    peersByUid: Map<String, UserProfile>,
    registeredDevices: List<RegisteredDevice>,
    onUnblockUser: (String) -> Unit,
    onRemoveDevice: (String) -> Unit,
    themeMode: ThemeMode,
    onThemeModeChange: (ThemeMode) -> Unit,
    onLogout: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val uid = uiState.firebaseUser?.uid
    val currentDeviceId = remember { PushNotificationManager.getOrCreateDeviceId(context) }

    val readReceipts = uiState.profile?.readReceiptsEnabled ?: true
    val pushNotifications = uiState.profile?.notificationsEnabled ?: true
    var pushStatusMessage by remember { mutableStateOf<String?>(null) }
    var isRefreshingToken by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(
            text = "Settings",
            style = MaterialTheme.typography.displaySmall,
            color = colors.textPrimary
        )

        // Appearance Theme Picker
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = colors.bgPanel,
            border = BorderStroke(1.dp, colors.border)
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = "Appearance",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    ThemeMode.entries.forEach { mode ->
                        val active = themeMode == mode
                        val icon = when (mode) {
                            ThemeMode.LIGHT -> Icons.Outlined.LightMode
                            ThemeMode.DARK -> Icons.Outlined.DarkMode
                            ThemeMode.SYSTEM -> Icons.Outlined.PhoneAndroid
                        }
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(14.dp))
                                .clickable { onThemeModeChange(mode) },
                            shape = RoundedCornerShape(14.dp),
                            color = if (active) colors.brandContainer else colors.bgElevated,
                            border = BorderStroke(
                                width = if (active) 2.dp else 1.dp,
                                color = if (active) colors.brandPrimary else colors.border
                            )
                        ) {
                            Column(
                                modifier = Modifier.padding(vertical = 14.dp, horizontal = 10.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = mode.label,
                                    tint = if (active) colors.brandPrimary else colors.textPrimary
                                )
                                Text(
                                    text = mode.label,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (active) colors.brandPrimary else colors.textPrimary
                                )
                            }
                        }
                    }
                }
            }
        }

        // Privacy & Push Notifications (Persisted to Firestore)
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = colors.bgPanel,
            border = BorderStroke(1.dp, colors.border)
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = "Privacy & Notifications",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary
                )

                SettingToggleRow(
                    title = "Read Receipts",
                    subtitle = "Efficient per-user read cursors across platforms",
                    checked = readReceipts,
                    onCheckedChange = { next ->
                        if (uid != null) {
                            scope.launch {
                                runCatching {
                                    PushNotificationManager.updateUserNotificationSettings(
                                        context = context,
                                        uid = uid,
                                        readReceipts = next,
                                        notificationsEnabled = pushNotifications
                                    )
                                }
                            }
                        }
                    }
                )
                HorizontalDivider(color = colors.border)
                SettingToggleRow(
                    title = "Push Notifications (FCM)",
                    subtitle = "Receive alerts on unmuted chats via NexoraMessagingService",
                    checked = pushNotifications,
                    onCheckedChange = { next ->
                        if (uid != null) {
                            scope.launch {
                                runCatching {
                                    PushNotificationManager.updateUserNotificationSettings(
                                        context = context,
                                        uid = uid,
                                        readReceipts = readReceipts,
                                        notificationsEnabled = next
                                    )
                                }
                            }
                        }
                    }
                )

                if (pushStatusMessage != null) {
                    NexoraStatusBanner(message = pushStatusMessage!!, isError = false)
                }

                NexoraSecondaryButton(
                    text = if (isRefreshingToken) "Registering FCM Token..." else "Refresh Device Push Token",
                    enabled = !isRefreshingToken && uid != null,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        if (uid == null) return@NexoraSecondaryButton
                        scope.launch {
                            isRefreshingToken = true
                            val token = runCatching {
                                PushNotificationManager.registerDeviceToken(context, uid)
                            }.getOrNull()
                            isRefreshingToken = false
                            pushStatusMessage = if (token != null) {
                                "Android FCM device token registered for multi-device notifications."
                            } else {
                                "FCM token unavailable on this device (requires Google Play Services / network)."
                            }
                        }
                    }
                )
            }
        }

        // Multi-Device Registered Push Devices
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = colors.bgPanel,
            border = BorderStroke(1.dp, colors.border)
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = "Registered Devices (${registeredDevices.size})",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary
                )
                if (registeredDevices.isEmpty()) {
                    Text(
                        text = "No push notification devices registered yet.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textSecondary
                    )
                } else {
                    registeredDevices.forEach { device ->
                        val isCurrent = device.deviceId == currentDeviceId
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = if (device.platform == "android") {
                                    Icons.Outlined.Smartphone
                                } else {
                                    Icons.Outlined.Laptop
                                },
                                contentDescription = device.platform,
                                tint = colors.brandPrimary,
                                modifier = Modifier.size(22.dp)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = (if (device.platform == "android") "Android Device" else "Web Browser") +
                                        if (isCurrent) " (This device)" else "",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = colors.textPrimary
                                )
                                Text(
                                    text = "${device.deviceName.ifBlank { device.deviceId }} · " +
                                        if (device.notificationsEnabled) "Enabled" else "Paused",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.textSecondary
                                )
                            }
                            NexoraSecondaryButton(
                                text = "Remove",
                                onClick = { onRemoveDevice(device.deviceId) }
                            )
                        }
                    }
                }
            }
        }

        // Blocked Users Management (synced across Web & Android)
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = colors.bgPanel,
            border = BorderStroke(1.dp, colors.border)
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = "Blocked Users (${blockedUids.size})",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary
                )
                if (blockedUids.isEmpty()) {
                    Text(
                        text = "You haven't blocked any users.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textSecondary
                    )
                } else {
                    blockedUids.forEach { blockedUid ->
                        val user = peersByUid[blockedUid]
                        val label = user?.displayName?.ifBlank { null } ?: blockedUid
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            NexoraAvatar(
                                name = label,
                                photoUrl = user?.photoUrl,
                                size = 38.dp,
                                ringColor = colors.bgPanel
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = colors.textPrimary
                                )
                                if (!user?.username.isNullOrBlank()) {
                                    Text(
                                        text = "@${user!!.username}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.textSecondary
                                    )
                                }
                            }
                            NexoraSecondaryButton(
                                text = "Unblock",
                                onClick = { onUnblockUser(blockedUid) }
                            )
                        }
                    }
                }
            }
        }

        // Security & App Check Card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = colors.bgPanel,
            border = BorderStroke(1.dp, colors.border)
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Shield,
                        contentDescription = null,
                        tint = colors.brandPrimary,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(
                        text = "Security & App Check",
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary
                    )
                }
                Text(
                    text = "App Check Provider: " + if (BuildConfig.DEBUG) {
                        "DebugAppCheckProviderFactory (Debug Build)"
                    } else {
                        "PlayIntegrityAppCheckProviderFactory (Release Build)"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textPrimary
                )
                Text(
                    text = "Firestore, RTDB, and Storage security rules enforce identity, chat membership, group admin roles, and message immutability server-side.",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textSecondary
                )
            }
        }

        // Session & Backend Card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = colors.bgPanel,
            border = BorderStroke(1.dp, colors.border)
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = "Account & Backend",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary
                )
                Text(
                    text = "Signed in as ${uiState.profile?.displayName ?: uiState.firebaseUser?.email.orEmpty()} (@${uiState.profile?.username.orEmpty()})",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.textPrimary
                )
                Text(
                    text = "Mode: ${if (uiState.isEmulatorMode) "Local Firebase Emulator Suite" else "Firebase Cloud"} · Project: nexora-messaging-app",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textSecondary
                )
                NexoraDangerButton(
                    text = "Sign Out",
                    onClick = onLogout,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        Spacer(modifier = Modifier.height(12.dp))
    }
}

@Composable
private fun SettingToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.labelLarge,
                color = colors.textPrimary
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = colors.onBrand,
                checkedTrackColor = colors.brandPrimary
            )
        )
    }
}
