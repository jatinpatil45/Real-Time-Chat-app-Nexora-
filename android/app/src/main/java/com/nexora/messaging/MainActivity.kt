package com.nexora.messaging

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import com.nexora.messaging.firebase.NexoraMessagingService
import com.nexora.messaging.ui.navigation.NexoraApp
import kotlinx.coroutines.flow.MutableStateFlow

class MainActivity : ComponentActivity() {

    private val pendingNotificationChatId = MutableStateFlow<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleNotificationIntent(intent)

        setContent {
            val deepLinkChatId by pendingNotificationChatId.collectAsState()
            NexoraApp(
                pendingChatId = deepLinkChatId,
                onConsumePendingChatId = { pendingNotificationChatId.value = null }
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleNotificationIntent(intent)
    }

    private fun handleNotificationIntent(intent: Intent?) {
        val chatId = intent?.getStringExtra(NexoraMessagingService.EXTRA_CHAT_ID)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
        if (chatId != null) {
            pendingNotificationChatId.value = chatId
        }
    }
}
