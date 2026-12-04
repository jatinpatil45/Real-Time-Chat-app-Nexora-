package com.nexora.messaging.firebase

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.storage.FirebaseStorage

/**
 * Connects Android debug builds running on the Android Emulator to the host
 * machine's local Firebase Emulator Suite (10.0.2.2 maps to host 127.0.0.1).
 *
 * Ports match firebase.json:
 * - Auth:      9099
 * - Firestore: 8080
 * - RTDB:      9000
 * - Storage:   9199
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
}
