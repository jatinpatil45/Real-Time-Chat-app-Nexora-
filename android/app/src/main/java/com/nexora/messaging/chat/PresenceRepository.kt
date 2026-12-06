package com.nexora.messaging.chat

import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.DatabaseReference
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ServerValue
import com.google.firebase.database.ValueEventListener
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

interface PresenceSession {
    suspend fun stop()
}

class PresenceRepository(
    private val database: FirebaseDatabase = FirebaseDatabase.getInstance()
) {
    /**
     * Tracks live multi-device presence in Firebase Realtime Database (/presence/{uid}).
     * A user is considered online iff at least one device connection exists under
     * /presence/{uid}/connections. Server-side onDisconnect() cleans up ONLY this device's
     * connection so other active devices (e.g., Web) remain online.
     */
    fun startMultiDevicePresence(
        uid: String,
        platform: String = "android"
    ): PresenceSession {
        val connectedRef = database.getReference(".info/connected")
        val connectionsRef = database.getReference("presence/$uid/connections")
        val lastSeenRef = database.getReference("presence/$uid/lastSeen")

        var activeConnRef: DatabaseReference? = null
        var disposed = false

        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (disposed) return
                val connected = snapshot.getValue(Boolean::class.java) == true
                if (!connected) return

                val connRef = connectionsRef.push()
                activeConnRef = connRef

                connRef.onDisconnect().removeValue()
                lastSeenRef.onDisconnect().setValue(ServerValue.TIMESTAMP)

                connRef.setValue(
                    mapOf(
                        "platform" to platform,
                        "connectedAt" to ServerValue.TIMESTAMP
                    )
                )
                lastSeenRef.setValue(ServerValue.TIMESTAMP)
            }

            override fun onCancelled(error: DatabaseError) {
                // Presence errors must not crash the app
            }
        }

        connectedRef.addValueEventListener(listener)

        return object : PresenceSession {
            override suspend fun stop() {
                if (disposed) return
                disposed = true
                connectedRef.removeEventListener(listener)
                runCatching {
                    activeConnRef?.removeValue()?.await()
                    activeConnRef = null
                    lastSeenRef.setValue(ServerValue.TIMESTAMP).await()
                }
            }
        }
    }

    fun observeUserPresence(uid: String): Flow<ComputedPresence> = callbackFlow {
        val presenceRef = database.getReference("presence/$uid")
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val connectionsSnap = snapshot.child("connections")
                val activeDeviceCount = connectionsSnap.childrenCount.toInt()
                val lastSeen = snapshot.child("lastSeen").getValue(Long::class.java)
                trySend(
                    ComputedPresence(
                        isOnline = activeDeviceCount > 0,
                        activeDeviceCount = activeDeviceCount,
                        lastSeenMillis = lastSeen
                    )
                )
            }

            override fun onCancelled(error: DatabaseError) {
                trySend(ComputedPresence())
            }
        }
        presenceRef.addValueEventListener(listener)
        awaitClose { presenceRef.removeEventListener(listener) }
    }

    suspend fun syncChatMembersInRtdb(chatId: String, members: List<String>) {
        if (chatId.isBlank() || members.isEmpty()) return
        val payload = members.associateWith { true }
        runCatching {
            database.getReference("chatMembers/$chatId").setValue(payload).await()
        }
    }

    suspend fun addChatMembersInRtdb(chatId: String, uids: List<String>) {
        if (chatId.isBlank() || uids.isEmpty()) return
        val patch: Map<String, Any> = uids.associateWith { true }
        runCatching {
            database.getReference("chatMembers/$chatId").updateChildren(patch).await()
        }
    }

    suspend fun removeChatMemberInRtdb(chatId: String, uid: String) {
        if (chatId.isBlank() || uid.isBlank()) return
        runCatching {
            database.getReference("chatMembers/$chatId/$uid").removeValue().await()
        }
    }

    suspend fun setTypingStatus(
        chatId: String,
        uid: String,
        displayName: String,
        isTyping: Boolean
    ) {
        if (chatId.isBlank() || uid.isBlank()) return
        val typingRef = database.getReference("typing/$chatId/$uid")
        runCatching {
            if (isTyping) {
                typingRef.onDisconnect().removeValue()
                typingRef.setValue(
                    mapOf(
                        "isTyping" to true,
                        "displayName" to displayName.take(80),
                        "updatedAt" to ServerValue.TIMESTAMP
                    )
                ).await()
            } else {
                typingRef.removeValue().await()
            }
        }
    }

    fun observeTyping(chatId: String, excludeUid: String): Flow<List<String>> = callbackFlow {
        val typingRef = database.getReference("typing/$chatId")
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val now = System.currentTimeMillis()
                val names = mutableListOf<String>()
                for (child in snapshot.children) {
                    val uid = child.key ?: continue
                    if (uid == excludeUid) continue
                    val isTyping = child.child("isTyping").getValue(Boolean::class.java) == true
                    val updatedAt = child.child("updatedAt").getValue(Long::class.java) ?: now
                    val name = child.child("displayName").getValue(String::class.java)?.ifBlank { null }
                        ?: "Someone"
                    if (isTyping && now - updatedAt < 15_000L) {
                        names.add(name)
                    }
                }
                trySend(names)
            }

            override fun onCancelled(error: DatabaseError) {
                trySend(emptyList())
            }
        }
        typingRef.addValueEventListener(listener)
        awaitClose { typingRef.removeEventListener(listener) }
    }
}
