package com.nexora.messaging.firebase

import android.content.Context
import android.os.Build
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.nexora.messaging.BuildConfig
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import java.util.UUID

data class RegisteredDevice(
    val deviceId: String = "",
    val token: String = "",
    val platform: String = "android",
    val deviceName: String = "",
    val appVersion: String = "",
    val notificationsEnabled: Boolean = true
)

object ActiveChatTracker {
    @Volatile
    var currentChatId: String? = null
}

object PushNotificationManager {
    private const val PREFS_NAME = "nexora_push_prefs"
    private const val KEY_DEVICE_ID = "device_id"

    fun getOrCreateDeviceId(context: Context): String {
        val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val existing = prefs.getString(KEY_DEVICE_ID, null)
        if (!existing.isNullOrBlank() && existing.length >= 8) {
            return existing
        }
        val generated = "android_${UUID.randomUUID().toString().replace("-", "").take(20)}"
        prefs.edit().putString(KEY_DEVICE_ID, generated).apply()
        return generated
    }

    suspend fun registerDeviceToken(
        context: Context,
        uid: String,
        explicitToken: String? = null,
        firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
    ): String? {
        val token = explicitToken?.takeIf { it.length >= 10 }
            ?: runCatching { FirebaseMessaging.getInstance().token.await() }.getOrNull()
            ?: return null

        val deviceId = getOrCreateDeviceId(context)
        val deviceRef = firestore.collection("users")
            .document(uid)
            .collection("devices")
            .document(deviceId)

        val existing = runCatching { deviceRef.get().await() }.getOrNull()
        val now = FieldValue.serverTimestamp()

        val payload = mutableMapOf<String, Any>(
            "token" to token,
            "platform" to "android",
            "deviceName" to "${Build.MANUFACTURER} ${Build.MODEL}".trim().take(120),
            "appVersion" to BuildConfig.VERSION_NAME.take(40),
            "notificationsEnabled" to (existing?.getBoolean("notificationsEnabled") ?: true),
            "updatedAt" to now
        )
        if (existing == null || !existing.exists()) {
            payload["createdAt"] = now
        }

        deviceRef.set(payload, SetOptions.merge()).await()
        return token
    }

    /**
     * Removes ONLY this installation's FCM registration on sign-out so other Web/Android
     * devices signed into the same account continue receiving push notifications.
     */
    suspend fun unregisterCurrentDevice(
        context: Context,
        uid: String,
        firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
    ) {
        val deviceId = getOrCreateDeviceId(context)
        runCatching {
            firestore.collection("users")
                .document(uid)
                .collection("devices")
                .document(deviceId)
                .delete()
                .await()
        }
        runCatching { FirebaseMessaging.getInstance().deleteToken().await() }
    }

    suspend fun removeDevice(
        uid: String,
        deviceId: String,
        firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
    ) {
        firestore.collection("users")
            .document(uid)
            .collection("devices")
            .document(deviceId)
            .delete()
            .await()
    }

    fun observeUserDevices(
        uid: String,
        firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
    ): Flow<List<RegisteredDevice>> = callbackFlow {
        val registration = firestore.collection("users")
            .document(uid)
            .collection("devices")
            .addSnapshotListener { snap, _ ->
                val list = snap?.documents?.map { d ->
                    RegisteredDevice(
                        deviceId = d.id,
                        token = d.getString("token").orEmpty(),
                        platform = d.getString("platform") ?: "android",
                        deviceName = d.getString("deviceName").orEmpty(),
                        appVersion = d.getString("appVersion").orEmpty(),
                        notificationsEnabled = d.getBoolean("notificationsEnabled") ?: true
                    )
                }.orEmpty()
                trySend(list)
            }
        awaitClose { registration.remove() }
    }

    suspend fun updateUserNotificationSettings(
        context: Context,
        uid: String,
        readReceipts: Boolean,
        notificationsEnabled: Boolean,
        firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
    ) {
        val now = FieldValue.serverTimestamp()
        firestore.collection("users")
            .document(uid)
            .update(
                mapOf(
                    "settings" to mapOf(
                        "readReceipts" to readReceipts,
                        "lastSeenVisibility" to "everyone",
                        "notificationsEnabled" to notificationsEnabled
                    ),
                    "updatedAt" to now
                )
            )
            .await()

        val deviceId = getOrCreateDeviceId(context)
        val deviceRef = firestore.collection("users")
            .document(uid)
            .collection("devices")
            .document(deviceId)
        val snap = runCatching { deviceRef.get().await() }.getOrNull()
        if (snap != null && snap.exists()) {
            deviceRef.update(
                mapOf(
                    "notificationsEnabled" to notificationsEnabled,
                    "updatedAt" to now
                )
            ).await()
        }
    }

    suspend fun shouldSuppressNotification(
        uid: String,
        chatId: String,
        firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
    ): Boolean {
        if (ActiveChatTracker.currentChatId == chatId) return true
        val pref = runCatching {
            firestore.collection("users").document(uid)
                .collection("chatPrefs").document(chatId)
                .get().await()
        }.getOrNull()
        if (pref != null && pref.exists() && pref.getBoolean("muted") == true) {
            return true
        }
        val userSnap = runCatching {
            firestore.collection("users").document(uid).get().await()
        }.getOrNull()
        val settings = userSnap?.get("settings") as? Map<*, *>
        if (settings?.get("notificationsEnabled") == false) {
            return true
        }
        return false
    }
}
