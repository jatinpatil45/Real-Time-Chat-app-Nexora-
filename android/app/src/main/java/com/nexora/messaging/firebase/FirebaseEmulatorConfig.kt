package com.nexora.messaging.firebase

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.storage.FirebaseStorage
import com.nexora.messaging.BuildConfig

/**
 * Connects debug Android emulator builds to the host machine's local Firebase
 * Emulator Suite (10.0.2.2 -> host 127.0.0.1).
 */
object FirebaseEmulatorConfig {
    private const val EMULATOR_HOST = "10.0.2.2"
    private var configured = false

    fun connectIfDebug(isDebugBuild: Boolean, useEmulators: Boolean) {
        if (!isDebugBuild || !useEmulators || configured) return

        FirebaseAuth.getInstance().useEmulator(EMULATOR_HOST, 9099)
        FirebaseFirestore.getInstance().useEmulator(EMULATOR_HOST, 8080)
        FirebaseDatabase.getInstance().useEmulator(EMULATOR_HOST, 9000)
        FirebaseStorage.getInstance().useEmulator(EMULATOR_HOST, 9199)
        configured = true
    }

    /**
     * When running against the local Firebase Storage Emulator on an Android AVD,
     * download URLs created by Web use http://127.0.0.1:9199 which must be routed
     * via 10.0.2.2 inside the Android emulator. Production https:// URLs are untouched.
     */
    fun resolveStorageUrl(url: String?): String? {
        if (url.isNullOrBlank()) return url
        if (!BuildConfig.DEBUG || !BuildConfig.USE_FIREBASE_EMULATORS) return url
        return url
            .replace("http://127.0.0.1:9199/", "http://$EMULATOR_HOST:9199/")
            .replace("http://localhost:9199/", "http://$EMULATOR_HOST:9199/")
    }

    /**
     * Normalizes Android-emulator Storage URLs to 127.0.0.1:9199 when persisting to
     * Firestore so host-side Web browsers can directly load attachments uploaded from Android.
     */
    fun canonicalizeUploadedUrl(url: String): String {
        if (!BuildConfig.DEBUG || !BuildConfig.USE_FIREBASE_EMULATORS) return url
        return url.replace("http://$EMULATOR_HOST:9199/", "http://127.0.0.1:9199/")
    }
}
