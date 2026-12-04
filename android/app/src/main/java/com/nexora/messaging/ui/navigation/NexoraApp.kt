package com.nexora.messaging.ui.navigation

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.PeopleOutline
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.nexora.messaging.ui.screens.ChatListScreen
import com.nexora.messaging.ui.screens.ContactsScreen
import com.nexora.messaging.ui.screens.ConversationScreen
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
    const val CONVERSATION = "conversation/{chatId}"

    fun conversation(chatId: String): String = "conversation/$chatId"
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
fun NexoraApp() {
    var themeMode by rememberSaveable { mutableStateOf(ThemeMode.SYSTEM) }

    NexoraTheme(themeMode = themeMode) {
        val colors = NexoraThemeDefaults.colors
        val navController = rememberNavController()
        val backStackEntry by navController.currentBackStackEntryAsState()
        val currentRoute = backStackEntry?.destination?.route

        val showBottomBar = currentRoute in setOf(
            NexoraRoutes.CHATS,
            NexoraRoutes.CONTACTS,
            NexoraRoutes.PROFILE,
            NexoraRoutes.SETTINGS
        )

        val toggleTheme: () -> Unit = {
            themeMode = if (colors.isDark) ThemeMode.LIGHT else ThemeMode.DARK
        }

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
                                    navController.navigate(tab.route) {
                                        popUpTo(navController.graph.findStartDestination().id) {
                                            saveState = true
                                        }
                                        launchSingleTop = true
                                        restoreState = true
                                    }
                                },
                                icon = {
                                    Icon(imageVector = tab.icon, contentDescription = tab.label)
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
                    composable(NexoraRoutes.LOGIN) {
                        LoginScreen(
                            onToggleTheme = toggleTheme,
                            onNavigateToRegister = { navController.navigate(NexoraRoutes.REGISTER) },
                            onOpenWorkspacePreview = {
                                navController.navigate(NexoraRoutes.CHATS) {
                                    popUpTo(NexoraRoutes.LOGIN) { inclusive = true }
                                }
                            }
                        )
                    }

                    composable(NexoraRoutes.REGISTER) {
                        RegisterScreen(
                            onToggleTheme = toggleTheme,
                            onNavigateToLogin = { navController.navigate(NexoraRoutes.LOGIN) },
                            onOpenWorkspacePreview = {
                                navController.navigate(NexoraRoutes.CHATS) {
                                    popUpTo(NexoraRoutes.REGISTER) { inclusive = true }
                                }
                            }
                        )
                    }

                    composable(NexoraRoutes.CHATS) {
                        ChatListScreen(
                            onOpenConversation = { chatId ->
                                navController.navigate(NexoraRoutes.conversation(chatId))
                            },
                            onNewChatClick = { navController.navigate(NexoraRoutes.CONTACTS) },
                            onToggleTheme = toggleTheme
                        )
                    }

                    composable(
                        route = NexoraRoutes.CONVERSATION,
                        arguments = listOf(navArgument("chatId") { type = NavType.StringType })
                    ) { entry ->
                        val chatId = entry.arguments?.getString("chatId").orEmpty()
                        ConversationScreen(
                            chatId = chatId,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable(NexoraRoutes.CONTACTS) {
                        ContactsScreen(
                            onOpenConversation = { chatId ->
                                navController.navigate(NexoraRoutes.conversation(chatId))
                            }
                        )
                    }

                    composable(NexoraRoutes.PROFILE) {
                        ProfileScreen(
                            onOpenLoginPreview = { navController.navigate(NexoraRoutes.LOGIN) }
                        )
                    }

                    composable(NexoraRoutes.SETTINGS) {
                        SettingsScreen(
                            themeMode = themeMode,
                            onThemeModeChange = { themeMode = it },
                            onOpenLoginPreview = { navController.navigate(NexoraRoutes.LOGIN) },
                            onOpenRegisterPreview = { navController.navigate(NexoraRoutes.REGISTER) }
                        )
                    }
                }
            }
        }
    }
}
