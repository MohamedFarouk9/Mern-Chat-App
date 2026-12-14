/**
 * Messaging & Conversation API Repository
 * Encapsulates all conversation fetching, cursor pagination, mutations, and reactions.
 */

import api from '../../api/axios';

/**
 * Fetches all non-archived conversations for the authenticated user.
 * @returns {Promise<Array<object>>}
 */
export const getConversations = async () => {
  const { data } = await api.get('/api/message/conversations');
  return data.conversations || [];
};

/**
 * Fetches cursor-paginated messages for a specific conversation.
 *
 * @param {string} conversationId
 * @param {{ limit?: number, before?: string }} [options]
 * @returns {Promise<{ conversation: object, messages: Array<object>, pagination: { limit: number, hasMore: boolean, nextCursor: string | null } }>}
 */
export const getConversationMessages = async (
  conversationId,
  { limit = 50, before } = {}
) => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (before) params.set('before', before);

  const { data } = await api.get(
    `/api/message/conversation/${conversationId}?${params.toString()}`
  );
  return {
    conversation: data.conversation,
    messages: data.messages || [],
    pagination: data.pagination || { limit, hasMore: false, nextCursor: null },
  };
};

/**
 * Persists and broadcasts a new message (creates conversation automatically if receiverId only).
 *
 * @param {{ receiverId?: string, conversationId?: string, content?: string, messageType?: string, imageUrl?: string, fileUrl?: string, replyTo?: string }} payload
 * @returns {Promise<object>} Persisted message document.
 */
export const sendMessage = async (payload) => {
  const { data } = await api.post('/api/message/send', payload);
  return data.message;
};

/**
 * Updates message text content (`isEdited: true`).
 * @param {string} messageId
 * @param {string} content
 * @returns {Promise<object>}
 */
export const editMessage = async (messageId, content) => {
  const { data } = await api.put(`/api/message/${messageId}`, { content });
  return data.message;
};

/**
 * Soft-deletes a message owned by the current user.
 * @param {string} messageId
 * @returns {Promise<{ messageId: string, conversationId: string }>}
 */
export const deleteMessage = async (messageId) => {
  const { data } = await api.delete(`/api/message/${messageId}`);
  return data;
};

/**
 * Marks a single message as read.
 * @param {string} messageId
 * @returns {Promise<void>}
 */
export const markMessageRead = async (messageId) => {
  await api.put(`/api/message/${messageId}/read`);
};

/**
 * Marks all unread messages in a conversation as read in one batch operation.
 * @param {string} conversationId
 * @returns {Promise<{ modifiedCount: number, readAt: string }>}
 */
export const markConversationRead = async (conversationId) => {
  const { data } = await api.put(
    `/api/message/conversation/${conversationId}/read`
  );
  return data;
};

/**
 * Adds an emoji reaction to a message.
 * @param {string} messageId
 * @param {string} emoji
 * @returns {Promise<Array<{ userId: string, emoji: string }>>}
 */
export const addReaction = async (messageId, emoji) => {
  const { data } = await api.post(`/api/message/${messageId}/reaction`, {
    emoji,
  });
  return data.reactions || [];
};

/**
 * Removes an emoji reaction from a message.
 * Note: Axios DELETE requires body inside `{ data: ... }`.
 *
 * @param {string} messageId
 * @param {string} emoji
 * @returns {Promise<Array<{ userId: string, emoji: string }>>}
 */
export const removeReaction = async (messageId, emoji) => {
  const { data } = await api.delete(`/api/message/${messageId}/reaction`, {
    data: { emoji },
  });
  return data.reactions || [];
};
