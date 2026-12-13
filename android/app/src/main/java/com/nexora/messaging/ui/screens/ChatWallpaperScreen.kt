package com.nexora.messaging.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.messaging.chat.ChatWallpaperSurface
import com.nexora.messaging.chat.PresetPatternCanvas
import com.nexora.messaging.chat.UserChatPrefs
import com.nexora.messaging.chat.WallpaperCatalog
import com.nexora.messaging.ui.components.NexoraPrimaryButton
import com.nexora.messaging.ui.components.NexoraSecondaryButton
import com.nexora.messaging.ui.components.NexoraStatusBanner
import com.nexora.messaging.ui.theme.NexoraThemeDefaults

private enum class WallpaperCategory(val label: String) {
    SOLIDS("Solids"),
    GRADIENTS("Gradients"),
    GALLERY("Gallery"),
    CUSTOM("Custom")
}

@Composable
fun ChatWallpaperScreen(
    chatTitle: String,
    chatPrefs: UserChatPrefs?,
    onApplyPresetOrColor: (type: String, color: String?, imageUrl: String?, onDone: (Result<Unit>) -> Unit) -> Unit,
    onUploadCustomImage: (bytes: ByteArray, mimeType: String?, onProgress: (Int) -> Unit, onDone: (Result<String>) -> Unit) -> Unit,
    onResetDefault: (onDone: (Result<Unit>) -> Unit) -> Unit,
    onBack: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current

    var draftType by remember(chatPrefs) { mutableStateOf(chatPrefs?.wallpaperType ?: "default") }
    var draftColor by remember(chatPrefs) { mutableStateOf(chatPrefs?.wallpaperColor) }
    var draftImageUrl by remember(chatPrefs) { mutableStateOf(chatPrefs?.wallpaperImageUrl) }

    var pendingBytes by remember { mutableStateOf<ByteArray?>(null) }
    var pendingMime by remember { mutableStateOf<String?>(null) }
    var pendingPreviewUri by remember { mutableStateOf<Uri?>(null) }

    var selectedTab by remember {
        mutableStateOf(
            when (chatPrefs?.wallpaperType) {
                "gradient" -> WallpaperCategory.GRADIENTS
                "preset" -> WallpaperCategory.GALLERY
                "custom" -> WallpaperCategory.CUSTOM
                else -> WallpaperCategory.SOLIDS
            }
        )
    }

    var isSaving by remember { mutableStateOf(false) }
    var uploadPercent by remember { mutableStateOf<Int?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    val imagePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null) {
            val resolver = context.contentResolver
            val mime = resolver.getType(uri) ?: "image/jpeg"
            val bytes = runCatching { resolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
            if (bytes == null || bytes.isEmpty()) {
                errorMessage = "Unable to read the selected image."
            } else if (bytes.size > 10 * 1024 * 1024) {
                errorMessage = "Wallpaper image must be 10 MB or smaller."
            } else if (mime !in setOf("image/jpeg", "image/jpg", "image/png", "image/webp")) {
                errorMessage = "Wallpaper image must be JPEG, PNG, or WebP."
            } else {
                errorMessage = null
                pendingBytes = bytes
                pendingMime = mime
                pendingPreviewUri = uri
                draftType = "custom"
                draftColor = null
                selectedTab = WallpaperCategory.CUSTOM
            }
        }
    }

    val effectivePreviewImage = if (draftType == "custom" && pendingPreviewUri != null) {
        pendingPreviewUri.toString()
    } else {
        draftImageUrl
    }

    val isDarkPreview = WallpaperCatalog.isDarkSurface(draftType, draftColor)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
    ) {
        // Header
        Surface(color = colors.bgSidebar) {
            Column(modifier = Modifier.statusBarsPadding()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(60.dp)
                        .padding(horizontal = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack, enabled = !isSaving) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = "Back",
                            tint = colors.textPrimary
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Chat Wallpaper",
                            style = MaterialTheme.typography.titleMedium,
                            color = colors.textPrimary
                        )
                        Text(
                            text = "Only visible to you in $chatTitle",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.textSecondary
                        )
                    }
                    TextButton(
                        enabled = !isSaving,
                        onClick = {
                            isSaving = true
                            errorMessage = null
                            onResetDefault { res ->
                                isSaving = false
                                res.onSuccess { onBack() }
                                    .onFailure { errorMessage = it.localizedMessage ?: "Reset failed." }
                            }
                        }
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Refresh,
                            contentDescription = null,
                            tint = colors.brandPrimary,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(text = " Reset", color = colors.brandPrimary)
                    }
                }
                HorizontalDivider(color = colors.border)
            }
        }

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Live Chat Bubble Preview
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(190.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .border(1.dp, colors.border, RoundedCornerShape(18.dp))
                ) {
                    ChatWallpaperSurface(
                        wallpaperType = draftType,
                        wallpaperColor = draftColor,
                        wallpaperImageUrl = effectivePreviewImage,
                        modifier = Modifier.fillMaxSize()
                    )

                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(14.dp),
                        verticalArrangement = Arrangement.SpaceBetween
                    ) {
                        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = when (isDarkPreview) {
                                    true -> Color(0xFF0F172A).copy(alpha = 0.72f)
                                    false -> Color.White.copy(alpha = 0.86f)
                                    null -> colors.bgElevated
                                }
                            ) {
                                Text(
                                    text = "Preview",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = when (isDarkPreview) {
                                        true -> Color.White
                                        false -> Color(0xFF0F172A)
                                        null -> colors.textSecondary
                                    },
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                                )
                            }
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Surface(
                                shape = RoundedCornerShape(16.dp, 16.dp, 16.dp, 4.dp),
                                color = colors.bubbleIncoming,
                                shadowElevation = 2.dp
                            ) {
                                Text(
                                    text = "How does this chat wallpaper look?",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.bubbleIncomingText,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.End
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(16.dp, 16.dp, 4.dp, 16.dp),
                                    color = colors.bubbleOutgoing,
                                    shadowElevation = 2.dp
                                ) {
                                    Text(
                                        text = "Clean and easy to read! Only I see it.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.bubbleOutgoingText,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Default Theme Option
            item {
                val isDefault = draftType == "default"
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .clickable {
                            draftType = "default"
                            draftColor = null
                            draftImageUrl = null
                            pendingBytes = null
                            pendingPreviewUri = null
                        },
                    shape = RoundedCornerShape(14.dp),
                    color = colors.bgPanel,
                    border = BorderStroke(
                        width = if (isDefault) 1.5.dp else 1.dp,
                        color = if (isDefault) colors.brandPrimary else colors.border
                    )
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Default Theme Background",
                                style = MaterialTheme.typography.titleSmall,
                                color = colors.textPrimary
                            )
                            Text(
                                text = "Matches Light and Dark themes automatically",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.textSecondary
                            )
                        }
                        if (isDefault) {
                            SelectedBadge(colors.brandPrimary)
                        }
                    }
                }
            }

            // Category Pills
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    WallpaperCategory.entries.forEach { cat ->
                        val active = selectedTab == cat
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(999.dp))
                                .clickable { selectedTab = cat },
                            shape = RoundedCornerShape(999.dp),
                            color = if (active) colors.brandPrimary else colors.bgPanel,
                            border = BorderStroke(1.dp, if (active) colors.brandPrimary else colors.border)
                        ) {
                            Box(
                                modifier = Modifier.padding(vertical = 8.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = cat.label,
                                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = if (active) colors.onBrand else colors.textSecondary
                                )
                            }
                        }
                    }
                }
            }

            // Category Grids
            when (selectedTab) {
                WallpaperCategory.SOLIDS -> {
                    item {
                        WallpaperTwoColGrid(items = WallpaperCatalog.solids) { solid ->
                            val selected = draftType == "solid" && draftColor.equals(solid.hex, ignoreCase = true)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(86.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(solid.color)
                                    .border(
                                        width = if (selected) 2.5.dp else 1.dp,
                                        color = if (selected) colors.brandPrimary else colors.border,
                                        shape = RoundedCornerShape(14.dp)
                                    )
                                    .clickable {
                                        draftType = "solid"
                                        draftColor = solid.hex
                                        draftImageUrl = null
                                        pendingBytes = null
                                        pendingPreviewUri = null
                                    }
                                    .padding(10.dp)
                            ) {
                                if (selected) {
                                    Box(modifier = Modifier.align(Alignment.TopEnd)) {
                                        SelectedBadge(colors.brandPrimary)
                                    }
                                }
                                Text(
                                    text = solid.name,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (solid.isDarkSurface) Color.White else Color(0xFF0F172A),
                                    modifier = Modifier.align(Alignment.BottomStart)
                                )
                            }
                        }
                    }
                }

                WallpaperCategory.GRADIENTS -> {
                    item {
                        WallpaperTwoColGrid(items = WallpaperCatalog.gradients) { grad ->
                            val selected = draftType == "gradient" && draftColor == grad.id
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(86.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(Brush.linearGradient(grad.stops))
                                    .border(
                                        width = if (selected) 2.5.dp else 1.dp,
                                        color = if (selected) colors.brandPrimary else colors.border,
                                        shape = RoundedCornerShape(14.dp)
                                    )
                                    .clickable {
                                        draftType = "gradient"
                                        draftColor = grad.id
                                        draftImageUrl = null
                                        pendingBytes = null
                                        pendingPreviewUri = null
                                    }
                                    .padding(10.dp)
                            ) {
                                if (selected) {
                                    Box(modifier = Modifier.align(Alignment.TopEnd)) {
                                        SelectedBadge(colors.brandPrimary)
                                    }
                                }
                                Text(
                                    text = grad.name,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (grad.isDarkSurface) Color.White else Color(0xFF0F172A),
                                    modifier = Modifier.align(Alignment.BottomStart)
                                )
                            }
                        }
                    }
                }

                WallpaperCategory.GALLERY -> {
                    item {
                        WallpaperTwoColGrid(items = WallpaperCatalog.presets) { preset ->
                            val selected = draftType == "preset" && draftColor == preset.id
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(92.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .border(
                                        width = if (selected) 2.5.dp else 1.dp,
                                        color = if (selected) colors.brandPrimary else colors.border,
                                        shape = RoundedCornerShape(14.dp)
                                    )
                                    .clickable {
                                        draftType = "preset"
                                        draftColor = preset.id
                                        draftImageUrl = null
                                        pendingBytes = null
                                        pendingPreviewUri = null
                                    }
                            ) {
                                PresetPatternCanvas(preset = preset, modifier = Modifier.fillMaxSize())
                                if (selected) {
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .padding(8.dp)
                                    ) {
                                        SelectedBadge(colors.brandPrimary)
                                    }
                                }
                                Surface(
                                    shape = RoundedCornerShape(6.dp),
                                    color = if (preset.isDarkSurface) {
                                        Color(0xFF0F172A).copy(alpha = 0.6f)
                                    } else {
                                        Color.White.copy(alpha = 0.78f)
                                    },
                                    modifier = Modifier
                                        .align(Alignment.BottomStart)
                                        .padding(8.dp)
                                ) {
                                    Text(
                                        text = preset.name,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (preset.isDarkSurface) Color.White else Color(0xFF0F172A),
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                    )
                                }
                            }
                        }
                    }
                }

                WallpaperCategory.CUSTOM -> {
                    item {
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(16.dp),
                            color = colors.bgPanel,
                            border = BorderStroke(1.dp, colors.border)
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(20.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Image,
                                    contentDescription = null,
                                    tint = colors.brandPrimary,
                                    modifier = Modifier.size(34.dp)
                                )
                                Text(
                                    text = "Custom Image from Device Gallery",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = colors.textPrimary
                                )
                                Text(
                                    text = "JPEG, PNG, or WebP up to 10 MB. Uploaded privately to Firebase Storage.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.textSecondary
                                )
                                NexoraSecondaryButton(
                                    text = if (pendingBytes != null) "Choose Different Photo" else "Pick Image from Gallery",
                                    enabled = !isSaving,
                                    onClick = { imagePicker.launch("image/*") }
                                )
                                if (uploadPercent != null) {
                                    LinearProgressIndicator(
                                        progress = { (uploadPercent ?: 0) / 100f },
                                        modifier = Modifier.fillMaxWidth(),
                                        color = colors.brandPrimary
                                    )
                                    Text(
                                        text = "Uploading wallpaper... $uploadPercent%",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = colors.brandPrimary
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (errorMessage != null) {
                item {
                    NexoraStatusBanner(message = errorMessage!!, isError = true)
                }
            }
        }

        // Bottom Apply / Cancel Bar
        Surface(color = colors.bgSidebar) {
            Column(modifier = Modifier.navigationBarsPadding()) {
                HorizontalDivider(color = colors.border)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    NexoraSecondaryButton(
                        text = "Cancel",
                        enabled = !isSaving,
                        modifier = Modifier.weight(1f),
                        onClick = onBack
                    )
                    NexoraPrimaryButton(
                        text = if (isSaving) "Applying..." else "Apply",
                        enabled = !isSaving,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            errorMessage = null
                            if (draftType == "custom" && pendingBytes != null) {
                                isSaving = true
                                uploadPercent = 0
                                onUploadCustomImage(
                                    pendingBytes!!,
                                    pendingMime,
                                    { pct -> uploadPercent = pct },
                                    { res ->
                                        isSaving = false
                                        uploadPercent = null
                                        res.onSuccess { onBack() }
                                            .onFailure {
                                                errorMessage = it.localizedMessage ?: "Wallpaper upload failed."
                                            }
                                    }
                                )
                            } else if (draftType == "custom" && draftImageUrl.isNullOrBlank()) {
                                errorMessage = "Please select an image from your gallery first."
                            } else {
                                isSaving = true
                                onApplyPresetOrColor(
                                    draftType,
                                    draftColor,
                                    if (draftType == "custom") draftImageUrl else null
                                ) { res ->
                                    isSaving = false
                                    res.onSuccess { onBack() }
                                        .onFailure {
                                            errorMessage = it.localizedMessage ?: "Unable to save wallpaper."
                                        }
                                }
                            }
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun SelectedBadge(brandColor: Color) {
    Box(
        modifier = Modifier
            .size(22.dp)
            .clip(CircleShape)
            .background(brandColor),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = Icons.Outlined.Check,
            contentDescription = "Selected",
            tint = Color.White,
            modifier = Modifier.size(14.dp)
        )
    }
}

@Composable
private fun <T> WallpaperTwoColGrid(
    items: List<T>,
    itemContent: @Composable (T) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        items.chunked(2).forEach { rowItems ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                rowItems.forEach { item ->
                    Box(modifier = Modifier.weight(1f)) {
                        itemContent(item)
                    }
                }
                if (rowItems.size == 1) {
                    Spacer(modifier = Modifier.weight(1f))
                }
            }
        }
    }
}
