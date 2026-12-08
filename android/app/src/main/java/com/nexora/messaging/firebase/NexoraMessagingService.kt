package com.nexora.messaging.firebase

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.nexora.messaging.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Firebase Cloud Messaging service integrated with nexora-messaging-app.
 * - Persists refreshed multi-device tokens under users/{uid}/devices/{deviceId}
 * - Respects muted conversations, global notification preferences, and active chat state
 * - Deep-links notification taps directly into the target ConversationScreen
 */
class NexoraMessagingService : FirebaseMessagingService() {

    companion object {
        const val CHANNEL_ID = "nexora_messages"
        const val CHANNEL_NAME = "NEXORA Messages"
        const val ACTION_OPEN_CHAT = "NEXORA_OPEN_CHAT"
        const val EXTRA_CHAT_ID = "chatId"
    }

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
        serviceScope.launch {
            runCatching {
                PushNotificationManager.registerDeviceToken(
                    context = applicationContext,
                    uid = uid,
                    explicitToken = token
                )
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val title = message.notification?.title ?: message.data["title"] ?: "NEXORA"
        val body = message.notification?.body ?: message.data["body"] ?: "New message"
        val chatId = message.data["chatId"].orEmpty()
        val uid = FirebaseAuth.getInstance().currentUser?.uid

        serviceScope.launch {
            if (!uid.isNullOrBlank() && chatId.isNotBlank()) {
                val suppress = PushNotificationManager.shouldSuppressNotification(uid, chatId)
                if (suppress) return@launch
            }
            showNotification(chatId, title, body)
        }
    }

    private fun showNotification(chatId: String, title: String, body: String) {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            )
            manager.createNotificationChannel(channel)
        }

        val tapIntent = Intent(this, MainActivity::class.java).apply {
            action = ACTION_OPEN_CHAT
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (chatId.isNotBlank()) {
                putExtra(EXTRA_CHAT_ID, chatId)
            }
        }

        val requestCode = if (chatId.isNotBlank()) chatId.hashCode() else 0
        val pendingIntent = PendingIntent.getActivity(
            this,
            requestCode,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_email)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .build()

        manager.notify(requestCode, notification)
    }
}
