package com.nexora.messaging.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.nexora.messaging.auth.AuthUiState
import com.nexora.messaging.auth.AuthValidation
import com.nexora.messaging.ui.components.NexoraLogo
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraSecondaryButton
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.components.NexoraTextField
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

@Composable
fun LoginScreen(
    uiState: AuthUiState,
    onLogin: (email: String, password: String) -> Unit,
    onSendPasswordReset: (email: String) -> Unit,
    onClearMessages: () -> Unit,
    onToggleTheme: () -> Unit,
    onNavigateToRegister: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var emailError by remember { mutableStateOf<String?>(null) }
    var passwordError by remember { mutableStateOf<String?>(null) }

    var resetMode by remember { mutableStateOf(false) }
    var resetEmail by remember { mutableStateOf("") }
    var resetEmailError by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            NexoraLogo(iconSize = 36.dp)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = colors.brandContainer
                ) {
                    Text(
                        text = if (uiState.isEmulatorMode) "Emulator" else "Cloud",
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.brandPrimary,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                    )
                }
                IconButton(onClick = onToggleTheme) {
                    Icon(
                        imageVector = if (colors.isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                        contentDescription = "Toggle Light or Dark theme",
                        tint = colors.textPrimary
                    )
                }
            }
        }

        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            color = colors.bgPanel,
            border = BorderStroke(1.dp, colors.border)
        ) {
            Column(
                modifier = Modifier.padding(22.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                if (!resetMode) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = "Welcome back",
                            style = MaterialTheme.typography.displaySmall,
                            color = colors.textPrimary
                        )
                        Text(
                            text = "Sign in with your NEXORA email and password.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textSecondary
                        )
                    }

                    NexoraTextField(
                        label = "Email address",
                        value = email,
                        onValueChange = { email = it },
                        placeholder = "name@company.com",
                        leadingIcon = Icons.Outlined.Email,
                        error = emailError,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email)
                    )

                    NexoraTextField(
                        label = "Password",
                        value = password,
                        onValueChange = { password = it },
                        placeholder = "Enter your password",
                        leadingIcon = Icons.Outlined.Lock,
                        error = passwordError,
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        trailingContent = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    imageVector = if (showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                    contentDescription = "Toggle password visibility",
                                    tint = colors.textSecondary
                                )
                            }
                        }
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        TextButton(
                            onClick = {
                                onClearMessages()
                                resetEmail = email
                                resetEmailError = null
                                resetMode = true
                            }
                        ) {
                            Text(text = "Forgot password?", color = colors.brandPrimary)
                        }
                    }

                    if (uiState.errorMessage != null) {
                        NexoraStatusBanner(message = uiState.errorMessage, isError = true)
                    }
                    if (uiState.successMessage != null) {
                        NexoraStatusBanner(message = uiState.successMessage, isError = false)
                    }

                    NexoraPrimaryButton(
                        text = if (uiState.isSubmitting) "Signing in..." else "Sign In",
                        enabled = !uiState.isSubmitting,
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            emailError = AuthValidation.validateEmail(email)
                            passwordError = AuthValidation.validatePassword(password)
                            if (emailError == null && passwordError == null) {
                                onLogin(email, password)
                            }
                        }
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "New to NEXORA?",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textSecondary
                        )
                        TextButton(
                            onClick = {
                                onClearMessages()
                                onNavigateToRegister()
                            }
                        ) {
                            Text(text = "Create account", color = colors.brandPrimary)
                        }
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = "Reset password",
                            style = MaterialTheme.typography.headlineSmall,
                            color = colors.textPrimary
                        )
                        Text(
                            text = "Enter your email to receive a Firebase password reset link.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textSecondary
                        )
                    }

                    NexoraTextField(
                        label = "Account email",
                        value = resetEmail,
                        onValueChange = { resetEmail = it },
                        placeholder = "name@company.com",
                        leadingIcon = Icons.Outlined.Key,
                        error = resetEmailError,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email)
                    )

                    if (uiState.errorMessage != null) {
                        NexoraStatusBanner(message = uiState.errorMessage, isError = true)
                    }
                    if (uiState.successMessage != null) {
                        NexoraStatusBanner(message = uiState.successMessage, isError = false)
                    }

                    NexoraPrimaryButton(
                        text = if (uiState.isSubmitting) "Sending reset email..." else "Send Reset Email",
                        enabled = !uiState.isSubmitting,
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            val err = AuthValidation.validateEmail(resetEmail)
                            resetEmailError = err
                            if (err == null) {
                                onSendPasswordReset(resetEmail)
                            }
                        }
                    )

                    NexoraSecondaryButton(
                        text = "Back to Sign In",
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            onClearMessages()
                            resetMode = false
                        }
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(12.dp))
    }
}
