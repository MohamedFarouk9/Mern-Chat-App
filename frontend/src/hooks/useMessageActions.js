import { useMemo } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useChatStore } from '../stores/chatStore';
import { useUiStore } from '../stores/uiStore';
import * as messagingApi from '../services/api/messagingApi';
import { AUDIT_CATEGORIES, logAudit } from '../core/audit/auditLogger';
import { APP_EVENTS, eventBus } from '../core/events/eventBus';

/**
 * Encapsulates message bubble mutations (reactions, delete, edit trigger, reply trigger, retry)
 * so `MessageBubble.jsx` stays a clean presentational component.
 *
 * @param {object} message - Target message object.
 */
export function useMessageActions(message) {
  const { user } = useAuth();
  const updateMessageReactions = useChatStore((s) => s.updateMessageReactions);
  const markMessageDeleted = useChatStore((s) => s.markMessageDeleted);
  const removeOptimisticMessage = useChatStore((s) => s.removeOptimisticMessage);
  const setReplyingTo = useUiStore((s) => s.setReplyingTo);
  const setEditingMessage = useUiStore((s) => s.setEditingMessage);

  const groupedReactions = useMemo(() => {
    const map = new Map();
    (message?.reactions || []).forEach((r) => {
      const uid = r.userId?._id || r.userId;
      const entry = map.get(r.emoji) || {
        emoji: r.emoji,
        count: 0,
        reactedByMe: false,
      };
      entry.count += 1;
      if (uid === user?._id) entry.reactedByMe = true;
      map.set(r.emoji, entry);
    });
    return Array.from(map.values());
  }, [message?.reactions, user?._id]);

  const toggleReaction = async (emoji) => {
    if (
      !message?._id ||
      message.optimisticStatus === 'sending' ||
      message.optimisticStatus === 'failed'
    ) {
      return;
    }
    const existing = groupedReactions.find((g) => g.emoji === emoji);
    try {
      const nextReactions = existing?.reactedByMe
        ? await messagingApi.removeReaction(message._id, emoji)
        : await messagingApi.addReaction(message._id, emoji);
      updateMessageReactions(message._id, nextReactions);
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Could not update reaction');
    }
  };

  const deleteMessage = async () => {
    if (!message?._id) return;
    try {
      await messagingApi.deleteMessage(message._id);
      markMessageDeleted(message._id);
      logAudit({
        category: AUDIT_CATEGORIES.MESSAGING,
        action: 'MESSAGE_DELETED',
        status: 'info',
        actorId: user?._id,
        targetId: message._id,
      });
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to delete message');
    }
  };

  const retryFailed = () => {
    eventBus.emit(APP_EVENTS.MESSAGE_RETRY, message);
  };

  const discardFailed = () => {
    if (message?.clientMessageId) {
      removeOptimisticMessage(message.clientMessageId);
    }
  };

  return {
    currentUserId: user?._id,
    groupedReactions,
    toggleReaction,
    deleteMessage,
    retryFailed,
    discardFailed,
    startReply: () => setReplyingTo(message),
    startEdit: () => setEditingMessage(message),
  };
}
