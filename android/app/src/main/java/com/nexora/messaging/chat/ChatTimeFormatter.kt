package com.nexora.messaging.chat

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

object ChatTimeFormatter {
    fun formatMessageTime(millis: Long?): String {
        if (millis == null) return "Sending..."
        val fmt = SimpleDateFormat("h:mm a", Locale.getDefault())
        return fmt.format(Date(millis))
    }

    fun formatChatListTime(millis: Long?): String {
        if (millis == null) return ""
        val target = Calendar.getInstance().apply { timeInMillis = millis }
        val today = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val yesterday = (today.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, -1) }

        return when {
            target >= today -> SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(millis))
            target >= yesterday -> "Yesterday"
            else -> SimpleDateFormat("MMM d", Locale.getDefault()).format(Date(millis))
        }
    }

    fun formatLastSeen(millis: Long?): String {
        if (millis == null) return "Offline"
        val diffMs = (System.currentTimeMillis() - millis).coerceAtLeast(0L)
        if (diffMs < 60_000L) return "Last seen just now"
        val diffMin = diffMs / 60_000L
        if (diffMin < 60L) return "Last seen ${diffMin}m ago"

        val target = Calendar.getInstance().apply { timeInMillis = millis }
        val today = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val yesterday = (today.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, -1) }
        val timeText = SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(millis))

        return when {
            target >= today -> "Last seen today at $timeText"
            target >= yesterday -> "Last seen yesterday at $timeText"
            else -> {
                val dateText = SimpleDateFormat("MMM d", Locale.getDefault()).format(Date(millis))
                "Last seen $dateText at $timeText"
            }
        }
    }

    fun formatFileSize(bytes: Long): String {
        return when {
            bytes < 1024L -> "$bytes B"
            bytes < 1024L * 1024L -> String.format(Locale.US, "%.1f KB", bytes / 1024.0)
            else -> String.format(Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0))
        }
    }
}
