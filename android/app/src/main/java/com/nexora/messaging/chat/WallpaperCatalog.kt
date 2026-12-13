package com.nexora.messaging.chat

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import coil.compose.SubcomposeAsyncImage
import com.nexora.messaging.firebase.FirebaseEmulatorConfig
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

data class SolidWallpaperOption(
    val hex: String,
    val name: String,
    val color: Color,
    val isDarkSurface: Boolean
)

data class GradientWallpaperOption(
    val id: String,
    val name: String,
    val stops: List<Color>,
    val isDarkSurface: Boolean
)

data class PresetWallpaperOption(
    val id: String,
    val name: String,
    val baseColor: Color,
    val accentColor: Color,
    val isDarkSurface: Boolean
)

/**
 * Canonical cross-platform wallpaper catalog matching Web's wallpapers.ts 1:1 so
 * wallpaper preferences synchronize identically between Web and Android.
 */
object WallpaperCatalog {
    val solids = listOf(
        SolidWallpaperOption("#0F172A", "Midnight Slate", Color(0xFF0F172A), true),
        SolidWallpaperOption("#0C2D48", "Deep Ocean", Color(0xFF0C2D48), true),
        SolidWallpaperOption("#123524", "Forest Pine", Color(0xFF123524), true),
        SolidWallpaperOption("#2E1A47", "Velvet Plum", Color(0xFF2E1A47), true),
        SolidWallpaperOption("#1F242D", "Warm Charcoal", Color(0xFF1F242D), true),
        SolidWallpaperOption("#EFF4FB", "Soft Cloud", Color(0xFFEFF4FB), false),
        SolidWallpaperOption("#E6F7F0", "Mint Mist", Color(0xFFE6F7F0), false),
        SolidWallpaperOption("#FAF3E8", "Warm Sand", Color(0xFFFAF3E8), false),
        SolidWallpaperOption("#F2EEFF", "Lavender Tint", Color(0xFFF2EEFF), false),
        SolidWallpaperOption("#FCEEF2", "Rose Blush", Color(0xFFFCEEF2), false)
    )

    val gradients = listOf(
        GradientWallpaperOption(
            "aurora",
            "Aurora Borealis",
            listOf(Color(0xFF0F2027), Color(0xFF203A43), Color(0xFF2C5364)),
            true
        ),
        GradientWallpaperOption(
            "twilight",
            "Twilight Indigo",
            listOf(Color(0xFF1A1B41), Color(0xFF312E81), Color(0xFF1E40AF)),
            true
        ),
        GradientWallpaperOption(
            "emerald_mist",
            "Emerald Mist",
            listOf(Color(0xFF064E3B), Color(0xFF047857), Color(0xFF0D9488)),
            true
        ),
        GradientWallpaperOption(
            "sunset_glow",
            "Sunset Glow",
            listOf(Color(0xFF4C1D95), Color(0xFF9D174D), Color(0xFFEA580C)),
            true
        ),
        GradientWallpaperOption(
            "midnight_indigo",
            "Midnight Cobalt",
            listOf(Color(0xFF0B1120), Color(0xFF1E293B), Color(0xFF1D4ED8)),
            true
        ),
        GradientWallpaperOption(
            "soft_sky",
            "Soft Sky",
            listOf(Color(0xFFDBEAFE), Color(0xFFEFF6FF), Color(0xFFE0E7FF)),
            false
        ),
        GradientWallpaperOption(
            "peach_dawn",
            "Peach Dawn",
            listOf(Color(0xFFFEF3C7), Color(0xFFFCE7F3), Color(0xFFE0E7FF)),
            false
        ),
        GradientWallpaperOption(
            "sage_breeze",
            "Sage Breeze",
            listOf(Color(0xFFD1FAE5), Color(0xFFECFDF5), Color(0xFFE0F2FE)),
            false
        )
    )

    val presets = listOf(
        PresetWallpaperOption("doodle_dark", "Classic Chat Dark", Color(0xFF0B141A), Color(0xFF223845), true),
        PresetWallpaperOption("doodle_light", "Classic Chat Warm", Color(0xFFECE5DD), Color(0xFFCFC2B2), false),
        PresetWallpaperOption("nexora_grid", "NEXORA Blueprint", Color(0xFF0F172A), Color(0xFF2563EB), true),
        PresetWallpaperOption("topo_waves", "Ocean Waves", Color(0xFF0B253A), Color(0xFF226896), true),
        PresetWallpaperOption("botanical_mint", "Botanical Mint", Color(0xFFE7F6F0), Color(0xFF9ADBBF), false),
        PresetWallpaperOption("starlight", "Starlight Night", Color(0xFF111827), Color(0xFF818CF8), true)
    )

    fun parseHexColor(hex: String?): Color? {
        if (hex.isNullOrBlank()) return null
        return runCatching {
            val cleaned = hex.removePrefix("#")
            if (cleaned.length == 6) {
                Color(("FF$cleaned").toLong(16))
            } else {
                null
            }
        }.getOrNull()
    }

    fun isDarkSurface(type: String?, color: String?): Boolean? {
        return when (type) {
            "solid" -> solids.find { it.hex.equals(color, ignoreCase = true) }?.isDarkSurface ?: true
            "gradient" -> gradients.find { it.id == color }?.isDarkSurface ?: true
            "preset" -> presets.find { it.id == color }?.isDarkSurface ?: true
            "custom" -> true
            else -> null
        }
    }

    fun resolveLabel(prefs: UserChatPrefs?): String {
        val type = prefs?.wallpaperType ?: "default"
        val color = prefs?.wallpaperColor
        return when (type) {
            "solid" -> solids.find { it.hex.equals(color, ignoreCase = true) }?.name ?: (color ?: "Solid Color")
            "gradient" -> gradients.find { it.id == color }?.name ?: "Gradient"
            "preset" -> presets.find { it.id == color }?.name ?: "Gallery Wallpaper"
            "custom" -> "Custom Photo"
            else -> "Default"
        }
    }
}

