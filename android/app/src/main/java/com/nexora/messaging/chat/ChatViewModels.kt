package com.nexora.messaging.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.firestore.DocumentSnapshot
import com.nexora.messaging.auth.UserProfile
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ChatListUiState(
    val chats: List<ChatSummary> = emptyList(),
    val peersByUid: Map<String, UserProfile> = emptyMap(),
    val presenceByUid: Map<String, ComputedPresence> = emptyMap(),
    val chatPrefsById: Map<String, UserChatPrefs> = emptyMap(),
    val blockedUids: Set<String> = emptySet(),
    val totalUnread: Int = 0,
    val isLoading: Boolean = true,
    val errorMessage: String? = null
)

class ChatListViewModel(
    private val repository: ChatRepository = ChatRepository(),
    private val presenceRepository: PresenceRepository = PresenceRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChatListUiState())
    val uiState: StateFlow<ChatListUiState> = _uiState.asStateFlow()

    private var activeUid: String? = null
    private var chatsJob: Job? = null
    private var prefsJob: Job? = null
    private var blockedJob: Job? = null
    private val peerProfileJobs = mutableMapOf<String, Job>()
    private val peerPresenceJobs = mutableMapOf<String, Job>()
    private val deliveredAckMap = mutableMapOf<String, Long>()
    private var rawChats: List<ChatSummary> = emptyList()

    fun bindUser(uid: String?) {
        if (uid == activeUid) return
        activeUid = uid
        chatsJob?.cancel()
        prefsJob?.cancel()
        blockedJob?.cancel()
        peerProfileJobs.values.forEach { it.cancel() }
        peerProfileJobs.clear()
        peerPresenceJobs.values.forEach { it.cancel() }
        peerPresenceJobs.clear()
        deliveredAckMap.clear()
        rawChats = emptyList()

        if (uid.isNullOrBlank()) {
            _uiState.value = ChatListUiState(isLoading = false)
            return
        }

        _uiState.update { it.copy(isLoading = true, errorMessage = null) }

        prefsJob = viewModelScope.launch {
            repository.observeUserChatPrefs(uid).collect { prefsMap ->
                _uiState.update { state ->
                    val sorted = sortChats(rawChats, prefsMap)
                    val unread = computeTotalUnread(uid, sorted, prefsMap)
                    state.copy(
                        chats = sorted,
                        chatPrefsById = prefsMap,
                        totalUnread = unread
                    )
                }
            }
        }

        blockedJob = viewModelScope.launch {
            repository.observeBlockedUsers(uid).collect { blocked ->
                _uiState.update { it.copy(blockedUids = blocked) }
                // Also ensure blocked users have profile entries for SettingsScreen
                blocked.forEach { blockedUid -> subscribePeerProfile(blockedUid) }
            }
        }

        chatsJob = viewModelScope.launch {
            repository.observeUserChats(uid)
                .catch { err ->
                    _uiState.update {
                        it.copy(isLoading = false, errorMessage = err.localizedMessage)
                    }
                }
                .collect { chats ->
                    rawChats = chats
                    val prefsMap = _uiState.value.chatPrefsById
                    val sorted = sortChats(chats, prefsMap)
                    val unread = computeTotalUnread(uid, sorted, prefsMap)
                    _uiState.update {
                        it.copy(
                            chats = sorted,
                            totalUnread = unread,
                            isLoading = false,
                            errorMessage = null
                        )
                    }
                    subscribeMissingPeers(uid, chats)
                    acknowledgeDeliveryCursors(uid, chats)
                }
        }
    }

    fun unblockUser(blockedUid: String) {
        val uid = activeUid ?: return
        viewModelScope.launch {
            runCatching { repository.unblockUser(uid, blockedUid) }
        }
    }

    fun updateChatPref(
        chatId: String,
        pinned: Boolean? = null,
        archived: Boolean? = null,
        muted: Boolean? = null
    ) {
        val uid = activeUid ?: return
        val current = _uiState.value.chatPrefsById[chatId]
        viewModelScope.launch {
            runCatching {
                repository.updateChatPrefs(
                    uid = uid,
                    chatId = chatId,
                    current = current,
                    pinned = pinned,
                    archived = archived,
                    muted = muted
                )
            }
        }
    }

    fun updateChatWallpaper(
        chatId: String,
        wallpaperType: String,
        wallpaperColor: String?,
        wallpaperImageUrl: String?,
        onDone: (Result<Unit>) -> Unit = {}
    ) {
        val uid = activeUid ?: return
        val current = _uiState.value.chatPrefsById[chatId]
        viewModelScope.launch {
            val res = runCatching {
                repository.updateChatWallpaper(
                    uid = uid,
                    chatId = chatId,
                    current = current,
                    wallpaperType = wallpaperType,
                    wallpaperColor = wallpaperColor,
                    wallpaperImageUrl = wallpaperImageUrl
                )
            }
            onDone(res)
        }
    }

    fun uploadCustomChatWallpaper(
        chatId: String,
        bytes: ByteArray,
        mimeType: String?,
        onProgress: (Int) -> Unit = {},
        onDone: (Result<String>) -> Unit = {}
    ) {
        val uid = activeUid ?: return
        val current = _uiState.value.chatPrefsById[chatId]
        viewModelScope.launch {
            val res = runCatching {
                repository.uploadCustomChatWallpaper(
                    uid = uid,
                    chatId = chatId,
                    current = current,
                    bytes = bytes,
                    rawMimeType = mimeType,
                    onProgress = onProgress
                )
            }
            onDone(res)
        }
    }

    fun resetChatWallpaper(chatId: String, onDone: (Result<Unit>) -> Unit = {}) {
        val uid = activeUid ?: return
        val current = _uiState.value.chatPrefsById[chatId]
        viewModelScope.launch {
            val res = runCatching { repository.resetChatWallpaper(uid, chatId, current) }
            onDone(res)
        }
    }

    fun clearChatForUser(chatId: String, onDone: (Result<Unit>) -> Unit = {}) {
        val uid = activeUid ?: return
        val current = _uiState.value.chatPrefsById[chatId]
        viewModelScope.launch {
            val res = runCatching { repository.clearChatForUser(uid, chatId, current) }
            onDone(res)
        }
    }

    fun reportUser(reportedUid: String, chatId: String?, reason: String, onDone: (Result<Unit>) -> Unit = {}) {
        val uid = activeUid ?: return
        viewModelScope.launch {
            val res = runCatching { repository.reportUser(uid, reportedUid, chatId, reason) }
            onDone(res)
        }
    }

    private fun sortChats(
        chats: List<ChatSummary>,
        prefsMap: Map<String, UserChatPrefs>
    ): List<ChatSummary> {
        return chats.sortedWith(
            compareByDescending<ChatSummary> { prefsMap[it.chatId]?.pinned == true }
                .thenByDescending { it.updatedAtMillis ?: it.lastMessageAtMillis ?: 0L }
        )
    }

    private fun computeTotalUnread(
        uid: String,
        chats: List<ChatSummary>,
        prefsMap: Map<String, UserChatPrefs>
    ): Int {
        return chats.sumOf { chat ->
            val pref = prefsMap[chat.chatId]
            if (pref?.archived == true || pref?.muted == true) 0
            else (chat.unreadCounts[uid] ?: 0)
        }
    }

    private fun subscribeMissingPeers(currentUid: String, chats: List<ChatSummary>) {
        val peerIds = chats.flatMap { it.members }.filter { it != currentUid }.toSet()
        peerIds.forEach { peerUid ->
            subscribePeerProfile(peerUid)
            if (!peerPresenceJobs.containsKey(peerUid)) {
                peerPresenceJobs[peerUid] = viewModelScope.launch {
                    presenceRepository.observeUserPresence(peerUid).collect { presence ->
                        _uiState.update { state ->
                            state.copy(presenceByUid = state.presenceByUid + (peerUid to presence))
                        }
                    }
                }
            }
        }
    }

    private fun subscribePeerProfile(peerUid: String) {
        if (peerProfileJobs.containsKey(peerUid)) return
        peerProfileJobs[peerUid] = viewModelScope.launch {
            repository.observeUserProfile(peerUid).collect { profile ->
                if (profile != null) {
                    _uiState.update { state ->
                        state.copy(peersByUid = state.peersByUid + (peerUid to profile))
                    }
                }
            }
        }
    }

    private fun acknowledgeDeliveryCursors(uid: String, chats: List<ChatSummary>) {
        chats.forEach { chat ->
            val lastMs = chat.lastMessageAtMillis ?: return@forEach
            if (chat.lastMessageSenderId == null || chat.lastMessageSenderId == uid) return@forEach
            val deliveredMs = chat.deliveredCursors[uid] ?: 0L
            val alreadyAcked = deliveredAckMap[chat.chatId] ?: 0L
            if (deliveredMs < lastMs && alreadyAcked < lastMs) {
                deliveredAckMap[chat.chatId] = lastMs
                viewModelScope.launch {
                    runCatching { repository.markChatDelivered(chat.chatId, uid) }
                }
            }
        }
    }
}

