package com.nexora.messaging.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.FirebaseUser
import com.nexora.messaging.BuildConfig
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AuthUiState(
    val isInitializing: Boolean = true,
    val firebaseUser: FirebaseUser? = null,
    val profile: UserProfile? = null,
    val emailVerified: Boolean = false,
    val isEmulatorMode: Boolean = BuildConfig.DEBUG && BuildConfig.USE_FIREBASE_EMULATORS,
    val isSubmitting: Boolean = false,
    val isUploadingPhoto: Boolean = false,
    val errorMessage: String? = null,
    val successMessage: String? = null
)

class AuthViewModel(
    private val repository: AuthRepository = AuthRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(AuthUiState())
    val uiState: StateFlow<AuthUiState> = _uiState.asStateFlow()

    private var profileJob: Job? = null

    init {
        viewModelScope.launch {
            repository.observeAuthState().collect { user ->
                profileJob?.cancel()
                if (user == null) {
                    _uiState.update {
                        it.copy(
                            isInitializing = false,
                            firebaseUser = null,
                            profile = null,
                            emailVerified = false,
                            isSubmitting = false,
                            isUploadingPhoto = false
                        )
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            firebaseUser = user,
                            emailVerified = user.isEmailVerified
                        )
                    }
                    profileJob = launch {
                        repository.observeUserProfile(user.uid).collect { profile ->
                            _uiState.update {
                                it.copy(
                                    isInitializing = false,
                                    profile = profile
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    fun clearMessages() {
        _uiState.update { it.copy(errorMessage = null, successMessage = null) }
    }

    fun login(email: String, password: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, errorMessage = null, successMessage = null) }
            runCatching { repository.login(email, password) }
                .onSuccess {
                    _uiState.update { it.copy(isSubmitting = false) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSubmitting = false, errorMessage = AuthValidation.mapError(err))
                    }
                }
        }
    }

    fun register(displayName: String, username: String, email: String, password: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, errorMessage = null, successMessage = null) }
            runCatching { repository.register(displayName, username, email, password) }
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            successMessage = "Account created and verification email sent."
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSubmitting = false, errorMessage = AuthValidation.mapError(err))
                    }
                }
        }
    }

    fun sendPasswordReset(email: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, errorMessage = null, successMessage = null) }
            runCatching { repository.sendPasswordReset(email) }
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            successMessage = "Password reset link sent to ${email.trim()}."
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSubmitting = false, errorMessage = AuthValidation.mapError(err))
                    }
                }
        }
    }

    fun resendVerificationEmail() {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, errorMessage = null, successMessage = null) }
            runCatching { repository.resendEmailVerification() }
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            successMessage = "Verification email sent. Check your inbox (or Emulator logs)."
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSubmitting = false, errorMessage = AuthValidation.mapError(err))
                    }
                }
        }
    }

    fun refreshEmailVerification() {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, errorMessage = null, successMessage = null) }
            runCatching { repository.reloadUser() }
                .onSuccess { verified ->
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            emailVerified = verified,
                            successMessage = if (verified) "Email address verified!" else null,
                            errorMessage = if (!verified) "Email is not verified yet." else null
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSubmitting = false, errorMessage = AuthValidation.mapError(err))
                    }
                }
        }
    }

    fun updateProfile(displayName: String, bio: String, username: String) {
        val state = _uiState.value
        val uid = state.firebaseUser?.uid ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, errorMessage = null, successMessage = null) }
            runCatching {
                repository.updateProfile(
                    uid = uid,
                    displayName = displayName,
                    bio = bio,
                    newUsername = username,
                    currentUsernameLower = state.profile?.usernameLower
                )
            }
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            successMessage = "Profile saved and synced to Cloud Firestore."
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSubmitting = false, errorMessage = AuthValidation.mapError(err))
                    }
                }
        }
    }

    fun uploadProfilePhoto(bytes: ByteArray, mimeType: String) {
        val uid = _uiState.value.firebaseUser?.uid ?: return
        viewModelScope.launch {
            _uiState.update {
                it.copy(isUploadingPhoto = true, errorMessage = null, successMessage = null)
            }
            runCatching { repository.uploadProfilePhoto(uid, bytes, mimeType) }
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isUploadingPhoto = false,
                            successMessage = "Profile photo uploaded to Firebase Storage."
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isUploadingPhoto = false,
                            errorMessage = AuthValidation.mapError(err)
                        )
                    }
                }
        }
    }

    fun logout() {
        viewModelScope.launch {
            runCatching { repository.logout() }
            _uiState.update {
                it.copy(errorMessage = null, successMessage = null)
            }
        }
    }
}
