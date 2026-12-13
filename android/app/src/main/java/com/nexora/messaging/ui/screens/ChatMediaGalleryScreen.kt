package com.nexora.messaging.ui.screens

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.SubcomposeAsyncImage
import com.google.firebase.firestore.DocumentSnapshot
import com.nexora.messaging.auth.UserProfile
import com.nexora.messaging.chat.ChatMessage
import com.nexora.messaging.chat.ChatRepository
import com.nexora.messaging.chat.ChatSharedOverview
import com.nexora.messaging.chat.ChatTimeFormatter
import com.nexora.messaging.chat.SharedLinkItem
import com.nexora.messaging.firebase.FirebaseEmulatorConfig
import com.nexora.messaging.ui.theme.NexoraThemeDefaults
import kotlinx.coroutines.launch

private fun openUrlExternally(context: Context, rawUrl: String) {
    val resolved = FirebaseEmulatorConfig.resolveStorageUrl(rawUrl) ?: rawUrl
    runCatching {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(resolved)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }
}

private fun shareTextExternally(context: Context, title: String, content: String) {
    runCatching {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_TEXT, content)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(Intent.createChooser(intent, "Share"))
    }
}

private fun docExtensionLabel(fileName: String, mimeType: String): String {
    val ext = fileName.substringAfterLast('.', "").uppercase()
    if (ext.isNotEmpty() && ext.length <= 5) return ext
    return when {
        mimeType.contains("pdf", true) -> "PDF"
        mimeType.contains("word", true) -> "DOCX"
        mimeType.contains("excel", true) || mimeType.contains("spreadsheet", true) -> "XLSX"
        mimeType.contains("zip", true) -> "ZIP"
        else -> "DOC"
    }
}

/**
 * WhatsApp-inspired "Media, links and docs   127 >" preview card with horizontal thumbnail strip.
 */
