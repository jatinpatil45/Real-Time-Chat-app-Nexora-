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
import androidx.compose.material.icons.outlined.AlternateEmail
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Person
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
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.components.NexoraTextField
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

@Composable
fun RegisterScreen(
    uiState: AuthUiState,
    onRegister: (displayName: String, username: String, email: String, password: String) -> Unit,
    onClearMessages: () -> Unit,
    onToggleTheme: () -> Unit,
    onNavigateToLogin: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    var displayName by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }

    var nameError by remember { mutableStateOf<String?>(null) }
    var usernameError by remember { mutableStateOf<String?>(null) }
    var emailError by remember { mutableStateOf<String?>(null) }
    var passwordError by remember { mutableStateOf<String?>(null) }
    var confirmError by remember { mutableStateOf<String?>(null) }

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
            IconButton(onClick = onToggleTheme) {
                Icon(
                    imageVector = if (colors.isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                    contentDescription = "Toggle Light or Dark theme",
                    tint = colors.textPrimary
                )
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
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = "Create account",
                        style = MaterialTheme.typography.displaySmall,
                        color = colors.textPrimary
                    )
                    Text(
                        text = "Reserve your unique NEXORA username across Android and Web.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.textSecondary
                    )
                }

                NexoraTextField(
                    label = "Full name",
                    value = displayName,
                    onValueChange = { displayName = it },
                    placeholder = "Alex Mercer",
                    leadingIcon = Icons.Outlined.Person,
                    error = nameError
                )

                NexoraTextField(
                    label = "Unique username",
                    value = username,
                    onValueChange = { username = it },
                    placeholder = "alex.mercer",
                    leadingIcon = Icons.Outlined.AlternateEmail,
                    helperText = "3-30 chars (letters, numbers, _ or .). Case-insensitive uniqueness.",
                    error = usernameError
                )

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
                    placeholder = "Minimum 8 characters",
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

                NexoraTextField(
                    label = "Confirm password",
                    value = confirmPassword,
                    onValueChange = { confirmPassword = it },
                    placeholder = "Re-enter your password",
                    leadingIcon = Icons.Outlined.Lock,
                    error = confirmError,
                    visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
                )

                if (uiState.errorMessage != null) {
                    NexoraStatusBanner(message = uiState.errorMessage, isError = true)
                }

                NexoraPrimaryButton(
                    text = if (uiState.isSubmitting) "Creating account..." else "Create Account",
                    enabled = !uiState.isSubmitting,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        nameError = AuthValidation.validateDisplayName(displayName)
                        usernameError = AuthValidation.validateUsername(username)
                        emailError = AuthValidation.validateEmail(email)
                        passwordError = AuthValidation.validatePassword(password)
                        confirmError = if (confirmPassword != password) "Passwords do not match." else null

                        if (
                            nameError == null &&
                            usernameError == null &&
                            emailError == null &&
                            passwordError == null &&
                            confirmError == null
                        ) {
                            onRegister(displayName, username, email, password)
                        }
                    }
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Already registered?",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.textSecondary
                    )
                    TextButton(
                        onClick = {
                            onClearMessages()
                            onNavigateToLogin()
                        }
                    ) {
                        Text(text = "Sign in", color = colors.brandPrimary)
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(12.dp))
    }
}
