package com.nexora.messaging.ui.navigation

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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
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
import com.nexora.messaging.ui.components.NexoraLogo
import com.nexora.messaging.ui.screens.ChatListScreen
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

object NexoraRoutes {
    const val LOGIN = "login"
    const val REGISTER = "register"
    const val CHATS = "chats"
    const val CONTACTS = "contacts"
    const val PROFILE = "profile"
    const val SETTINGS = "settings"
    const val CREATE_GROUP = "create_group"
    const val CONVERSATION = "conversation/{chatId}"
    const val GROUP_INFO = "group_info/{chatId}"

    fun conversation(chatId: String): String = "conversation/$chatId"
    fun groupInfo(chatId: String): String = "group_info/$chatId"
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
    authViewModel: AuthViewModel = viewModel(),
    chatListViewModel: ChatListViewModel = viewModel()
) {
    var themeMode by rememberSaveable { mutableStateOf(ThemeMode.SYSTEM) }
    val authState by authViewModel.uiState.collectAsState()
    val chatListState by chatListViewModel.uiState.collectAsState()

    val currentUid = authState.firebaseUser?.uid
    LaunchedEffect(currentUid) {
        chatListViewModel.bindUser(currentUid)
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
                        arguments = listOf(navArgument("chatId") { type = NavType.StringType })
                    ) { entry ->
                        val chatId = entry.arguments?.getString("chatId").orEmpty()
                        ConversationScreen(
                            chatId = chatId,
                            currentUid = uid,
                            currentUserName = currentUserName,
                            chatPrefs = chatListState.chatPrefsById[chatId],
                            blockedUids = chatListState.blockedUids,
                            onUpdatePref = { pinned, archived, muted ->
                                chatListViewModel.updateChatPref(chatId, pinned, archived, muted)
                            },
                            onOpenGroupInfo = { id ->
                                navController.navigate(NexoraRoutes.groupInfo(id))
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
                            onBack = { navController.popBackStack() },
                            onLeftGroup = {
                                navController.popBackStack(NexoraRoutes.CHATS, inclusive = false)
                            }
                        )
                    }

                    composable(NexoraRoutes.CONTACTS) {
                        ContactsScreen(
                            currentUid = uid,
                            onOpenConversation = { chatId ->
                                navController.navigate(NexoraRoutes.conversation(chatId))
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
                            onLogout = { authViewModel.logout() }
                        )
                    }

                    composable(NexoraRoutes.SETTINGS) {
                        SettingsScreen(
                            uiState = authState,
                            blockedUids = chatListState.blockedUids,
                            peersByUid = chatListState.peersByUid,
                            onUnblockUser = { targetUid -> chatListViewModel.unblockUser(targetUid) },
                            themeMode = themeMode,
                            onThemeModeChange = { themeMode = it },
                            onLogout = { authViewModel.logout() }
                        )
                    }
                }
            }
        }
    }
}
