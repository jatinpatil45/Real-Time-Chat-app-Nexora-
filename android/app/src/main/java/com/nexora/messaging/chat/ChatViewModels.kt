package com.nexora.messaging.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.firestore.DocumentSnapshot
import com.nexora.messaging.auth.UserProfile
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ChatListUiState(
    val chats: List<ChatSummary> = emptyList(),
    val peersByUid: Map<String, UserProfile> = emptyMap(),
    val totalUnread: Int = 0,
    val isLoading: Boolean = true,
    val errorMessage: String? = null
)

class ChatListViewModel(
    private val repository: ChatRepository = ChatRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChatListUiState())
    val uiState: StateFlow<ChatListUiState> = _uiState.asStateFlow()

    private var activeUid: String? = null
    private var chatsJob: Job? = null
    private val peerJobs = mutableMapOf<String, Job>()

    fun bindUser(uid: String?) {
        if (uid == activeUid) return
        activeUid = uid
        chatsJob?.cancel()
        peerJobs.values.forEach { it.cancel() }
        peerJobs.clear()

        if (uid.isNullOrBlank()) {
            _uiState.value = ChatListUiState(isLoading = false)
            return
        }

        _uiState.update { it.copy(isLoading = true, errorMessage = null) }
        chatsJob = viewModelScope.launch {
            repository.observeUserChats(uid)
                .catch { err ->
                    _uiState.update {
                        it.copy(isLoading = false, errorMessage = err.localizedMessage)
                    }
                }
                .collect { chats ->
                    val unread = chats.sumOf { it.unreadCounts[uid] ?: 0 }
                    _uiState.update {
                        it.copy(
                            chats = chats,
                            totalUnread = unread,
                            isLoading = false,
                            errorMessage = null
                        )
                    }
                    subscribeMissingPeers(uid, chats)
                }
        }
    }

    private fun subscribeMissingPeers(currentUid: String, chats: List<ChatSummary>) {
        val peerIds = chats.flatMap { it.members }.filter { it != currentUid }.toSet()
        peerIds.forEach { peerUid ->
            if (peerJobs.containsKey(peerUid)) return@forEach
            peerJobs[peerUid] = viewModelScope.launch {
                repository.observeUserProfile(peerUid).collect { profile ->
                    if (profile != null) {
                        _uiState.update { state ->
                            state.copy(peersByUid = state.peersByUid + (peerUid to profile))
                        }
                    }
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

    fun openPrivateChat(currentUid: String, otherUid: String, onOpened: (String) -> Unit) {
        viewModelScope.launch {
            _uiState.update { it.copy(openingUid = otherUid, errorMessage = null) }
            runCatching { repository.getOrCreatePrivateChat(currentUid, otherUid) }
                .onSuccess { chatId ->
                    _uiState.update { it.copy(openingUid = null) }
                    onOpened(chatId)
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(openingUid = null, errorMessage = err.localizedMessage)
                    }
                }
        }
    }
}

data class ConversationUiState(
    val chatId: String = "",
    val chat: ChatSummary? = null,
    val peer: UserProfile? = null,
    val messages: List<ChatMessage> = emptyList(),
    val isLoading: Boolean = true,
    val isLoadingOlder: Boolean = false,
    val hasMore: Boolean = false,
    val isSending: Boolean = false,
    val errorMessage: String? = null
)

class ConversationViewModel(
    private val repository: ChatRepository = ChatRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(ConversationUiState())
    val uiState: StateFlow<ConversationUiState> = _uiState.asStateFlow()

    private var boundKey: String? = null
    private var chatJob: Job? = null
    private var peerJob: Job? = null
    private var messagesJob: Job? = null

    private var liveMessages: List<ChatMessage> = emptyList()
    private var olderMessages: List<ChatMessage> = emptyList()
    private var liveOldestCursor: DocumentSnapshot? = null
    private var paginatedCursor: DocumentSnapshot? = null
    private var hasPaginated = false

    fun bind(chatId: String, currentUid: String) {
        val key = "$chatId|$currentUid"
        if (boundKey == key) return
        boundKey = key

        chatJob?.cancel()
        peerJob?.cancel()
        messagesJob?.cancel()
        liveMessages = emptyList()
        olderMessages = emptyList()
        liveOldestCursor = null
        paginatedCursor = null
        hasPaginated = false

        _uiState.value = ConversationUiState(chatId = chatId, isLoading = true)

        chatJob = viewModelScope.launch {
            repository.observeChat(chatId)
                .catch { err ->
                    _uiState.update { it.copy(errorMessage = err.localizedMessage) }
                }
                .collect { chat ->
                    _uiState.update { it.copy(chat = chat) }
                    if (chat != null) {
                        val unread = chat.unreadCounts[currentUid] ?: 0
                        if (unread > 0) {
                            runCatching { repository.markChatAsRead(chatId, currentUid) }
                        }
                        val peerUid = chat.members.firstOrNull { it != currentUid }
                        if (peerUid != null && peerJob == null) {
                            peerJob = launch {
                                repository.observeUserProfile(peerUid).collect { peer ->
                                    _uiState.update { it.copy(peer = peer) }
                                }
                            }
                        }
                    }
                }
        }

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
        val recipientId = state.chat?.members?.firstOrNull { it != currentUid }
            ?: state.peer?.uid
            ?: return

        viewModelScope.launch {
            _uiState.update { it.copy(isSending = true, errorMessage = null) }
            runCatching {
                repository.sendTextMessage(
                    chatId = state.chatId,
                    senderId = currentUid,
                    recipientId = recipientId,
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
                        it.copy(isSending = false, errorMessage = err.localizedMessage)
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

    private fun mergeMessages(older: List<ChatMessage>, live: List<ChatMessage>): List<ChatMessage> {
        val map = LinkedHashMap<String, ChatMessage>()
        older.forEach { map[it.messageId] = it }
        live.forEach { map[it.messageId] = it }
        return map.values.toList()
    }
}
