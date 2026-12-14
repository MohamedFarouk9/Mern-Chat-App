import { create } from 'zustand';

export const useChatStore = create((set) => ({
  conversations: [],
  selectedConv: null,
  messages: [],
  onlineUsers: [],
  typingUsers: {}, // { conversationId: [userId1, userId2] }

  setConversations: (conversations) => set({ conversations }),
  setSelectedConv: (conv) => set({ selectedConv: conv }),
  setMessages: (messages) => set({ messages }),

  addMessage: (message) =>
    set((state) => {
      const nextMessages =
        state.selectedConv && state.selectedConv._id === message.conversationId
          ? state.messages.some((m) => m._id === message._id)
            ? state.messages
            : [...state.messages, message]
          : state.messages;

      // Update conversation preview and move it to the top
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

      return {
        messages: nextMessages,
        conversations: nextConversations,
      };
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
}));
