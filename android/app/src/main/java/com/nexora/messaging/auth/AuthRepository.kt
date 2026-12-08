package com.nexora.messaging.auth

import android.net.Uri
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.userProfileChangeRequest
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.storage.FirebaseStorage
import com.google.firebase.storage.StorageException
import com.google.firebase.storage.StorageMetadata
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class UsernameTakenException : Exception("That username is already taken. Please choose another.")

object AuthValidation {
    private val usernameRegex = Regex("^[A-Za-z0-9_.]{3,30}$")
    private val emailRegex = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")
    val allowedAvatarMimeTypes = setOf("image/jpeg", "image/png", "image/webp")
    const val MAX_AVATAR_BYTES = 5 * 1024 * 1024

    fun validateDisplayName(value: String): String? {
        val trimmed = value.trim()
        return if (trimmed.isEmpty() || trimmed.length > 80) {
            "Display name must be between 1 and 80 characters."
        } else null
    }

    fun validateUsername(value: String): String? {
        val trimmed = value.trim()
        return if (!usernameRegex.matches(trimmed)) {
            "Username must be 3-30 characters (letters, numbers, underscores, or dots)."
        } else null
    }

    fun validateEmail(value: String): String? {
        val trimmed = value.trim()
        return if (trimmed.isEmpty() || !emailRegex.matches(trimmed)) {
            "Enter a valid email address."
        } else null
    }

    fun validatePassword(value: String): String? =
        if (value.length < 8) "Password must be at least 8 characters." else null

    fun validateBio(value: String): String? =
        if (value.length > 250) "Bio must be 250 characters or fewer." else null

    fun mapError(error: Throwable): String {
        if (error is UsernameTakenException) return error.message ?: "Username is already taken."

        if (error is FirebaseAuthException) {
            return when (error.errorCode) {
                "ERROR_EMAIL_ALREADY_IN_USE" -> "An account with this email already exists."
                "ERROR_INVALID_EMAIL" -> "Please enter a valid email address."
                "ERROR_WRONG_PASSWORD", "ERROR_USER_NOT_FOUND", "ERROR_INVALID_CREDENTIAL" ->
                    "Invalid email or password."
                "ERROR_WEAK_PASSWORD" -> "Password is too weak. Use at least 8 characters."
                "ERROR_TOO_MANY_REQUESTS" -> "Too many attempts. Please wait a moment and try again."
                "ERROR_OPERATION_NOT_ALLOWED", "CONFIGURATION_NOT_FOUND" ->
                    "Firebase Authentication is not enabled yet. Enable Email/Password in Firebase Console -> Authentication -> Sign-in method."
                else -> error.localizedMessage ?: "Authentication failed."
            }
        }

        if (error is StorageException) {
            return when (error.errorCode) {
                StorageException.ERROR_NOT_AUTHORIZED ->
                    "Upload rejected by Storage security rules (check image type and 5 MB limit)."
                StorageException.ERROR_BUCKET_NOT_FOUND, StorageException.ERROR_OBJECT_NOT_FOUND ->
                    "Firebase Storage bucket is unavailable (cloud Storage requires Blaze plan or start the local Storage Emulator)."
                else -> error.localizedMessage ?: "Profile photo upload failed."
            }
        }

        return error.localizedMessage ?: "An unexpected error occurred."
    }
}

