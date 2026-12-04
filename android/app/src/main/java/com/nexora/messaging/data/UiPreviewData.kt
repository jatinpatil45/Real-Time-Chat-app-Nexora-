package com.nexora.messaging.data

enum class PreviewMessageKind {
    TEXT,
    VOICE,
    ATTACHMENT
}

data class PreviewMessage(
    val id: String,
    val fromMe: Boolean,
    val senderName: String? = null,
    val text: String = "",
    val time: String,
    val read: Boolean = false,
    val kind: PreviewMessageKind = PreviewMessageKind.TEXT,
    val voiceDuration: String? = null
)

data class PreviewChat(
    val id: String,
    val name: String,
    val handle: String,
    val role: String,
    val bio: String,
    val isGroup: Boolean,
    val online: Boolean,
    val statusLabel: String,
    val lastMessage: String,
    val time: String,
    val unread: Int,
    val typing: Boolean = false,
    val messages: List<PreviewMessage>
)

data class PreviewUserProfile(
    val displayName: String,
    val username: String,
    val email: String,
    val phone: String,
    val bio: String,
    val location: String
)

/**
 * Static UI preview dataset for Phase 1 Foundation.
 * Live Firebase Auth, Cloud Firestore, and Realtime Database streams connect in Phase 2.
 */
object UiPreviewData {
    val currentUser = PreviewUserProfile(
        displayName = "Alex Mercer",
        username = "alex.mercer",
        email = "alex.mercer@nexora.app",
        phone = "+91 98765 43210",
        bio = "Product Designer & Systems Architect building NEXORA.",
        location = "Mumbai, India"
    )

    val chats: List<PreviewChat> = listOf(
        PreviewChat(
            id = "alex-johnson",
            name = "Alex Johnson",
            handle = "@alex.johnson",
            role = "Lead UI Designer",
            bio = "Crafting minimal cross-platform messaging interfaces.",
            isGroup = false,
            online = true,
            statusLabel = "Online",
            lastMessage = "Thanks! Just reviewed the updated layout",
            time = "8:45 PM",
            unread = 2,
            typing = true,
            messages = listOf(
                PreviewMessage(
                    id = "m1",
                    fromMe = false,
                    text = "Hey! How is the NEXORA Phase 1 foundation coming along?",
                    time = "8:24 PM"
                ),
                PreviewMessage(
                    id = "m2",
                    fromMe = true,
                    text = "Unified the design tokens across React Web and Jetpack Compose for Light and Dark modes.",
                    time = "8:27 PM",
                    read = true
                ),
                PreviewMessage(
                    id = "m3",
                    fromMe = false,
                    text = "Nice! Does Android share the exact same color hierarchy and typography?",
                    time = "8:30 PM"
                ),
                PreviewMessage(
                    id = "m4",
                    fromMe = true,
                    text = "Yes — 1:1 token parity with Material 3 and midnight navy OLED dark surfaces.",
                    time = "8:32 PM",
                    read = true
                ),
                PreviewMessage(
                    id = "m5",
                    fromMe = false,
                    kind = PreviewMessageKind.VOICE,
                    voiceDuration = "0:42",
                    time = "8:38 PM"
                ),
                PreviewMessage(
                    id = "m6",
                    fromMe = false,
                    text = "Thanks! Just reviewed the updated layout — super crisp and minimal.",
                    time = "8:45 PM"
                )
            )
        ),
        PreviewChat(
            id = "priya-shrestha",
            name = "Priya Shrestha",
            handle = "@priya.s",
            role = "Android Engineer",
            bio = "Kotlin, Jetpack Compose & Material 3.",
            isGroup = false,
            online = true,
            statusLabel = "Active now",
            lastMessage = "Jetpack Compose theme matches web tokens",
            time = "7:18 PM",
            unread = 0,
            messages = listOf(
                PreviewMessage(
                    id = "p1",
                    fromMe = false,
                    text = "Verified the color tokens in NexoraTheme.kt — midnight dark mode looks awesome.",
                    time = "7:12 PM"
                ),
                PreviewMessage(
                    id = "p2",
                    fromMe = true,
                    text = "Great! Phase 2 will connect live Firebase Auth and Firestore streams.",
                    time = "7:15 PM",
                    read = true
                ),
                PreviewMessage(
                    id = "p3",
                    fromMe = false,
                    text = "Jetpack Compose theme matches web tokens 1:1.",
                    time = "7:18 PM"
                )
            )
        ),
        PreviewChat(
            id = "nexora-core",
            name = "NEXORA Core Team",
            handle = "4 members",
            role = "Group Workspace",
            bio = "Architecture, Firebase security rules, Web & Android engineering.",
            isGroup = true,
            online = true,
            statusLabel = "4 members · 3 online",
            lastMessage = "Siddharth: Security rules 10/10 tests passing",
            time = "6:05 PM",
            unread = 3,
            messages = listOf(
                PreviewMessage(
                    id = "g1",
                    fromMe = false,
                    senderName = "Siddharth Lama",
                    text = "Firestore and Realtime Database rules passed all 10 emulator security tests.",
                    time = "5:58 PM"
                ),
                PreviewMessage(
                    id = "g2",
                    fromMe = false,
                    senderName = "Jenny Wilson",
                    text = "Both Web and Android are linked to nexora-messaging-app.",
                    time = "6:01 PM"
                ),
                PreviewMessage(
                    id = "g3",
                    fromMe = true,
                    text = "Phase 1 foundation UI is ready for review.",
                    time = "6:05 PM",
                    read = true
                )
            )
        ),
        PreviewChat(
            id = "siddharth-lama",
            name = "Siddharth Lama",
            handle = "@sid.lama",
            role = "Backend Architect",
            bio = "Firebase, distributed systems & security rules.",
            isGroup = false,
            online = false,
            statusLabel = "Last seen 18m ago",
            lastMessage = "Firestore composite indexes are live",
            time = "4:40 PM",
            unread = 0,
            messages = listOf(
                PreviewMessage(
                    id = "s1",
                    fromMe = false,
                    text = "Firestore composite indexes are live in asia-south1.",
                    time = "4:40 PM"
                )
            )
        ),
        PreviewChat(
            id = "jenny-wilson",
            name = "Jenny Wilson",
            handle = "@jenny.w",
            role = "Product Manager",
            bio = "Real-time collaboration & communication tools.",
            isGroup = false,
            online = true,
            statusLabel = "Online",
            lastMessage = "Let us review Phase 1 screens tomorrow",
            time = "2:15 PM",
            unread = 0,
            messages = listOf(
                PreviewMessage(
                    id = "j1",
                    fromMe = false,
                    text = "Let us review Phase 1 screens tomorrow before kicking off Phase 2.",
                    time = "2:15 PM"
                )
            )
        ),
        PreviewChat(
            id = "arohi-dixit",
            name = "Arohi Dixit",
            handle = "@arohi.dixit",
            role = "QA & Accessibility Lead",
            bio = "WCAG contrast, keyboard nav & mobile ergonomics.",
            isGroup = false,
            online = false,
            statusLabel = "Last seen today at 11:01 AM",
            lastMessage = "Contrast ratios pass AA in both themes",
            time = "11:01 AM",
            unread = 0,
            messages = listOf(
                PreviewMessage(
                    id = "a1",
                    fromMe = false,
                    text = "Checked text contrast across Light and Dark surfaces — AA compliant.",
                    time = "11:01 AM"
                )
            )
        )
    )

    fun findChatById(chatId: String?): PreviewChat =
        chats.firstOrNull { it.id == chatId } ?: chats.first()
}
