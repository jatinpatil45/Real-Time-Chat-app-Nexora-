package com.nexora.messaging.auth

data class UserProfile(
    val uid: String = "",
    val username: String = "",
    val usernameLower: String = "",
    val displayName: String = "",
    val email: String = "",
    val photoUrl: String? = null,
    val bio: String = "",
    val readReceiptsEnabled: Boolean = true,
    val lastSeenVisibility: String = "everyone",
    val notificationsEnabled: Boolean = true,
    val createdAtMillis: Long? = null,
    val updatedAtMillis: Long? = null,
    val lastSeenMillis: Long? = null
)
