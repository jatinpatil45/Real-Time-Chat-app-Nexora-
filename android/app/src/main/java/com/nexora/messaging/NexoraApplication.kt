package com.nexora.messaging

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.nexora.messaging.firebase.FirebaseEmulatorConfig
import com.nexora.messaging.firebase.NexoraMessagingService

class NexoraApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        FirebaseEmulatorConfig.connectIfDebug(
            isDebugBuild = BuildConfig.DEBUG,
            useEmulators = BuildConfig.USE_FIREBASE_EMULATORS
        )
        configureAppCheck()
        ensureNotificationChannel()
    }

    private fun configureAppCheck() {
        runCatching {
            val appCheck = FirebaseAppCheck.getInstance()
            if (BuildConfig.DEBUG) {
                // Uses DebugAppCheckProviderFactory (from debugImplementation) in debug builds
                val debugClass = Class.forName("com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory")
                val factory = debugClass.getMethod("getInstance").invoke(null)
                    as com.google.firebase.appcheck.AppCheckProviderFactory
                appCheck.installAppCheckProviderFactory(factory)
            } else {
                appCheck.installAppCheckProviderFactory(
                    PlayIntegrityAppCheckProviderFactory.getInstance()
                )
            }
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                NexoraMessagingService.CHANNEL_ID,
                NexoraMessagingService.CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Real-time NEXORA private and group message alerts"
            }
            manager.createNotificationChannel(channel)
        }
    }
}