class AuthRepository(
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
    private val firestore: FirebaseFirestore = FirebaseFirestore.getInstance(),
    private val storage: FirebaseStorage = FirebaseStorage.getInstance()
) {

    fun currentUser(): FirebaseUser? = auth.currentUser

    fun observeAuthState(): Flow<FirebaseUser?> = callbackFlow {
        val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
            trySend(firebaseAuth.currentUser)
        }
        auth.addAuthStateListener(listener)
        awaitClose { auth.removeAuthStateListener(listener) }
    }

    fun observeUserProfile(uid: String): Flow<UserProfile?> = callbackFlow {
        val registration = firestore.collection("users").document(uid)
            .addSnapshotListener { snapshot, _ ->
                trySend(snapshot?.toUserProfile())
            }
        awaitClose { registration.remove() }
    }

    /**
     * Registers a Firebase Auth user, atomically reserves a unique lowercase username
     * via Firestore transaction, creates users/{uid} (never storing passwords), and sends
     * an email verification link. Rolls back the Auth user if the username claim fails.
     */
    suspend fun register(
        displayName: String,
        username: String,
        email: String,
        password: String
    ): FirebaseUser {
        val cleanName = displayName.trim()
        val cleanUsername = username.trim()
        val usernameLower = cleanUsername.lowercase()
        val cleanEmail = email.trim()

        val err = AuthValidation.validateDisplayName(cleanName)
            ?: AuthValidation.validateUsername(cleanUsername)
            ?: AuthValidation.validateEmail(cleanEmail)
            ?: AuthValidation.validatePassword(password)
        if (err != null) throw IllegalArgumentException(err)

        val result = auth.createUserWithEmailAndPassword(cleanEmail, password).await()
        val createdUser = result.user ?: throw IllegalStateException("Failed to create account.")

        try {
            firestore.runTransaction { tx ->
                val usernameRef = firestore.collection("usernames").document(usernameLower)
                val existing = tx.get(usernameRef)
                if (existing.exists()) {
                    throw UsernameTakenException()
                }

                val now = FieldValue.serverTimestamp()
                tx.set(
                    usernameRef,
                    mapOf(
                        "uid" to createdUser.uid,
                        "username" to cleanUsername,
                        "usernameLower" to usernameLower,
                        "createdAt" to now
                    )
                )

                tx.set(
                    firestore.collection("users").document(createdUser.uid),
                    mapOf(
                        "uid" to createdUser.uid,
                        "username" to cleanUsername,
                        "usernameLower" to usernameLower,
                        "displayName" to cleanName,
                        "email" to cleanEmail,
                        "photoUrl" to null,
                        "bio" to "",
                        "isOnline" to true,
                        "settings" to mapOf(
                            "readReceipts" to true,
                            "lastSeenVisibility" to "everyone",
                            "notificationsEnabled" to true
                        ),
                        "createdAt" to now,
                        "updatedAt" to now,
                        "lastSeen" to now
                    )
                )
            }.await()
        } catch (txError: Throwable) {
            runCatching { createdUser.delete().await() }
                .onFailure { auth.signOut() }
            throw txError
        }

        createdUser.updateProfile(
            userProfileChangeRequest { this.displayName = cleanName }
        ).await()

        runCatching { createdUser.sendEmailVerification().await() }
        return createdUser
    }

    suspend fun login(email: String, password: String): FirebaseUser {
        val cleanEmail = email.trim()
        val err = AuthValidation.validateEmail(cleanEmail)
            ?: AuthValidation.validatePassword(password)
        if (err != null) throw IllegalArgumentException(err)

        val result = auth.signInWithEmailAndPassword(cleanEmail, password).await()
        val signedIn = result.user ?: throw IllegalStateException("Sign in failed.")

        runCatching {
            val userRef = firestore.collection("users").document(signedIn.uid)
            val snap = userRef.get().await()
            if (snap.exists()) {
                userRef.update(
                    mapOf(
                        "isOnline" to true,
                        "lastSeen" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
        }
        return signedIn
    }

    suspend fun logout() {
        val uid = auth.currentUser?.uid
        if (uid != null) {
            runCatching {
                val userRef = firestore.collection("users").document(uid)
                if (userRef.get().await().exists()) {
                    userRef.update(
                        mapOf(
                            "isOnline" to false,
                            "lastSeen" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                }
            }
        }
        auth.signOut()
    }

    suspend fun sendPasswordReset(email: String) {
        val cleanEmail = email.trim()
        val err = AuthValidation.validateEmail(cleanEmail)
        if (err != null) throw IllegalArgumentException(err)
        auth.sendPasswordResetEmail(cleanEmail).await()
    }

    suspend fun resendEmailVerification() {
        val user = auth.currentUser ?: throw IllegalStateException("Not signed in.")
        user.sendEmailVerification().await()
    }

    suspend fun reloadUser(): Boolean {
        val user = auth.currentUser ?: return false
        user.reload().await()
        return user.isEmailVerified
    }

    suspend fun updateProfile(
        uid: String,
        displayName: String,
        bio: String,
        newUsername: String,
        currentUsernameLower: String?
    ) {
        val cleanName = displayName.trim()
        val cleanBio = bio.trim()
        val cleanUsername = newUsername.trim()
        val nextLower = cleanUsername.lowercase()

        val err = AuthValidation.validateDisplayName(cleanName)
            ?: AuthValidation.validateBio(cleanBio)
            ?: AuthValidation.validateUsername(cleanUsername)
        if (err != null) throw IllegalArgumentException(err)

        val usernameChanged = !currentUsernameLower.isNullOrBlank() && nextLower != currentUsernameLower

        if (usernameChanged) {
            firestore.runTransaction { tx ->
                val newRef = firestore.collection("usernames").document(nextLower)
                val oldRef = firestore.collection("usernames").document(currentUsernameLower!!)
                val userRef = firestore.collection("users").document(uid)

                val newSnap = tx.get(newRef)
                if (newSnap.exists() && newSnap.getString("uid") != uid) {
                    throw UsernameTakenException()
                }

                val now = FieldValue.serverTimestamp()
                tx.delete(oldRef)
                tx.set(
                    newRef,
                    mapOf(
                        "uid" to uid,
                        "username" to cleanUsername,
                        "usernameLower" to nextLower,
                        "createdAt" to now
                    )
                )
                tx.update(
                    userRef,
                    mapOf(
                        "displayName" to cleanName,
                        "bio" to cleanBio,
                        "username" to cleanUsername,
                        "usernameLower" to nextLower,
                        "updatedAt" to now,
                        "lastSeen" to now
                    )
                )
            }.await()
        } else {
            firestore.collection("users").document(uid).update(
                mapOf(
                    "displayName" to cleanName,
                    "bio" to cleanBio,
                    "username" to cleanUsername,
                    "updatedAt" to FieldValue.serverTimestamp(),
                    "lastSeen" to FieldValue.serverTimestamp()
                )
            ).await()
        }

        auth.currentUser?.takeIf { it.uid == uid }?.updateProfile(
            userProfileChangeRequest { this.displayName = cleanName }
        )?.await()
    }

    suspend fun uploadProfilePhoto(
        uid: String,
        imageBytes: ByteArray,
        mimeType: String,
        onProgress: (Int) -> Unit = {}
    ): String {
        if (mimeType !in AuthValidation.allowedAvatarMimeTypes) {
            throw IllegalArgumentException("Please choose a JPEG, PNG, or WebP image.")
        }
        if (imageBytes.isEmpty() || imageBytes.size > AuthValidation.MAX_AVATAR_BYTES) {
            throw IllegalArgumentException("Profile photo must be 5 MB or smaller.")
        }

        val ext = when (mimeType) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            else -> "jpg"
        }
        val path = "avatars/$uid/avatar_${System.currentTimeMillis()}.$ext"
        val ref = storage.reference.child(path)
        val metadata = StorageMetadata.Builder().setContentType(mimeType).build()

        onProgress(0)
        val uploadTask = ref.putBytes(imageBytes, metadata)
        uploadTask.addOnProgressListener { snap ->
            if (snap.totalByteCount > 0L) {
                val pct = ((snap.bytesTransferred * 100L) / snap.totalByteCount)
                    .toInt()
                    .coerceIn(0, 100)
                onProgress(pct)
            }
        }
        uploadTask.await()
        onProgress(100)
        val rawUrl = ref.downloadUrl.await().toString()
        val downloadUrl = com.nexora.messaging.firebase.FirebaseEmulatorConfig.canonicalizeUploadedUrl(rawUrl)

        firestore.collection("users").document(uid).update(
            mapOf(
                "photoUrl" to downloadUrl,
                "updatedAt" to FieldValue.serverTimestamp(),
                "lastSeen" to FieldValue.serverTimestamp()
            )
        ).await()

        auth.currentUser?.takeIf { it.uid == uid }?.updateProfile(
            userProfileChangeRequest { photoUri = Uri.parse(downloadUrl) }
        )?.await()

        return downloadUrl
    }

    private fun DocumentSnapshot.toUserProfile(): UserProfile? {
        if (!exists()) return null
        val settingsMap = get("settings") as? Map<*, *>
        return UserProfile(
            uid = getString("uid") ?: id,
            username = getString("username").orEmpty(),
            usernameLower = getString("usernameLower").orEmpty(),
            displayName = getString("displayName").orEmpty(),
            email = getString("email").orEmpty(),
            photoUrl = getString("photoUrl"),
            bio = getString("bio").orEmpty(),
            readReceiptsEnabled = (settingsMap?.get("readReceipts") as? Boolean) ?: true,
            notificationsEnabled = (settingsMap?.get("notificationsEnabled") as? Boolean) ?: true,
            createdAtMillis = getTimestamp("createdAt")?.toDate()?.time,
            updatedAtMillis = getTimestamp("updatedAt")?.toDate()?.time,
            lastSeenMillis = getTimestamp("lastSeen")?.toDate()?.time
        )
    }
}
