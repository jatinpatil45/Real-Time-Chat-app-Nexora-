package com.nexora.messaging.ui.navigation

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.PeopleOutline
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.nexora.messaging.auth.AuthViewModel
import com.nexora.messaging.chat.ChatListViewModel
import com.nexora.messaging.firebase.PushNotificationManager
import com.nexora.messaging.firebase.RegisteredDevice
import com.nexora.messaging.ui.components.NexoraLogo
import com.nexora.messaging.ui.screens.ChatInfoScreen
import com.nexora.messaging.ui.screens.ChatListScreen
import com.nexora.messaging.ui.screens.ChatMediaGalleryScreen
import com.nexora.messaging.ui.screens.ChatWallpaperScreen
import com.nexora.messaging.ui.screens.ContactsScreen
import com.nexora.messaging.ui.screens.ConversationScreen
import com.nexora.messaging.ui.screens.CreateGroupScreen
import com.nexora.messaging.ui.screens.GroupInfoScreen
import com.nexora.messaging.ui.screens.LoginScreen
import com.nexora.messaging.ui.screens.ProfileScreen
import com.nexora.messaging.ui.screens.RegisterScreen
import com.nexora.messaging.ui.screens.SettingsScreen
import com.nexora.messaging.ui.theme.NexoraTheme
import com.nexora.messaging.ui.theme.NexoraThemeDefaults
import com.nexora.messaging.ui.theme.ThemeMode
import kotlinx.coroutines.launch

object NexoraRoutes {
    const val LOGIN = "login"
    const val REGISTER = "register"
    const val CHATS = "chats"
    const val CONTACTS = "contacts"
    const val PROFILE = "profile"
    const val SETTINGS = "settings"
    const val CREATE_GROUP = "create_group"
    const val CONVERSATION = "conversation/{chatId}?peerUid={peerUid}"
    const val CHAT_INFO = "chat_info/{chatId}"
    const val GROUP_INFO = "group_info/{chatId}"
    const val CHAT_WALLPAPER = "chat_wallpaper/{chatId}"
    const val CHAT_MEDIA = "chat_media/{chatId}"

    fun conversation(chatId: String, peerUid: String = ""): String =
        if (peerUid.isNotBlank()) "conversation/$chatId?peerUid=$peerUid" else "conversation/$chatId"
    fun chatInfo(chatId: String): String = "chat_info/$chatId"
    fun groupInfo(chatId: String): String = "group_info/$chatId"
    fun chatWallpaper(chatId: String): String = "chat_wallpaper/$chatId"
    fun chatMedia(chatId: String): String = "chat_media/$chatId"
}

private data class BottomNavTab(
    val route: String,
    val label: String,
    val icon: ImageVector
)

private val BottomTabs = listOf(
    BottomNavTab(NexoraRoutes.CHATS, "Chats", Icons.Outlined.ChatBubbleOutline),
    BottomNavTab(NexoraRoutes.CONTACTS, "Contacts", Icons.Outlined.PeopleOutline),
    BottomNavTab(NexoraRoutes.PROFILE, "Profile", Icons.Outlined.PersonOutline),
    BottomNavTab(NexoraRoutes.SETTINGS, "Settings", Icons.Outlined.Settings)
)