data class ContactsUiState(
    val query: String = "",
    val users: List<UserProfile> = emptyList(),
    val isSearching: Boolean = false,
    val openingUid: String? = null,
    val errorMessage: String? = null
)

class ContactsViewModel(
    private val repository: ChatRepository = ChatRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(ContactsUiState())
    val uiState: StateFlow<ContactsUiState> = _uiState.asStateFlow()

    private var searchJob: Job? = null

    fun search(query: String, currentUid: String) {
        _uiState.update { it.copy(query = query, isSearching = true, errorMessage = null) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            runCatching { repository.searchUsersByUsername(query, currentUid) }
                .onSuccess { list ->
                    _uiState.update { it.copy(users = list, isSearching = false) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSearching = false, errorMessage = err.localizedMessage)
                    }
                }
        }
    }

    fun openPrivateChat(currentUid: String, otherUid: String, onOpened: (String, String) -> Unit) {
        if (currentUid.isBlank() || otherUid.isBlank() || currentUid == otherUid) {
            _uiState.update { it.copy(errorMessage = "Cannot start a private chat with yourself.") }
            return
        }
        // Compute deterministic dm_ ID lazily without creating an empty Firestore doc until first message
        val chatId = ChatRepository.buildPrivateChatId(currentUid, otherUid)
        onOpened(chatId, otherUid)
    }
}