@Composable
fun MediaLinksDocsPreviewCard(
    chatId: String,
    clearedAtMillis: Long?,
    onOpenGallery: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val repository = remember { ChatRepository() }
    var overview by remember(chatId, clearedAtMillis) { mutableStateOf<ChatSharedOverview?>(null) }
    var loading by remember(chatId, clearedAtMillis) { mutableStateOf(true) }

    LaunchedEffect(chatId, clearedAtMillis) {
        loading = true
        overview = runCatching { repository.fetchChatSharedOverview(chatId, clearedAtMillis) }
            .getOrDefault(ChatSharedOverview())
        loading = false
    }

    val total = overview?.totalCount ?: 0
    val thumbs = overview?.mediaPreview.orEmpty()

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = colors.bgPanel,
        border = BorderStroke(1.dp, colors.border)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .clickable(onClick = onOpenGallery)
                    .padding(vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "Media, links and docs",
                    style = MaterialTheme.typography.titleSmall,
                    color = colors.textPrimary
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    Text(
                        text = if (loading) "…" else total.toString(),
                        style = MaterialTheme.typography.labelLarge,
                        color = colors.textSecondary
                    )
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                        contentDescription = "Open gallery",
                        tint = colors.textSecondary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }

            if (!loading && thumbs.isNotEmpty()) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(thumbs, key = { it.messageId }) { msg ->
                        val url = msg.media?.url?.let { FirebaseEmulatorConfig.resolveStorageUrl(it) }
                        Box(
                            modifier = Modifier
                                .size(76.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(colors.bgElevated)
                                .clickable(onClick = onOpenGallery)
                        ) {
                            if (!url.isNullOrBlank()) {
                                SubcomposeAsyncImage(
                                    model = url,
                                    contentDescription = msg.media?.fileName ?: "Shared media",
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize()
                                )
                            }
                            if (msg.type == "video") {
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.BottomStart)
                                        .padding(5.dp)
                                        .size(22.dp)
                                        .clip(CircleShape)
                                        .background(Color.Black.copy(alpha = 0.65f)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.PlayArrow,
                                        contentDescription = "Video",
                                        tint = Color.White,
                                        modifier = Modifier.size(14.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            } else if (!loading) {
                Text(
                    text = if (total > 0) {
                        "${overview?.linksCount ?: 0} links · ${overview?.docsCount ?: 0} docs shared"
                    } else {
                        "No shared media, links, or documents yet."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted
                )
            }
        }
    }
}

/**
 * Full 3-Tab Media, Links & Documents Gallery Screen backed directly by chats/{chatId}/messages.
 */
@Composable
fun ChatMediaGalleryScreen(
    chatId: String,
    chatTitle: String,
    currentUid: String,
    peersByUid: Map<String, UserProfile>,
    clearedAtMillis: Long?,
    onBack: () -> Unit
) {
    val colors = NexoraThemeDefaults.colors
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val repository = remember { ChatRepository() }

    var selectedTab by remember { mutableIntStateOf(0) }
    var isLoading by remember { mutableStateOf(true) }
    var isLoadingMore by remember { mutableStateOf(false) }

    var mediaItems by remember { mutableStateOf<List<ChatMessage>>(emptyList()) }
    var mediaCursor by remember { mutableStateOf<DocumentSnapshot?>(null) }
    var mediaHasMore by remember { mutableStateOf(false) }

    var linkItems by remember { mutableStateOf<List<SharedLinkItem>>(emptyList()) }
    var linkCursor by remember { mutableStateOf<DocumentSnapshot?>(null) }
    var linkHasMore by remember { mutableStateOf(false) }

    var docItems by remember { mutableStateOf<List<ChatMessage>>(emptyList()) }
    var docCursor by remember { mutableStateOf<DocumentSnapshot?>(null) }
    var docHasMore by remember { mutableStateOf(false) }

    var viewerMessage by remember { mutableStateOf<ChatMessage?>(null) }
    var expandedLinkId by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(chatId, clearedAtMillis) {
        isLoading = true
        runCatching {
            val m = repository.fetchChatMediaPage(chatId, clearedAtMillis)
            val l = repository.fetchChatLinksPage(chatId, clearedAtMillis)
            val d = repository.fetchChatDocumentsPage(chatId, clearedAtMillis)
            mediaItems = m.messages
            mediaCursor = m.oldestSnapshot
            mediaHasMore = m.hasMore
            linkItems = l.items
            linkCursor = l.lastSnapshot
            linkHasMore = l.hasMore
            docItems = d.messages
            docCursor = d.oldestSnapshot
            docHasMore = d.hasMore
        }
        isLoading = false
    }

    fun resolveSender(uid: String): String =
        if (uid == currentUid) "You" else peersByUid[uid]?.displayName ?: "Member"

    if (viewerMessage != null && viewerMessage!!.media != null) {
        val msg = viewerMessage!!
        val media = msg.media!!
        val resolvedUrl = FirebaseEmulatorConfig.resolveStorageUrl(media.url) ?: media.url
        Dialog(
            onDismissRequest = { viewerMessage = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xF0020617))
            ) {
                SubcomposeAsyncImage(
                    model = resolvedUrl,
                    contentDescription = media.fileName,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(vertical = 72.dp, horizontal = 12.dp)
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = resolveSender(msg.senderId),
                            style = MaterialTheme.typography.titleSmall,
                            color = Color.White
                        )
                        Text(
                            text = "${media.fileName} · ${ChatTimeFormatter.formatFileSize(media.sizeBytes)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = Color.White.copy(alpha = 0.75f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    IconButton(onClick = { shareTextExternally(context, media.fileName, resolvedUrl) }) {
                        Icon(Icons.Outlined.Share, contentDescription = "Share", tint = Color.White)
                    }
                    IconButton(onClick = { openUrlExternally(context, media.url) }) {
                        Icon(Icons.Outlined.Download, contentDescription = "Download", tint = Color.White)
                    }
                    IconButton(onClick = { viewerMessage = null }) {
                        Icon(Icons.Outlined.Close, contentDescription = "Close", tint = Color.White)
                    }
                }
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
    ) {
        Surface(color = colors.bgSidebar) {
            Column(modifier = Modifier.statusBarsPadding()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(60.dp)
                        .padding(horizontal = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = "Back",
                            tint = colors.textPrimary
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = chatTitle,
                            style = MaterialTheme.typography.titleMedium,
                            color = colors.textPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "Media, links and docs · ${mediaItems.size + linkItems.size + docItems.size} total",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.textSecondary
                        )
                    }
                }

                TabRow(
                    selectedTabIndex = selectedTab,
                    containerColor = colors.bgSidebar,
                    contentColor = colors.brandPrimary
                ) {
                    Tab(
                        selected = selectedTab == 0,
                        onClick = { selectedTab = 0 },
                        text = { Text("MEDIA (${mediaItems.size})") }
                    )
                    Tab(
                        selected = selectedTab == 1,
                        onClick = { selectedTab = 1 },
                        text = { Text("LINKS (${linkItems.size})") }
                    )
                    Tab(
                        selected = selectedTab == 2,
                        onClick = { selectedTab = 2 },
                        text = { Text("DOCS (${docItems.size})") }
                    )
                }
            }
        }

        if (isLoading) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = colors.brandPrimary)
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                when (selectedTab) {
                    0 -> {
                        if (mediaItems.isEmpty()) {
                            item { EmptyGalleryHint("No shared photos or videos yet.") }
                        } else {
                            items(mediaItems.chunked(3)) { row ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    row.forEach { msg ->
                                        val url = msg.media?.url?.let {
                                            FirebaseEmulatorConfig.resolveStorageUrl(it)
                                        }
                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .aspectRatio(1f)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(colors.bgElevated)
                                                .clickable {
                                                    if (msg.type == "video") {
                                                        msg.media?.url?.let { openUrlExternally(context, it) }
                                                    } else {
                                                        viewerMessage = msg
                                                    }
                                                }
                                        ) {
                                            if (!url.isNullOrBlank()) {
                                                SubcomposeAsyncImage(
                                                    model = url,
                                                    contentDescription = msg.media?.fileName,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize()
                                                )
                                            }
                                            if (msg.type == "video") {
                                                Box(
                                                    modifier = Modifier
                                                        .align(Alignment.BottomStart)
                                                        .padding(6.dp)
                                                        .size(24.dp)
                                                        .clip(CircleShape)
                                                        .background(Color.Black.copy(alpha = 0.7f)),
                                                    contentAlignment = Alignment.Center
                                                ) {
                                                    Icon(
                                                        imageVector = Icons.Outlined.PlayArrow,
                                                        contentDescription = "Play video",
                                                        tint = Color.White,
                                                        modifier = Modifier.size(16.dp)
                                                    )
                                                }
                                            }
                                            Surface(
                                                shape = RoundedCornerShape(6.dp),
                                                color = Color.Black.copy(alpha = 0.6f),
                                                modifier = Modifier
                                                    .align(Alignment.BottomEnd)
                                                    .padding(4.dp)
                                            ) {
                                                Text(
                                                    text = ChatTimeFormatter.formatChatListTime(msg.createdAtMillis),
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = Color.White,
                                                    modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                                                )
                                            }
                                        }
                                    }
                                    repeat(3 - row.size) {
                                        Spacer(modifier = Modifier.weight(1f))
                                    }
                                }
                            }
                            if (mediaHasMore && mediaCursor != null) {
                                item {
                                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                        TextButton(
                                            enabled = !isLoadingMore,
                                            onClick = {
                                                isLoadingMore = true
                                                scope.launch {
                                                    runCatching {
                                                        val next = repository.fetchChatMediaPage(chatId, clearedAtMillis, mediaCursor)
                                                        mediaItems = mediaItems + next.messages
                                                        mediaCursor = next.oldestSnapshot
                                                        mediaHasMore = next.hasMore
                                                    }
                                                    isLoadingMore = false
                                                }
                                            }
                                        ) {
                                            Text(if (isLoadingMore) "Loading..." else "Load more media")
                                        }
                                    }
                                }
                            }
                        }
                    }

                    1 -> {
                        if (linkItems.isEmpty()) {
                            item { EmptyGalleryHint("No links shared in this conversation yet.") }
                        } else {
                            items(linkItems, key = { it.id }) { link ->
                                val showCtx = expandedLinkId == link.id
                                Surface(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp),
                                    color = colors.bgPanel,
                                    border = BorderStroke(1.dp, colors.border)
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable { openUrlExternally(context, link.url) },
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(38.dp)
                                                    .clip(RoundedCornerShape(10.dp))
                                                    .background(colors.brandContainer),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Outlined.Link,
                                                    contentDescription = null,
                                                    tint = colors.brandPrimary
                                                )
                                            }
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = link.title,
                                                    style = MaterialTheme.typography.titleSmall,
                                                    color = colors.brandPrimary,
                                                    maxLines = 2,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                                Text(
                                                    text = "${link.domain} · ${resolveSender(link.senderId)} · ${ChatTimeFormatter.formatChatListTime(link.createdAtMillis)}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = colors.textSecondary
                                                )
                                            }
                                        }
                                        if (showCtx) {
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = colors.bgElevated
                                            ) {
                                                Text(
                                                    text = link.messageText,
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = colors.textPrimary,
                                                    modifier = Modifier.padding(8.dp)
                                                )
                                            }
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                            Text(
                                                text = if (showCtx) "Hide context" else "Message context",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = colors.brandPrimary,
                                                modifier = Modifier.clickable {
                                                    expandedLinkId = if (showCtx) null else link.id
                                                }
                                            )
                                            Text(
                                                text = "Share link",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = colors.textSecondary,
                                                modifier = Modifier.clickable {
                                                    shareTextExternally(context, link.title, link.url)
                                                }
                                            )
                                        }
                                    }
                                }
                            }
                            if (linkHasMore && linkCursor != null) {
                                item {
                                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                        TextButton(
                                            enabled = !isLoadingMore,
                                            onClick = {
                                                isLoadingMore = true
                                                scope.launch {
                                                    runCatching {
                                                        val next = repository.fetchChatLinksPage(chatId, clearedAtMillis, linkCursor)
                                                        linkItems = linkItems + next.items
                                                        linkCursor = next.lastSnapshot
                                                        linkHasMore = next.hasMore
                                                    }
                                                    isLoadingMore = false
                                                }
                                            }
                                        ) {
                                            Text(if (isLoadingMore) "Loading..." else "Scan older messages")
                                        }
                                    }
                                }
                            }
                        }
                    }

                    else -> {
                        if (docItems.isEmpty()) {
                            item { EmptyGalleryHint("No documents shared in this conversation yet.") }
                        } else {
                            items(docItems, key = { it.messageId }) { msg ->
                                val media = msg.media ?: return@items
                                val ext = docExtensionLabel(media.fileName, media.mimeType)
                                Surface(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp),
                                    color = colors.bgPanel,
                                    border = BorderStroke(1.dp, colors.border)
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { openUrlExternally(context, media.url) }
                                            .padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(42.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(colors.brandContainer),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(
                                                text = ext,
                                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                                color = colors.brandPrimary
                                            )
                                        }
                                        Spacer(modifier = Modifier.width(12.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = media.fileName,
                                                style = MaterialTheme.typography.titleSmall,
                                                color = colors.textPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = "$ext · ${ChatTimeFormatter.formatFileSize(media.sizeBytes)} · ${ChatTimeFormatter.formatChatListTime(msg.createdAtMillis)}",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = colors.textSecondary
                                            )
                                            if (msg.text.isNotBlank()) {
                                                Text(
                                                    text = "\"${msg.text}\"",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = colors.textMuted,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        }
                                        IconButton(onClick = { openUrlExternally(context, media.url) }) {
                                            Icon(
                                                imageVector = Icons.Outlined.Download,
                                                contentDescription = "Download",
                                                tint = colors.brandPrimary
                                            )
                                        }
                                        IconButton(onClick = {
                                            val resolved = FirebaseEmulatorConfig.resolveStorageUrl(media.url) ?: media.url
                                            shareTextExternally(context, media.fileName, resolved)
                                        }) {
                                            Icon(
                                                imageVector = Icons.Outlined.Share,
                                                contentDescription = "Share",
                                                tint = colors.textSecondary
                                            )
                                        }
                                    }
                                }
                            }
                            if (docHasMore && docCursor != null) {
                                item {
                                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                        TextButton(
                                            enabled = !isLoadingMore,
                                            onClick = {
                                                isLoadingMore = true
                                                scope.launch {
                                                    runCatching {
                                                        val next = repository.fetchChatDocumentsPage(chatId, clearedAtMillis, docCursor)
                                                        docItems = docItems + next.messages
                                                        docCursor = next.oldestSnapshot
                                                        docHasMore = next.hasMore
                                                    }
                                                    isLoadingMore = false
                                                }
                                            }
                                        ) {
                                            Text(if (isLoadingMore) "Loading..." else "Load more documents")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EmptyGalleryHint(text: String) {
    val colors = NexoraThemeDefaults.colors
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = colors.bgPanel,
        border = BorderStroke(1.dp, colors.border)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(
                imageVector = Icons.Outlined.Description,
                contentDescription = null,
                tint = colors.textMuted,
                modifier = Modifier.size(30.dp)
            )
            Text(
                text = text,
                style = MaterialTheme.typography.bodyMedium,
                color = colors.textSecondary
            )
        }
    }
}
