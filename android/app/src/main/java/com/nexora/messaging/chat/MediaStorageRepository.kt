package com.nexora.messaging.chat

import com.google.firebase.storage.FirebaseStorage
import com.google.firebase.storage.StorageMetadata
import kotlinx.coroutines.tasks.await
import java.util.Locale

data class ValidatedChatMedia(
    val kind: String, // "image" | "video" | "audio" | "document"
    val folder: String,
    val safeFileName: String,
    val mimeType: String
)

class MediaStorageRepository(
    private val storage: FirebaseStorage = FirebaseStorage.getInstance()
) {
    companion object {
        private val IMAGE_MIME_TYPES = setOf("image/jpeg", "image/png", "image/webp", "image/gif")
        private val AVATAR_MIME_TYPES = setOf("image/jpeg", "image/png", "image/webp")
        private val VIDEO_MIME_TYPES = setOf("video/mp4", "video/webm", "video/quicktime")
        private val AUDIO_MIME_TYPES = setOf(
            "audio/mpeg",
            "audio/mp4",
            "audio/ogg",
            "audio/webm",
            "audio/wav",
            "audio/aac",
            "audio/x-m4a"
        )
        private val DOCUMENT_MIME_TYPES = setOf(
            "application/pdf",
            "text/plain",
            "application/zip",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.ms-excel",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/vnd.ms-powerpoint",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        )

        private const val MAX_AVATAR_BYTES = 5 * 1024 * 1024L
        private const val MAX_IMAGE_BYTES = 10 * 1024 * 1024L
        private const val MAX_VIDEO_BYTES = 50 * 1024 * 1024L
        private const val MAX_AUDIO_BYTES = 15 * 1024 * 1024L
        private const val MAX_DOCUMENT_BYTES = 25 * 1024 * 1024L

        fun resolveMimeType(fileName: String, rawMimeType: String?): String {
            val cleaned = rawMimeType?.trim()?.lowercase(Locale.ROOT).orEmpty()
            if (cleaned.isNotEmpty() && cleaned != "application/octet-stream") {
                return if (cleaned == "image/jpg") "image/jpeg" else cleaned
            }
            val ext = fileName.substringAfterLast('.', "").lowercase(Locale.ROOT)
            return when (ext) {
                "jpg", "jpeg" -> "image/jpeg"
                "png" -> "image/png"
                "webp" -> "image/webp"
                "gif" -> "image/gif"
                "mp4" -> "video/mp4"
                "webm" -> "video/webm"
                "mov" -> "video/quicktime"
                "mp3" -> "audio/mpeg"
                "m4a" -> "audio/x-m4a"
                "ogg" -> "audio/ogg"
                "wav" -> "audio/wav"
                "aac" -> "audio/aac"
                "pdf" -> "application/pdf"
                "txt" -> "text/plain"
                "zip" -> "application/zip"
                "doc" -> "application/msword"
                "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                "xls" -> "application/vnd.ms-excel"
                "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                "ppt" -> "application/vnd.ms-powerpoint"
                "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation"
                else -> cleaned
            }
        }

        fun classifyAndValidateChatFile(
            fileName: String,
            rawMimeType: String?,
            sizeBytes: Long
        ): ValidatedChatMedia {
            val mimeType = resolveMimeType(fileName, rawMimeType)
            val (kind, folder, maxBytes) = when {
                mimeType in IMAGE_MIME_TYPES -> Triple("image", "images", MAX_IMAGE_BYTES)
                mimeType in VIDEO_MIME_TYPES -> Triple("video", "videos", MAX_VIDEO_BYTES)
                mimeType in AUDIO_MIME_TYPES -> Triple("audio", "audio", MAX_AUDIO_BYTES)
                mimeType in DOCUMENT_MIME_TYPES -> Triple("document", "documents", MAX_DOCUMENT_BYTES)
                else -> throw IllegalArgumentException(
                    "Unsupported file type (${mimeType.ifEmpty { "unknown" }}). Allowed: JPEG/PNG/WebP/GIF images, MP4/WebM/MOV videos, MP3/M4A/OGG/WAV/AAC audio, and PDF/TXT/Office/ZIP documents."
                )
            }

            if (sizeBytes <= 0L || sizeBytes > maxBytes) {
                val maxMb = (maxBytes / (1024 * 1024)).toInt()
                throw IllegalArgumentException(
                    "${kind.replaceFirstChar { it.uppercase() }} files must be $maxMb MB or smaller."
                )
            }

            val safeName = fileName
                .replace(Regex("[^A-Za-z0-9._-]"), "_")
                .take(120)
                .ifBlank { "file_${System.currentTimeMillis()}" }

            return ValidatedChatMedia(
                kind = kind,
                folder = folder,
                safeFileName = safeName,
                mimeType = mimeType
            )
        }
    }

    suspend fun uploadChatMediaWithProgress(
        chatId: String,
        messageId: String,
        fileName: String,
        rawMimeType: String?,
        bytes: ByteArray,
        onProgress: (Int) -> Unit = {}
    ): Pair<String, MediaAttachmentData> {
        val validated = classifyAndValidateChatFile(fileName, rawMimeType, bytes.size.toLong())
        val storagePath = "chats/$chatId/${validated.folder}/$messageId/${validated.safeFileName}"
        val url = uploadBytesWithProgress(
            storagePath = storagePath,
            bytes = bytes,
            contentType = validated.mimeType,
            onProgress = onProgress
        )

        return validated.kind to MediaAttachmentData(
            url = url,
            storagePath = storagePath,
            fileName = fileName.take(255).ifBlank { validated.safeFileName },
            mimeType = validated.mimeType,
            sizeBytes = bytes.size.toLong()
        )
    }

    suspend fun uploadGroupAvatarWithProgress(
        chatId: String,
        bytes: ByteArray,
        rawMimeType: String?,
        onProgress: (Int) -> Unit = {}
    ): String {
        val mimeType = resolveMimeType("avatar.jpg", rawMimeType)
        if (mimeType !in AVATAR_MIME_TYPES) {
            throw IllegalArgumentException("Group image must be a JPEG, PNG, or WebP file.")
        }
        if (bytes.isEmpty() || bytes.size.toLong() > MAX_AVATAR_BYTES) {
            throw IllegalArgumentException("Group image must be 5 MB or smaller.")
        }

        val ext = when (mimeType) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            else -> "jpg"
        }
        val path = "groups/$chatId/avatar/avatar_${System.currentTimeMillis()}.$ext"
        val rawUrl = uploadBytesWithProgress(path, bytes, mimeType, onProgress)
        return com.nexora.messaging.firebase.FirebaseEmulatorConfig.canonicalizeUploadedUrl(rawUrl)
    }

    /**
     * Uploads a private per-user chat wallpaper image to Firebase Storage
     * under wallpapers/{uid}/{chatId}/wp_{timestamp}.{ext} (JPEG/PNG/WebP, 10 MB max).
     */
    suspend fun uploadChatWallpaperWithProgress(
        uid: String,
        chatId: String,
        bytes: ByteArray,
        rawMimeType: String?,
        onProgress: (Int) -> Unit = {}
    ): String {
        val mimeType = resolveMimeType("wallpaper.jpg", rawMimeType)
        if (mimeType !in AVATAR_MIME_TYPES) {
            throw IllegalArgumentException("Wallpaper image must be a JPEG, PNG, or WebP file.")
        }
        if (bytes.isEmpty() || bytes.size.toLong() > MAX_IMAGE_BYTES) {
            throw IllegalArgumentException("Wallpaper image must be 10 MB or smaller.")
        }

        val ext = when (mimeType) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            else -> "jpg"
        }
        val safeChatId = chatId.replace(Regex("[^A-Za-z0-9._-]"), "_")
        val path = "wallpapers/$uid/$safeChatId/wp_${System.currentTimeMillis()}.$ext"
        val rawUrl = uploadBytesWithProgress(path, bytes, mimeType, onProgress)
        return com.nexora.messaging.firebase.FirebaseEmulatorConfig.canonicalizeUploadedUrl(rawUrl)
    }

    private suspend fun uploadBytesWithProgress(
        storagePath: String,
        bytes: ByteArray,
        contentType: String,
        onProgress: (Int) -> Unit
    ): String {
        val ref = storage.reference.child(storagePath)
        val metadata = StorageMetadata.Builder().setContentType(contentType).build()
        onProgress(0)

        val uploadTask = ref.putBytes(bytes, metadata)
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
        return ref.downloadUrl.await().toString()
    }
}