data class CreateGroupUiState(
    val searchQuery: String = "",
    val candidates: List<UserProfile> = emptyList(),
    val isSearching: Boolean = false,
    val isCreating: Boolean = false,
    val uploadProgress: Int? = null,
    val errorMessage: String? = null
)

class CreateGroupViewModel(
    private val repository: ChatRepository = ChatRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(CreateGroupUiState())
    val uiState: StateFlow<CreateGroupUiState> = _uiState.asStateFlow()

    private var searchJob: Job? = null
    private var pendingGroupId: String? = null
    private var creationInFlight = false

    fun search(query: String, currentUid: String) {
        _uiState.update { it.copy(searchQuery = query, isSearching = true, errorMessage = null) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            runCatching { repository.searchUsersByUsername(query, currentUid) }
                .onSuccess { list ->
                    _uiState.update { it.copy(candidates = list, isSearching = false) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSearching = false, errorMessage = err.localizedMessage)
                    }
                }
        }
    }

    fun clearError() {
        _uiState.update { it.copy(errorMessage = null) }
    }

    fun createGroup(
        creatorUid: String,
        name: String,
        description: String,
        memberUids: List<String>,
        avatarBytes: ByteArray?,
        avatarMimeType: String?,
        onCreated: (String) -> Unit
    ) {
        if (creationInFlight) return
        creationInFlight = true
        val stableGroupId = pendingGroupId?.takeIf { it.startsWith("grp_${creatorUid}_") }
            ?: repository.generatePendingGroupChatId(creatorUid).also { pendingGroupId = it }
        viewModelScope.launch {
            _uiState.update { it.copy(isCreating = true, uploadProgress = null, errorMessage = null) }
            runCatching {
                repository.createGroupChat(
                    creatorUid = creatorUid,
                    name = name,
                    description = description,
                    memberUids = memberUids,
                    avatarBytes = avatarBytes,
                    avatarMimeType = avatarMimeType,
                    pendingChatId = stableGroupId,
                    onProgress = { pct -> _uiState.update { it.copy(uploadProgress = pct) } }
                )
            }
                .onSuccess { chatId ->
                    creationInFlight = false
                    pendingGroupId = null
                    _uiState.update { it.copy(isCreating = false, uploadProgress = null) }
                    onCreated(chatId)
                }
                .onFailure { err ->
                    creationInFlight = false
                    _uiState.update {
                        it.copy(
                            isCreating = false,
                            uploadProgress = null,
                            errorMessage = err.localizedMessage
                        )
                    }
                }
        }
    }
}

