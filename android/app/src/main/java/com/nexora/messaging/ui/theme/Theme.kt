package com.nexora.messaging.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

@Immutable
data class NexoraColors(
    val brandPrimary: Color,
    val brandContainer: Color,
    val onBrand: Color,
    val bgCanvas: Color,
    val bgSidebar: Color,
    val bgPanel: Color,
    val bgElevated: Color,
    val bubbleIncoming: Color,
    val bubbleIncomingText: Color,
    val bubbleOutgoing: Color,
    val bubbleOutgoingText: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val border: Color,
    val online: Color,
    val danger: Color,
    val isDark: Boolean
)

val LightNexoraColors = NexoraColors(
    brandPrimary = LightBrandPrimary,
    brandContainer = LightBrandContainer,
    onBrand = NexoraOnBrand,
    bgCanvas = LightBgCanvas,
    bgSidebar = LightBgSidebar,
    bgPanel = LightBgPanel,
    bgElevated = LightBgElevated,
    bubbleIncoming = LightBubbleIncoming,
    bubbleIncomingText = LightTextPrimary,
    bubbleOutgoing = LightBubbleOutgoing,
    bubbleOutgoingText = NexoraOnBrand,
    textPrimary = LightTextPrimary,
    textSecondary = LightTextSecondary,
    textMuted = LightTextMuted,
    border = LightBorder,
    online = NexoraOnline,
    danger = LightDanger,
    isDark = false
)

val DarkNexoraColors = NexoraColors(
    brandPrimary = DarkBrandPrimary,
    brandContainer = DarkBrandContainer,
    onBrand = NexoraOnBrand,
    bgCanvas = DarkBgCanvas,
    bgSidebar = DarkBgSidebar,
    bgPanel = DarkBgPanel,
    bgElevated = DarkBgElevated,
    bubbleIncoming = DarkBubbleIncoming,
    bubbleIncomingText = DarkTextPrimary,
    bubbleOutgoing = DarkBubbleOutgoing,
    bubbleOutgoingText = NexoraOnBrand,
    textPrimary = DarkTextPrimary,
    textSecondary = DarkTextSecondary,
    textMuted = DarkTextMuted,
    border = DarkBorder,
    online = NexoraOnline,
    danger = DarkDanger,
    isDark = true
)

val LocalNexoraColors = staticCompositionLocalOf { LightNexoraColors }

private val MaterialLightScheme = lightColorScheme(
    primary = LightBrandPrimary,
    onPrimary = NexoraOnBrand,
    primaryContainer = LightBrandContainer,
    onPrimaryContainer = LightBrandPrimary,
    background = LightBgCanvas,
    onBackground = LightTextPrimary,
    surface = LightBgPanel,
    onSurface = LightTextPrimary,
    surfaceVariant = LightBgElevated,
    onSurfaceVariant = LightTextSecondary,
    outline = LightBorder,
    error = LightDanger
)

private val MaterialDarkScheme = darkColorScheme(
    primary = DarkBrandPrimary,
    onPrimary = NexoraOnBrand,
    primaryContainer = DarkBrandContainer,
    onPrimaryContainer = DarkTextPrimary,
    background = DarkBgCanvas,
    onBackground = DarkTextPrimary,
    surface = DarkBgPanel,
    onSurface = DarkTextPrimary,
    surfaceVariant = DarkBgElevated,
    onSurfaceVariant = DarkTextSecondary,
    outline = DarkBorder,
    error = DarkDanger
)

object NexoraThemeDefaults {
    val colors: NexoraColors
        @Composable
        get() = LocalNexoraColors.current
}

@Composable
fun NexoraTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    content: @Composable () -> Unit
) {
    val darkTheme = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }

    val nexoraColors = if (darkTheme) DarkNexoraColors else LightNexoraColors
    val materialScheme = if (darkTheme) MaterialDarkScheme else MaterialLightScheme

    CompositionLocalProvider(LocalNexoraColors provides nexoraColors) {
        MaterialTheme(
            colorScheme = materialScheme,
            typography = NexoraTypography,
            content = content
        )
    }
}
