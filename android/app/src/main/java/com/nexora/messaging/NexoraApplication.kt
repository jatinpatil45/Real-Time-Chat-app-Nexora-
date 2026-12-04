package com.nexora.messaging

import android.app.Application
import com.nexora.messaging.firebase.FirebaseEmulatorConfig

class NexoraApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        FirebaseEmulatorConfig.connectIfDebug(
            isDebugBuild = BuildConfig.DEBUG,
            useEmulators = BuildConfig.USE_FIREBASE_EMULATORS
        )
    }
}