@Composable
fun NexoraApp(
    pendingChatId: String? = null,
    onConsumePendingChatId: () -> Unit = {},
    authViewModel: AuthViewModel = viewModel(),
    chatListViewModel: ChatListViewModel = viewModel()
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var themeMode by rememberSaveable { mutableStateOf(ThemeMode.SYSTEM) }
    val authState by authViewModel.uiState.collectAsState()
    val chatListState by chatListViewModel.uiState.collectAsState()
    var registeredDevices by remember { mutableStateOf<List<RegisteredDevice>>(emptyList()) }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { /* Permission result handled gracefully; token sync runs regardless */ }

    val currentUid = authState.firebaseUser?.uid
    LaunchedEffect(currentUid) {
        chatListViewModel.bindUser(currentUid)
        if (currentUid != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) {
                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
            launch {
                runCatching { PushNotificationManager.registerDeviceToken(context, currentUid) }
            }
            PushNotificationManager.observeUserDevices(currentUid).collect { list ->
                registeredDevices = list
            }
        } else {
            registeredDevices = emptyList()
        }
    }

    val performLogout: () -> Unit = {
        scope.launch {
            if (currentUid != null) {
                runCatching { PushNotificationManager.unregisterCurrentDevice(context, currentUid) }
            }
            authViewModel.logout()
        }
    }

    NexoraTheme(themeMode = themeMode) {
        val colors = NexoraThemeDefaults.colors
        val toggleTheme: () -> Unit = {
            themeMode = if (colors.isDark) ThemeMode.LIGHT else ThemeMode.DARK
        }

        // 1. Session restoration splash screen
        if (authState.isInitializing) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(colors.bgCanvas),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically)
            ) {
                NexoraLogo(iconSize = 46.dp)
                CircularProgressIndicator(color = colors.brandPrimary)
                Text(
                    text = "Restoring your NEXORA session...",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textSecondary
                )
            }
            return@NexoraTheme
        }

        // 2. Unauthenticated Auth Graph (strictly protects all app screens)
        if (authState.firebaseUser == null) {
            val authNav = rememberNavController()
            NavHost(
                navController = authNav,
                startDestination = NexoraRoutes.LOGIN
            ) {
                composable(NexoraRoutes.LOGIN) {
                    LoginScreen(
                        uiState = authState,
                        onLogin = { email, password -> authViewModel.login(email, password) },
                        onSendPasswordReset = { email -> authViewModel.sendPasswordReset(email) },
                        onClearMessages = { authViewModel.clearMessages() },
                        onToggleTheme = toggleTheme,
                        onNavigateToRegister = { authNav.navigate(NexoraRoutes.REGISTER) }
                    )
                }

                composable(NexoraRoutes.REGISTER) {
                    RegisterScreen(
                        uiState = authState,
                        onRegister = { name, username, email, password ->
                            authViewModel.register(name, username, email, password)
                        },
                        onClearMessages = { authViewModel.clearMessages() },
                        onToggleTheme = toggleTheme,
                        onNavigateToLogin = { authNav.popBackStack() }
                    )
                }
            }
            return@NexoraTheme
        }

        // 3. Protected Main Application Graph (authenticated users only)
        val uid = authState.firebaseUser!!.uid
        val currentUserName = authState.profile?.displayName?.ifBlank { null }
            ?: authState.firebaseUser?.displayName?.ifBlank { null }
            ?: "You"

        val navController = rememberNavController()
        val backStackEntry by navController.currentBackStackEntryAsState()
        val currentRoute = backStackEntry?.destination?.route

        // Open the exact conversation when a push notification is tapped (cold or warm start)
        LaunchedEffect(pendingChatId, uid) {
            if (!pendingChatId.isNullOrBlank()) {
                navController.navigate(NexoraRoutes.conversation(pendingChatId)) {
                    launchSingleTop = true
                }
                onConsumePendingChatId()
            }
        }

        val showBottomBar = currentRoute in setOf(
            NexoraRoutes.CHATS,
            NexoraRoutes.CONTACTS,
            NexoraRoutes.PROFILE,
            NexoraRoutes.SETTINGS
        )

        Scaffold(
            containerColor = colors.bgCanvas,
            bottomBar = {
                if (showBottomBar) {
                    NavigationBar(
                        containerColor = colors.bgSidebar,
                        contentColor = colors.textSecondary
                    ) {
                        BottomTabs.forEach { tab ->
                            val selected = currentRoute == tab.route
                            NavigationBarItem(
                                selected = selected,
                                onClick = {
                                    authViewModel.clearMessages()
                                    navController.navigate(tab.route) {
                                        popUpTo(navController.graph.findStartDestination().id) {
                                            saveState = true
                                        }
                                        launchSingleTop = true
                                        restoreState = true
                                    }
                                },
                                icon = {
                                    if (tab.route == NexoraRoutes.CHATS && chatListState.totalUnread > 0) {
                                        BadgedBox(
                                            badge = {
                                                Badge(containerColor = colors.brandPrimary) {
                                                    Text(
                                                        text = chatListState.totalUnread.toString(),
                                                        color = colors.onBrand
                                                    )
                                                }
                                            }
                                        ) {
                                            Icon(imageVector = tab.icon, contentDescription = tab.label)
                                        }
                                    } else {
                                        Icon(imageVector = tab.icon, contentDescription = tab.label)
                                    }
                                },
                                label = { Text(text = tab.label) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = colors.brandPrimary,
                                    selectedTextColor = colors.brandPrimary,
                                    indicatorColor = colors.brandContainer,
                                    unselectedIconColor = colors.textSecondary,
                                    unselectedTextColor = colors.textSecondary
                                )
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(bottom = innerPadding.calculateBottomPadding())
            ) {
                NavHost(
                    navController = navController,
                    startDestination = NexoraRoutes.CHATS
                ) {
                    composable(NexoraRoutes.CHATS) {
                        ChatListScreen(
                            currentUid = uid,
                            uiState = chatListState,
                            onOpenConversation = { chatId ->
                                navController.navigate(NexoraRoutes.conversation(chatId))
                            },
                            onNewChatClick = { navController.navigate(NexoraRoutes.CONTACTS) },
                            onNewGroupClick = { navController.navigate(NexoraRoutes.CREATE_GROUP) },
                            onToggleTheme = toggleTheme
                        )
                    }

                    composable(NexoraRoutes.CREATE_GROUP) {
                        CreateGroupScreen(
                            currentUid = uid,
                            chats = chatListState.chats,
                            peersByUid = chatListState.peersByUid,
                            presenceByUid = chatListState.presenceByUid,
                            onBack = { navController.popBackStack() },
                            onGroupCreated = { chatId ->
                                navController.navigate(NexoraRoutes.conversation(chatId)) {
                                    popUpTo(NexoraRoutes.CHATS)
                                }
                            }
                        )
                    }

                    composable(
                        route = NexoraRoutes.CONVERSATION,
                        arguments = listOf(
                            navArgument("chatId") { type = NavType.StringType },
                            navArgument("peerUid") {
                                type = NavType.StringType
                                defaultValue = ""
                            }
                        )
                    ) { entry ->
                        val chatId = entry.arguments?.getString("chatId").orEmpty()
                        val peerUidArg = entry.arguments?.getString("peerUid").orEmpty().ifBlank { null }
                        ConversationScreen(
                            chatId = chatId,
                            initialPeerUid = peerUidArg,
                            currentUid = uid,
                            currentUserName = currentUserName,
                            chatPrefs = chatListState.chatPrefsById[chatId],
                            blockedUids = chatListState.blockedUids,
                            onUpdatePref = { pinned, archived, muted ->
                                chatListViewModel.updateChatPref(chatId, pinned, archived, muted)
                            },
                            onOpenChatInfo = { id ->
                                navController.navigate(NexoraRoutes.chatInfo(id))
                            },
                            onOpenGroupInfo = { id ->
                                navController.navigate(NexoraRoutes.groupInfo(id))
                            },
                            onOpenWallpaper = { id ->
                                navController.navigate(NexoraRoutes.chatWallpaper(id))
                            },
                            onOpenMediaGallery = { id ->
                                navController.navigate(NexoraRoutes.chatMedia(id))
                            },
                            onClearChat = { onDone ->
                                chatListViewModel.clearChatForUser(chatId, onDone)
                            },
                            onReportUser = { reportedUid, reason, onDone ->
                                chatListViewModel.reportUser(reportedUid, chatId, reason, onDone)
                            },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable(
                        route = NexoraRoutes.CHAT_INFO,
                        arguments = listOf(navArgument("chatId") { type = NavType.StringType })
                    ) { entry ->
                        val chatId = entry.arguments?.getString("chatId").orEmpty()
                        ChatInfoScreen(
                            chatId = chatId,
                            currentUid = uid,
                            chatPrefs = chatListState.chatPrefsById[chatId],
                            blockedUids = chatListState.blockedUids,
                            onUpdatePref = { pinned, archived, muted ->
                                chatListViewModel.updateChatPref(chatId, pinned, archived, muted)
                            },
                            onOpenWallpaper = {
                                navController.navigate(NexoraRoutes.chatWallpaper(chatId))
                            },
                            onOpenMediaGallery = {
                                navController.navigate(NexoraRoutes.chatMedia(chatId))
                            },
                            onClearChat = { onDone ->
                                chatListViewModel.clearChatForUser(chatId, onDone)
                            },
                            onReportUser = { reportedUid, reason, onDone ->
                                chatListViewModel.reportUser(reportedUid, chatId, reason, onDone)
                            },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable(
                        route = NexoraRoutes.GROUP_INFO,
                        arguments = listOf(navArgument("chatId") { type = NavType.StringType })
                    ) { entry ->
                        val chatId = entry.arguments?.getString("chatId").orEmpty()
                        GroupInfoScreen(
                            chatId = chatId,
                            currentUid = uid,
                            chatPrefs = chatListState.chatPrefsById[chatId],
                            onUpdatePref = { pinned, archived, muted ->
                                chatListViewModel.updateChatPref(chatId, pinned, archived, muted)
                            },
                            onOpenWallpaper = {
                                navController.navigate(NexoraRoutes.chatWallpaper(chatId))
                            },
                            onOpenMediaGallery = {
                                navController.navigate(NexoraRoutes.chatMedia(chatId))
                            },
                            onClearChat = { onDone ->
                                chatListViewModel.clearChatForUser(chatId, onDone)
                            },
                            onBack = { navController.popBackStack() },
                            onLeftGroup = {
                                navController.popBackStack(NexoraRoutes.CHATS, inclusive = false)
                            }
                        )
                    }

                    composable(
                        route = NexoraRoutes.CHAT_WALLPAPER,
                        arguments = listOf(navArgument("chatId") { type = NavType.StringType })
                    ) { entry ->
                        val chatId = entry.arguments?.getString("chatId").orEmpty()
                        val chatObj = chatListState.chats.find { it.chatId == chatId }
                        val chatTitle = if (chatObj?.type == "group") {
                            chatObj.name ?: "Group Chat"
                        } else {
                            val peerId = chatObj?.members?.firstOrNull { it != uid }
                            peerId?.let { chatListState.peersByUid[it]?.displayName } ?: "Conversation"
                        }
                        ChatWallpaperScreen(
                            chatTitle = chatTitle,
                            chatPrefs = chatListState.chatPrefsById[chatId],
                            onApplyPresetOrColor = { type, color, imageUrl, onDone ->
                                chatListViewModel.updateChatWallpaper(chatId, type, color, imageUrl, onDone)
                            },
                            onUploadCustomImage = { bytes, mime, onProg, onDone ->
                                chatListViewModel.uploadCustomChatWallpaper(chatId, bytes, mime, onProg, onDone)
                            },
                            onResetDefault = { onDone ->
                                chatListViewModel.resetChatWallpaper(chatId, onDone)
                            },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable(
                        route = NexoraRoutes.CHAT_MEDIA,
                        arguments = listOf(navArgument("chatId") { type = NavType.StringType })
                    ) { entry ->
                        val chatId = entry.arguments?.getString("chatId").orEmpty()
                        val chatObj = chatListState.chats.find { it.chatId == chatId }
                        val chatTitle = if (chatObj?.type == "group") {
                            chatObj.name ?: "Group Chat"
                        } else {
                            val peerId = chatObj?.members?.firstOrNull { it != uid }
                            peerId?.let { chatListState.peersByUid[it]?.displayName } ?: "Conversation"
                        }
                        ChatMediaGalleryScreen(
                            chatId = chatId,
                            chatTitle = chatTitle,
                            currentUid = uid,
                            peersByUid = chatListState.peersByUid,
                            clearedAtMillis = chatListState.chatPrefsById[chatId]?.clearedAtMillis,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable(NexoraRoutes.CONTACTS) {
                        ContactsScreen(
                            currentUid = uid,
                            onOpenConversation = { chatId, peerUid ->
                                navController.navigate(NexoraRoutes.conversation(chatId, peerUid))
                            }
                        )
                    }

                    composable(NexoraRoutes.PROFILE) {
                        ProfileScreen(
                            uiState = authState,
                            onUpdateProfile = { name, bio, username ->
                                authViewModel.updateProfile(name, bio, username)
                            },
                            onUploadPhoto = { bytes, mimeType ->
                                authViewModel.uploadProfilePhoto(bytes, mimeType)
                            },
                            onResendVerification = { authViewModel.resendVerificationEmail() },
                            onRefreshVerification = { authViewModel.refreshEmailVerification() },
                            onLogout = performLogout
                        )
                    }

                    composable(NexoraRoutes.SETTINGS) {
                        SettingsScreen(
                            uiState = authState,
                            blockedUids = chatListState.blockedUids,
                            peersByUid = chatListState.peersByUid,
                            registeredDevices = registeredDevices,
                            onUnblockUser = { targetUid -> chatListViewModel.unblockUser(targetUid) },
                            onRemoveDevice = { deviceId ->
                                scope.launch {
                                    runCatching { PushNotificationManager.removeDevice(uid, deviceId) }
                                }
                            },
                            themeMode = themeMode,
                            onThemeModeChange = { themeMode = it },
                            onLogout = performLogout
                        )
                    }
                }
            }
        }
    }
}