data class ConversationUiState(
    val chatId: String = "",
    val chat: ChatSummary? = null,
    val peer: UserProfile? = null,
    val membersByUid: Map<String, UserProfile> = emptyMap(),
    val presenceByUid: Map<String, ComputedPresence> = emptyMap(),
    val typingNames: List<String> = emptyList(),
    val messages: List<ChatMessage> = emptyList(),
    val isLoading: Boolean = true,
    val isLoadingOlder: Boolean = false,
    val hasMore: Boolean = false,
    val isSending: Boolean = false,
    val uploadProgress: Int? = null,
    val errorMessage: String? = null,
    val actionMessage: String? = null
)

class ConversationViewModel(
    private val repository: ChatRepository = ChatRepository(),
    private val presenceRepository: PresenceRepository = PresenceRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(ConversationUiState())
    val uiState: StateFlow<ConversationUiState> = _uiState.asStateFlow()

    private var boundKey: String? = null
    private var boundChatId: String = ""
    private var boundUid: String = ""
    private var chatJob: Job? = null
    private var messagesJob: Job? = null
    private var typingJob: Job? = null
    private var typingDebounceJob: Job? = null
    private var isCurrentlyTyping = false
    private var rtdbMembersSynced = false
    private val memberProfileJobs = mutableMapOf<String, Job>()
    private val memberPresenceJobs = mutableMapOf<String, Job>()

    private var liveMessages: List<ChatMessage> = emptyList()
    private var olderMessages: List<ChatMessage> = emptyList()
    private var liveOldestCursor: DocumentSnapshot? = null
    private var paginatedCursor: DocumentSnapshot? = null
    private var hasPaginated = false

    private var isPersistedChat = false

    /**
     * When readOnly = true (used by Contact Info & Group Info screens), strictly observes
     * chat/member data without ever marking messages read or mutating RTDB/Firestore.
     * Supports lazy unsent private drafts when initialPeerUid is supplied and chat doc doesn't exist yet.
     */
    fun bind(
        chatId: String,
        currentUid: String,
        readOnly: Boolean = false,
        initialPeerUid: String? = null
    ) {
        val key = "$chatId|$currentUid|$readOnly|${initialPeerUid.orEmpty()}"
        if (boundKey == key) return
        boundKey = key
        boundChatId = chatId
        boundUid = currentUid

        chatJob?.cancel()
        messagesJob?.cancel()
        typingJob?.cancel()
        typingDebounceJob?.cancel()
        memberProfileJobs.values.forEach { it.cancel() }
        memberProfileJobs.clear()
        memberPresenceJobs.values.forEach { it.cancel() }
        memberPresenceJobs.clear()

        liveMessages = emptyList()
        olderMessages = emptyList()
        liveOldestCursor = null
        paginatedCursor = null
        hasPaginated = false
        isCurrentlyTyping = false
        rtdbMembersSynced = false
        isPersistedChat = false

        _uiState.value = ConversationUiState(chatId = chatId, isLoading = true)

        fun startMessagesAndTypingObservers() {
            if (messagesJob == null) {
                messagesJob = viewModelScope.launch {
                    repository.observeLatestMessages(chatId, ChatRepository.MESSAGE_PAGE_SIZE)
                        .catch { err ->
                            _uiState.update {
                                it.copy(isLoading = false, errorMessage = err.localizedMessage)
                            }
                        }
                        .collect { page ->
                            liveMessages = page.messages
                            liveOldestCursor = page.oldestSnapshot
                            _uiState.update { state ->
                                state.copy(
                                    messages = mergeMessages(olderMessages, liveMessages),
                                    isLoading = false,
                                    hasMore = if (hasPaginated) state.hasMore else page.hasMore,
                                    errorMessage = null
                                )
                            }
                        }
                }
            }
            if (!readOnly && typingJob == null) {
                typingJob = viewModelScope.launch {
                    presenceRepository.observeTyping(chatId, currentUid).collect { names ->
                        _uiState.update { it.copy(typingNames = names) }
                    }
                }
            }
        }

        chatJob = viewModelScope.launch {
            repository.observeChat(chatId)
                .catch { err ->
                    _uiState.update { it.copy(isLoading = false, errorMessage = err.localizedMessage) }
                }
                .collect { chat ->
                    if (chat != null) {
                        isPersistedChat = true
                        _uiState.update { it.copy(chat = chat) }
                        if (!readOnly && !rtdbMembersSynced && chat.members.isNotEmpty() && chat.hasVisibleActivity) {
                            rtdbMembersSynced = true
                            launch { presenceRepository.syncChatMembersInRtdb(chatId, chat.members) }
                        }

                        if (!readOnly) {
                            val unread = chat.unreadCounts[currentUid] ?: 0
                            val lastMs = chat.lastMessageAtMillis ?: 0L
                            val myReadMs = chat.readCursors[currentUid] ?: 0L
                            val needsReadCursor = chat.lastMessageSenderId != null &&
                                chat.lastMessageSenderId != currentUid &&
                                lastMs > 0L &&
                                myReadMs < lastMs

                            if (unread > 0 || needsReadCursor) {
                                launch { runCatching { repository.markChatAsRead(chatId, currentUid) } }
                            }
                        }

                        subscribeMemberProfilesAndPresence(chat, currentUid)
                        startMessagesAndTypingObservers()
                    } else if (!initialPeerUid.isNullOrBlank()) {
                        // Unsent lazy draft private conversation — no Firestore doc or messages listener yet
                        val draftMembers = listOf(currentUid, initialPeerUid).sorted()
                        val draftChat = ChatSummary(
                            chatId = chatId,
                            type = "private",
                            members = draftMembers,
                            createdBy = currentUid
                        )
                        _uiState.update {
                            it.copy(
                                chat = draftChat,
                                isLoading = false,
                                errorMessage = null
                            )
                        }
                        subscribeMemberProfilesAndPresence(draftChat, currentUid)
                    } else {
                        _uiState.update { it.copy(isLoading = false) }
                    }
                }
        }
    }

    private fun subscribeMemberProfilesAndPresence(chat: ChatSummary, currentUid: String) {
        val peerUid = if (chat.type == "private") chat.members.firstOrNull { it != currentUid } else null
        chat.members.forEach { memberUid ->
            if (!memberProfileJobs.containsKey(memberUid)) {
                memberProfileJobs[memberUid] = viewModelScope.launch {
                    repository.observeUserProfile(memberUid).collect { profile ->
                        if (profile != null) {
                            _uiState.update { state ->
                                state.copy(
                                    membersByUid = state.membersByUid + (memberUid to profile),
                                    peer = if (memberUid == peerUid) profile else state.peer
                                )
                            }
                        }
                    }
                }
            }
            if (memberUid != currentUid && !memberPresenceJobs.containsKey(memberUid)) {
                memberPresenceJobs[memberUid] = viewModelScope.launch {
                    presenceRepository.observeUserPresence(memberUid).collect { presence ->
                        _uiState.update { state ->
                            state.copy(presenceByUid = state.presenceByUid + (memberUid to presence))
                        }
                    }
                }
            }
        }
    }

    fun onDraftChanged(currentUid: String, currentUserName: String, draft: String) {
        val chatId = _uiState.value.chatId
        if (chatId.isBlank() || !isPersistedChat) return
        typingDebounceJob?.cancel()

        if (draft.trim().isEmpty()) {
            if (isCurrentlyTyping) {
                isCurrentlyTyping = false
                viewModelScope.launch {
                    presenceRepository.setTypingStatus(chatId, currentUid, currentUserName, false)
                }
            }
            return
        }

        if (!isCurrentlyTyping) {
            isCurrentlyTyping = true
            viewModelScope.launch {
                presenceRepository.setTypingStatus(chatId, currentUid, currentUserName, true)
            }
        }

        typingDebounceJob = viewModelScope.launch {
            delay(3_000L)
            isCurrentlyTyping = false
            presenceRepository.setTypingStatus(chatId, currentUid, currentUserName, false)
        }
    }

    fun clearTyping(currentUid: String, currentUserName: String = "") {
        typingDebounceJob?.cancel()
        if (!isCurrentlyTyping) return
        isCurrentlyTyping = false
        val chatId = _uiState.value.chatId
        if (chatId.isNotBlank()) {
            viewModelScope.launch {
                presenceRepository.setTypingStatus(chatId, currentUid, currentUserName, false)
            }
        }
    }

    fun clearBanners() {
        _uiState.update { it.copy(errorMessage = null, actionMessage = null) }
    }

    fun loadOlder() {
        val state = _uiState.value
        val cursor = paginatedCursor ?: liveOldestCursor ?: return
        if (state.isLoadingOlder || state.chatId.isBlank()) return

        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingOlder = true, errorMessage = null) }
            runCatching {
                repository.loadOlderMessages(state.chatId, cursor, ChatRepository.MESSAGE_PAGE_SIZE)
            }
                .onSuccess { page ->
                    hasPaginated = true
                    if (page.oldestSnapshot != null) {
                        paginatedCursor = page.oldestSnapshot
                    }
                    olderMessages = page.messages + olderMessages
                    _uiState.update {
                        it.copy(
                            messages = mergeMessages(olderMessages, liveMessages),
                            isLoadingOlder = false,
                            hasMore = page.hasMore
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isLoadingOlder = false, errorMessage = err.localizedMessage)
                    }
                }
        }
    }

    fun sendMessage(currentUid: String, text: String, replyTo: ReplyToData?, onSent: () -> Unit) {
        val state = _uiState.value
        val recipientIds = state.chat?.members?.filter { it != currentUid }.orEmpty()
        if (state.chatId.isBlank()) return

        clearTyping(currentUid)
        viewModelScope.launch {
            _uiState.update { it.copy(isSending = true, errorMessage = null) }
            runCatching {
                repository.sendTextMessage(
                    chatId = state.chatId,
                    senderId = currentUid,
                    recipientIds = recipientIds,
                    text = text,
                    replyTo = replyTo
                )
            }
                .onSuccess {
                    _uiState.update { it.copy(isSending = false) }
                    onSent()
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isSending = false,
                            errorMessage = mapChatError(err)
                        )
                    }
                }
        }
    }

    fun sendMedia(
        currentUid: String,
        fileName: String,
        mimeType: String?,
        bytes: ByteArray,
        caption: String,
        replyTo: ReplyToData?,
        onSent: () -> Unit
    ) {
        val state = _uiState.value
        val recipientIds = state.chat?.members?.filter { it != currentUid }.orEmpty()
        if (state.chatId.isBlank()) return

        clearTyping(currentUid)
        viewModelScope.launch {
            _uiState.update { it.copy(isSending = true, uploadProgress = 0, errorMessage = null) }
            runCatching {
                repository.sendMediaMessage(
                    chatId = state.chatId,
                    senderId = currentUid,
                    recipientIds = recipientIds,
                    fileName = fileName,
                    rawMimeType = mimeType,
                    bytes = bytes,
                    caption = caption,
                    replyTo = replyTo,
                    onProgress = { pct -> _uiState.update { it.copy(uploadProgress = pct) } }
                )
            }
                .onSuccess {
                    _uiState.update { it.copy(isSending = false, uploadProgress = null) }
                    onSent()
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isSending = false,
                            uploadProgress = null,
                            errorMessage = mapChatError(err)
                        )
                    }
                }
        }
    }

    fun editMessage(messageId: String, newText: String, onDone: () -> Unit) {
        val state = _uiState.value
        val isLatest = state.messages.lastOrNull()?.messageId == messageId
        viewModelScope.launch {
            _uiState.update { it.copy(isSending = true, errorMessage = null) }
            runCatching {
                repository.editTextMessage(state.chatId, messageId, newText, isLatest)
            }
                .onSuccess {
                    _uiState.update { it.copy(isSending = false) }
                    onDone()
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isSending = false, errorMessage = err.localizedMessage)
                    }
                }
        }
    }

    fun deleteMessage(messageId: String) {
        val state = _uiState.value
        val isLatest = state.messages.lastOrNull()?.messageId == messageId
        viewModelScope.launch {
            _uiState.update { it.copy(errorMessage = null) }
            runCatching {
                repository.deleteOwnMessage(state.chatId, messageId, isLatest)
            }.onFailure { err ->
                _uiState.update { it.copy(errorMessage = err.localizedMessage) }
            }
        }
    }

    fun blockUser(currentUid: String, targetUid: String) {
        viewModelScope.launch {
            runCatching { repository.blockUser(currentUid, targetUid) }
                .onSuccess { _uiState.update { it.copy(actionMessage = "User blocked.") } }
                .onFailure { err -> _uiState.update { it.copy(errorMessage = err.localizedMessage) } }
        }
    }

    fun unblockUser(currentUid: String, targetUid: String) {
        viewModelScope.launch {
            runCatching { repository.unblockUser(currentUid, targetUid) }
                .onSuccess { _uiState.update { it.copy(actionMessage = "User unblocked.") } }
                .onFailure { err -> _uiState.update { it.copy(errorMessage = err.localizedMessage) } }
        }
    }

    // Group Management Actions
    fun updateGroupDetails(
        name: String,
        description: String,
        avatarBytes: ByteArray? = null,
        avatarMimeType: String? = null
    ) {
        val chatId = _uiState.value.chatId
        if (chatId.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSending = true, uploadProgress = null, errorMessage = null, actionMessage = null) }
            runCatching {
                repository.updateGroupDetails(
                    chatId = chatId,
                    name = name,
                    description = description,
                    avatarBytes = avatarBytes,
                    avatarMimeType = avatarMimeType,
                    onProgress = { pct -> _uiState.update { it.copy(uploadProgress = pct) } }
                )
            }
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isSending = false,
                            uploadProgress = null,
                            actionMessage = "Group details updated."
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isSending = false,
                            uploadProgress = null,
                            errorMessage = err.localizedMessage
                        )
                    }
                }
        }
    }

    fun addGroupMember(uid: String) {
        val chatId = _uiState.value.chatId
        if (chatId.isBlank()) return
        viewModelScope.launch {
            runCatching { repository.addGroupMembers(chatId, listOf(uid)) }
                .onSuccess { _uiState.update { it.copy(actionMessage = "Member added to group.") } }
                .onFailure { err -> _uiState.update { it.copy(errorMessage = err.localizedMessage) } }
        }
    }

    fun removeGroupMember(uid: String) {
        val chatId = _uiState.value.chatId
        if (chatId.isBlank()) return
        viewModelScope.launch {
            runCatching { repository.removeGroupMember(chatId, uid) }
                .onSuccess { _uiState.update { it.copy(actionMessage = "Member removed.") } }
                .onFailure { err -> _uiState.update { it.copy(errorMessage = err.localizedMessage) } }
        }
    }

    fun setGroupAdmin(uid: String, makeAdmin: Boolean) {
        val chatId = _uiState.value.chatId
        if (chatId.isBlank()) return
        viewModelScope.launch {
            runCatching { repository.setGroupAdminRole(chatId, uid, makeAdmin) }
                .onSuccess {
                    _uiState.update {
                        it.copy(actionMessage = if (makeAdmin) "Promoted to admin." else "Admin role removed.")
                    }
                }
                .onFailure { err -> _uiState.update { it.copy(errorMessage = err.localizedMessage) } }
        }
    }

    fun leaveGroup(currentUid: String, onLeft: () -> Unit) {
        val chatId = _uiState.value.chatId
        if (chatId.isBlank()) return
        viewModelScope.launch {
            runCatching { repository.leaveGroupChat(chatId, currentUid) }
                .onSuccess { onLeft() }
                .onFailure { err -> _uiState.update { it.copy(errorMessage = err.localizedMessage) } }
        }
    }

    suspend fun fetchSharedOverview(chatId: String, clearedAtMillis: Long?): ChatSharedOverview {
        return repository.fetchChatSharedOverview(chatId, clearedAtMillis)
    }

    suspend fun fetchMediaPage(
        chatId: String,
        clearedAtMillis: Long?,
        cursor: DocumentSnapshot?
    ): MessagePageResult = repository.fetchChatMediaPage(chatId, clearedAtMillis, cursor)

    suspend fun fetchDocumentsPage(
        chatId: String,
        clearedAtMillis: Long?,
        cursor: DocumentSnapshot?
    ): MessagePageResult = repository.fetchChatDocumentsPage(chatId, clearedAtMillis, cursor)

    suspend fun fetchLinksPage(
        chatId: String,
        clearedAtMillis: Long?,
        cursor: DocumentSnapshot?
    ): LinkPageResult = repository.fetchChatLinksPage(chatId, clearedAtMillis, cursor)

    suspend fun searchUsersForGroup(query: String, currentUid: String): List<UserProfile> {
        return repository.searchUsersByUsername(query, currentUid)
    }

    private fun mapChatError(err: Throwable): String {
        val msg = err.localizedMessage.orEmpty()
        return if (msg.contains("PERMISSION_DENIED", ignoreCase = true)) {
            "Message blocked or not permitted (user may have blocked this conversation)."
        } else {
            msg.ifBlank { "Action failed." }
        }
    }

    override fun onCleared() {
        if (isCurrentlyTyping && boundChatId.isNotBlank() && boundUid.isNotBlank()) {
            // Best-effort non-blocking cleanup; RTDB onDisconnect also cleans up on socket close
            com.google.firebase.database.FirebaseDatabase.getInstance()
                .getReference("typing/$boundChatId/$boundUid")
                .removeValue()
        }
        super.onCleared()
    }

    private fun mergeMessages(older: List<ChatMessage>, live: List<ChatMessage>): List<ChatMessage> {
        val map = LinkedHashMap<String, ChatMessage>()
        older.forEach { map[it.messageId] = it }
        live.forEach { map[it.messageId] = it }
        return map.values.toList()
    }
}
