import { create } from 'zustand';

/**
 * Chat Domain Store (Zustand)
 * Manages live conversations, active chat selection, optimistic message reconciliation,
 * cursor pagination metadata, scoped presence, typing indicators, and unread counters.
 */
export const useChatStore = create((set) => ({
  conversations: [],
  selectedConv: null,
  draftRecipient: null, // Target user when starting a DM before first message exists
  messages: [],
  pagination: {
    hasMore: false,
    nextCursor: null,
    loadingMore: false,
  },
  onlineUsers: [],
  typingUsers: {}, // { conversationId: [userId1, ...] }
  unreadCounts: {}, // { conversationId: number }

  /** Replaces the hydrated sidebar conversations list. */
  setConversations: (conversations) => set({ conversations }),

  /** Selects an active conversation, clears draft state & unread count. */
  setSelectedConv: (conv) =>
    set((state) => {
      if (!conv) {
        return { selectedConv: null, draftRecipient: null, messages: [] };
      }
      const nextUnread = { ...state.unreadCounts };
      delete nextUnread[conv._id];
      return {
        selectedConv: conv,
        draftRecipient: null,
        unreadCounts: nextUnread,
      };
    }),

  /** Opens a draft DM composer for a friend/user who doesn't have an active conversation yet. */
  startDraftConversation: (recipientUser) =>
    set((state) => {
      const existing = state.conversations.find((c) =>
        c.participants?.some((p) => (p._id || p) === recipientUser._id)
      );
      if (existing) {
        const nextUnread = { ...state.unreadCounts };
        delete nextUnread[existing._id];
        return {
          selectedConv: existing,
          draftRecipient: null,
          unreadCounts: nextUnread,
        };
      }
      return {
        selectedConv: null,
        draftRecipient: recipientUser,
        messages: [],
        pagination: { hasMore: false, nextCursor: null, loadingMore: false },
      };
    }),

  /** Sets initial page of messages and cursor pagination metadata. */
  setMessages: (messages, pagination = { hasMore: false, nextCursor: null }) =>
    set({
      messages,
      pagination: {
        hasMore: Boolean(pagination?.hasMore),
        nextCursor: pagination?.nextCursor || null,
        loadingMore: false,
      },
    }),

  /** Prepends older paginated messages while deduplicating by `_id`. */
  prependMessages: (olderMessages, pagination) =>
    set((state) => {
      const existingIds = new Set(state.messages.map((m) => m._id));
      const uniqueOlder = olderMessages.filter((m) => !existingIds.has(m._id));
      return {
        messages: [...uniqueOlder, ...state.messages],
        pagination: {
          hasMore: Boolean(pagination?.hasMore),
          nextCursor: pagination?.nextCursor || null,
          loadingMore: false,
        },
      };
    }),

  setLoadingMore: (loadingMore) =>
    set((state) => ({
      pagination: { ...state.pagination, loadingMore },
    })),

  /** Appends an optimistic pending message immediately before HTTP persistence resolves. */
  addOptimisticMessage: (tempMessage) =>
    set((state) => ({
      messages: [...state.messages, tempMessage],
    })),

  /** Replaces an optimistic pending message with the server-persisted record. */
  reconcileMessage: (clientMessageId, persistedMessage) =>
    set((state) => {
      const hasPersistedAlready = state.messages.some(
        (m) => m._id === persistedMessage._id
      );
      const nextMessages = hasPersistedAlready
        ? state.messages.filter((m) => m.clientMessageId !== clientMessageId)
        : state.messages.map((m) =>
            m.clientMessageId === clientMessageId ? persistedMessage : m
          );

      const convIndex = state.conversations.findIndex(
        (c) => c._id === persistedMessage.conversationId
      );
      let nextConversations = state.conversations;
      if (convIndex > -1) {
        const updatedConv = {
          ...state.conversations[convIndex],
          lastMessage: persistedMessage,
          lastMessageTime: persistedMessage.createdAt,
          updatedAt: persistedMessage.createdAt,
        };
        nextConversations = [
          updatedConv,
          ...state.conversations.filter((_, idx) => idx !== convIndex),
        ];
      }

      return { messages: nextMessages, conversations: nextConversations };
    }),

  /** Marks an optimistic message as failed so the user can retry or discard. */
  markOptimisticFailed: (clientMessageId) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m.clientMessageId === clientMessageId
          ? { ...m, optimisticStatus: 'failed' }
          : m
      ),
    })),

  /** Removes a failed optimistic message before retrying or canceling. */
  removeOptimisticMessage: (clientMessageId) =>
    set((state) => ({
      messages: state.messages.filter((m) => m.clientMessageId !== clientMessageId),
    })),

  /**
   * Handles incoming real-time `message:receive` events:
   * deduplicates, appends to active message list, bubbles conversation to top,
   * and increments unread badge if the conversation is not currently focused.
   */
  addMessage: (message, currentUserId = null) =>
    set((state) => {
      const isActiveConv =
        state.selectedConv && state.selectedConv._id === message.conversationId;

      const nextMessages = isActiveConv
        ? state.messages.some(
            (m) =>
              m._id === message._id ||
              (message.clientMessageId && m.clientMessageId === message.clientMessageId)
          )
          ? state.messages
          : [...state.messages, message]
        : state.messages;

      const convIndex = state.conversations.findIndex(
        (c) => c._id === message.conversationId
      );
      let nextConversations = state.conversations;
      if (convIndex > -1) {
        const updatedConv = {
          ...state.conversations[convIndex],
          lastMessage: message,
          lastMessageTime: message.createdAt || new Date().toISOString(),
          updatedAt: message.createdAt || new Date().toISOString(),
        };
        nextConversations = [
          updatedConv,
          ...state.conversations.filter((_, idx) => idx !== convIndex),
        ];
      }

      const senderId = message.senderId?._id || message.senderId;
      const isFromOther =
        currentUserId && senderId && senderId.toString() !== currentUserId.toString();

      const nextUnread = { ...state.unreadCounts };
      if (!isActiveConv && isFromOther) {
        nextUnread[message.conversationId] =
          (nextUnread[message.conversationId] || 0) + 1;
      }

      return {
        messages: nextMessages,
        conversations: nextConversations,
        unreadCounts: nextUnread,
      };
    }),

  clearUnread: (conversationId) =>
    set((state) => {
      if (!state.unreadCounts[conversationId]) return state;
      const next = { ...state.unreadCounts };
      delete next[conversationId];
      return { unreadCounts: next };
    }),

  updateMessage: (updatedMsg) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m._id === updatedMsg._id ? { ...m, ...updatedMsg } : m
      ),
    })),

  markMessageDeleted: (messageId) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m._id === messageId
          ? { ...m, isDeleted: true, content: '', imageUrl: null, fileUrl: null }
          : m
      ),
    })),

  updateMessageReactions: (messageId, reactions) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m._id === messageId ? { ...m, reactions } : m
      ),
    })),

  markMessageRead: (messageId) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m._id === messageId ? { ...m, status: 'read', isRead: true } : m
      ),
    })),

  markConversationRead: (conversationId) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m.conversationId === conversationId
          ? { ...m, status: 'read', isRead: true }
          : m
      ),
    })),

  setOnlineUsers: (users) => set({ onlineUsers: users }),

  updateUserStatus: (userId, status) =>
    set((state) => {
      const onlineSet = new Set(state.onlineUsers);
      if (status === 'online') {
        onlineSet.add(userId);
      } else {
        onlineSet.delete(userId);
      }

      const updatedConversations = state.conversations.map((conv) => ({
        ...conv,
        participants: conv.participants.map((p) =>
          p._id === userId ? { ...p, status } : p
        ),
      }));

      const updatedSelectedConv = state.selectedConv
        ? {
            ...state.selectedConv,
            participants: state.selectedConv.participants.map((p) =>
              p._id === userId ? { ...p, status } : p
            ),
          }
        : null;

      return {
        onlineUsers: Array.from(onlineSet),
        conversations: updatedConversations,
        selectedConv: updatedSelectedConv,
      };
    }),

  addUserTyping: (conversationId, userId) =>
    set((state) => {
      const currentTyping = state.typingUsers[conversationId] || [];
      if (!currentTyping.includes(userId)) {
        return {
          typingUsers: {
            ...state.typingUsers,
            [conversationId]: [...currentTyping, userId],
          },
        };
      }
      return state;
    }),

  removeUserTyping: (conversationId, userId) =>
    set((state) => {
      const currentTyping = state.typingUsers[conversationId] || [];
      return {
        typingUsers: {
          ...state.typingUsers,
          [conversationId]: currentTyping.filter((id) => id !== userId),
        },
      };
    }),

  resetChatState: () =>
    set({
      conversations: [],
      selectedConv: null,
      draftRecipient: null,
      messages: [],
      pagination: { hasMore: false, nextCursor: null, loadingMore: false },
      onlineUsers: [],
      typingUsers: {},
      unreadCounts: {},
    }),
}));