@Composable
fun ChatWallpaperSurface(
    wallpaperType: String,
    wallpaperColor: String?,
    wallpaperImageUrl: String?,
    modifier: Modifier = Modifier
) {
    val colors = NexoraThemeDefaults.colors

    when (wallpaperType) {
        "solid" -> {
            val solid = WallpaperCatalog.solids.find { it.hex.equals(wallpaperColor, ignoreCase = true) }?.color
                ?: WallpaperCatalog.parseHexColor(wallpaperColor)
                ?: colors.bgCanvas
            Box(modifier = modifier.background(solid))
        }

        "gradient" -> {
            val grad = WallpaperCatalog.gradients.find { it.id == wallpaperColor }
            if (grad != null) {
                Box(
                    modifier = modifier.background(
                        Brush.linearGradient(colors = grad.stops)
                    )
                )
            } else {
                Box(modifier = modifier.background(colors.bgCanvas))
            }
        }

        "preset" -> {
            val preset = WallpaperCatalog.presets.find { it.id == wallpaperColor }
            if (preset != null) {
                PresetPatternCanvas(preset = preset, modifier = modifier)
            } else {
                Box(modifier = modifier.background(colors.bgCanvas))
            }
        }

        "custom" -> {
            val resolvedUrl = wallpaperImageUrl?.let {
                if (it.startsWith("content://") || it.startsWith("file://")) it
                else FirebaseEmulatorConfig.resolveStorageUrl(it)
            }
            Box(modifier = modifier.background(colors.bgCanvas)) {
                if (!resolvedUrl.isNullOrBlank()) {
                    SubcomposeAsyncImage(
                        model = resolvedUrl,
                        contentDescription = "Chat wallpaper",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                    // Subtle readability scrim so message bubbles stay crystal-clear
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0xFF0A101C).copy(alpha = 0.34f))
                    )
                }
            }
        }

        else -> {
            Box(modifier = modifier.background(colors.bgCanvas))
        }
    }
}

@Composable
fun PresetPatternCanvas(
    preset: PresetWallpaperOption,
    modifier: Modifier = Modifier
) {
    Canvas(
        modifier = modifier.background(preset.baseColor)
    ) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(width = 2f)

        when (preset.id) {
            "nexora_grid" -> {
                val step = 64f
                var x = 0f
                while (x < w) {
                    drawLine(
                        color = preset.accentColor.copy(alpha = 0.24f),
                        start = Offset(x, 0f),
                        end = Offset(x, h),
                        strokeWidth = 1.2f
                    )
                    x += step
                }
                var y = 0f
                while (y < h) {
                    drawLine(
                        color = preset.accentColor.copy(alpha = 0.24f),
                        start = Offset(0f, y),
                        end = Offset(w, y),
                        strokeWidth = 1.2f
                    )
                    y += step
                }
                var gx = step / 2f
                while (gx < w) {
                    var gy = step / 2f
                    while (gy < h) {
                        drawCircle(
                            color = preset.accentColor.copy(alpha = 0.38f),
                            radius = 2.5f,
                            center = Offset(gx, gy)
                        )
                        gy += step
                    }
                    gx += step
                }
            }

            "topo_waves" -> {
                val waveStep = 52f
                var y = 24f
                while (y < h + waveStep) {
                    val path = Path().apply {
                        moveTo(0f, y)
                        var x = 0f
                        while (x < w + 120f) {
                            quadraticBezierTo(x + 30f, y - 18f, x + 60f, y)
                            quadraticBezierTo(x + 90f, y + 18f, x + 120f, y)
                            x += 120f
                        }
                    }
                    drawPath(
                        path = path,
                        color = preset.accentColor.copy(alpha = 0.45f),
                        style = stroke
                    )
                    y += waveStep
                }
            }

            "starlight" -> {
                val cell = 110f
                var row = 0
                var y = 24f
                while (y < h) {
                    var x = if (row % 2 == 0) 20f else 64f
                    while (x < w) {
                        drawCircle(
                            color = preset.accentColor.copy(alpha = 0.45f),
                            radius = 2.6f,
                            center = Offset(x, y)
                        )
                        drawCircle(
                            color = preset.accentColor.copy(alpha = 0.28f),
                            radius = 1.6f,
                            center = Offset(x + 42f, y + 36f)
                        )
                        x += cell
                    }
                    y += cell
                    row++
                }
            }

            else -> {
                // Classic doodle / botanical subtle geometric pattern
                val cell = 128f
                var y = 18f
                while (y < h) {
                    var x = 18f
                    while (x < w) {
                        drawRoundRect(
                            color = preset.accentColor.copy(alpha = 0.5f),
                            topLeft = Offset(x, y),
                            size = Size(28f, 18f),
                            cornerRadius = CornerRadius(7f, 7f),
                            style = stroke
                        )
                        drawCircle(
                            color = preset.accentColor.copy(alpha = 0.5f),
                            radius = 9f,
                            center = Offset(x + 76f, y + 14f),
                            style = stroke
                        )
                        drawCircle(
                            color = preset.accentColor.copy(alpha = 0.4f),
                            radius = 3.5f,
                            center = Offset(x + 42f, y + 66f)
                        )
                        drawRoundRect(
                            color = preset.accentColor.copy(alpha = 0.42f),
                            topLeft = Offset(x + 68f, y + 58f),
                            size = Size(22f, 22f),
                            cornerRadius = CornerRadius(11f, 11f),
                            style = stroke
                        )
                        x += cell
                    }
                    y += cell
                }
            }
        }
    }
}
