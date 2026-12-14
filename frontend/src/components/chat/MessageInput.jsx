import { useState, useRef, useEffect, useCallback } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Send, Smile, X, Reply, Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import * as messagingApi from '../../services/api/messagingApi';
import { AUDIT_CATEGORIES, logAudit } from '../../core/audit/auditLogger';

const EMOJI_PALETTE = ['😀', '😂', '❤️', '🔥', '👍', '🎉', '🚀', '👏', '🤔', '🙌', '💯', '✨'];

/**
 * Generates a unique client correlation ID for optimistic message reconciliation.
 * @returns {string}
 */
function createClientMessageId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Message Composer supporting Optimistic Command sending, reply-to context,
 * inline editing, quick emoji insertion, draft DM creation, and debounced typing emits.
 */
export const MessageInput = () => {
  const [content, setContent] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { user } = useAuth();
  const { socket } = useSocket();
  const typingTimeoutRef = useRef(null);
  const inputRef = useRef(null);

  const {
    selectedConv,
    draftRecipient,
    conversations,
    setConversations,
    setSelectedConv,
    addOptimisticMessage,
    reconcileMessage,
    markOptimisticFailed,
    updateMessage,
  } = useChatStore(
    useShallow((s) => ({
      selectedConv: s.selectedConv,
      draftRecipient: s.draftRecipient,
      conversations: s.conversations,
      setConversations: s.setConversations,
      setSelectedConv: s.setSelectedConv,
      addOptimisticMessage: s.addOptimisticMessage,
      reconcileMessage: s.reconcileMessage,
      markOptimisticFailed: s.markOptimisticFailed,
      updateMessage: s.updateMessage,
    }))
  );

  const { replyingTo, editingMessage, clearComposerContext } = useUiStore(
    useShallow((s) => ({
      replyingTo: s.replyingTo,
      editingMessage: s.editingMessage,
      clearComposerContext: s.clearComposerContext,
    }))
  );

  const otherParticipant =
    draftRecipient ||
    selectedConv?.participants?.find((p) => (p._id || p) !== user?._id);
  const receiverId = otherParticipant?._id || otherParticipant;

  // Populate input when entering edit mode
  useEffect(() => {
    if (editingMessage) {
      setContent(editingMessage.content || '');
      inputRef.current?.focus();
    }
  }, [editingMessage]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (socket && selectedConv && receiverId) {
        socket.emit('user:stopped-typing', {
          conversationId: selectedConv._id,
          receiverId,
        });
      }
    };
  }, [socket, selectedConv?._id, receiverId]);

  const sendOptimisticMessage = useCallback(
    async ({ text, replyToMsg, existingClientMsgId }) => {
      const clientMessageId = existingClientMsgId || createClientMessageId();

      if (!existingClientMsgId) {
        addOptimisticMessage({
          _id: clientMessageId,
          clientMessageId,
          conversationId: selectedConv?._id || 'draft',
          senderId: user,
          receiverId,
          content: text,
          messageType: 'text',
          replyTo: replyToMsg || null,
          reactions: [],
          createdAt: new Date().toISOString(),
          optimisticStatus: 'sending',
        });
      }

      try {
        const persisted = await messagingApi.sendMessage({
          ...(selectedConv?._id ? { conversationId: selectedConv._id } : {}),
          receiverId,
          content: text,
          ...(replyToMsg?._id ? { replyTo: replyToMsg._id } : {}),
        });

        reconcileMessage(clientMessageId, persisted);

        // If this was a brand new draft DM, refresh sidebar conversations and select it
        if (!selectedConv && persisted.conversationId) {
          const freshList = await messagingApi.getConversations();
          setConversations(freshList);
          const createdConv = freshList.find(
            (c) => c._id === persisted.conversationId
          );
          if (createdConv) {
            setSelectedConv(createdConv);
          }
        }

        logAudit({
          category: AUDIT_CATEGORIES.MESSAGING,
          action: 'MESSAGE_SENT',
          status: 'success',
          actorId: user?._id,
          targetId: persisted.conversationId,
        });
      } catch (error) {
        markOptimisticFailed(clientMessageId);
        toast.error(
          error?.isCircuitOpen
            ? error.message
            : error?.response?.data?.message || 'Failed to send message'
        );
      }
    },
    [
      selectedConv,
      receiverId,
      user,
      addOptimisticMessage,
      reconcileMessage,
      markOptimisticFailed,
      setConversations,
      setSelectedConv,
    ]
  );

  // Listen for retry triggers dispatched from MessageBubble via custom event
  useEffect(() => {
    const handleRetry = (e) => {
      const msg = e.detail;
      if (msg?.content) {
        sendOptimisticMessage({
          text: msg.content,
          replyToMsg: msg.replyTo,
          existingClientMsgId: msg.clientMessageId,
        });
      }
    };
    window.addEventListener('pulsemesh:retry-message', handleRetry);
    return () =>
      window.removeEventListener('pulsemesh:retry-message', handleRetry);
  }, [sendOptimisticMessage]);

  if (!selectedConv && !draftRecipient) return null;

  const handleTyping = (e) => {
    const nextVal = e.target.value;
    setContent(nextVal);

    if (socket && selectedConv?._id && receiverId) {
      socket.emit('user:typing', {
        conversationId: selectedConv._id,
        receiverId,
      });

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('user:stopped-typing', {
          conversationId: selectedConv._id,
          receiverId,
        });
      }, 2000);
    }
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    const trimmed = content.trim();
    if (!trimmed || submitting) return;

    if (socket && selectedConv?._id && receiverId) {
      socket.emit('user:stopped-typing', {
        conversationId: selectedConv._id,
        receiverId,
      });
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    }

    if (editingMessage) {
      try {
        setSubmitting(true);
        const updated = await messagingApi.editMessage(
          editingMessage._id,
          trimmed
        );
        updateMessage(updated);
        clearComposerContext();
        setContent('');
        logAudit({
          category: AUDIT_CATEGORIES.MESSAGING,
          action: 'MESSAGE_EDITED',
          status: 'info',
          actorId: user?._id,
          targetId: editingMessage._id,
        });
      } catch (error) {
        toast.error(error?.response?.data?.message || 'Failed to edit message');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const replyCtx = replyingTo;
    setContent('');
    setShowEmojiPicker(false);
    clearComposerContext();
    await sendOptimisticMessage({ text: trimmed, replyToMsg: replyCtx });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      clearComposerContext();
      setShowEmojiPicker(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="px-4 py-3 bg-[var(--bg-card)] border-t border-[var(--border)] shrink-0 relative">
      {/* Reply or Edit Context Banner */}
      {(replyingTo || editingMessage) && (
        <div className="max-w-4xl mx-auto mb-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {editingMessage ? (
              <Pencil size={14} className="text-[var(--primary)] shrink-0" />
            ) : (
              <Reply size={14} className="text-[var(--primary)] shrink-0" />
            )}
            <span className="font-semibold text-[var(--primary)] shrink-0">
              {editingMessage ? 'Editing message:' : 'Replying to:'}
            </span>
            <span className="truncate text-[var(--text-secondary)]">
              {(editingMessage || replyingTo)?.content || 'Attachment'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearComposerContext();
              if (editingMessage) setContent('');
            }}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Quick Emoji Picker Popover */}
      {showEmojiPicker && (
        <div className="absolute bottom-20 left-6 p-2.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] shadow-xl grid grid-cols-6 gap-1.5 z-20">
          {EMOJI_PALETTE.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                setContent((prev) => `${prev}${emoji}`);
                inputRef.current?.focus();
              }}
              className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] text-base flex items-center justify-center cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-end gap-2.5 max-w-4xl mx-auto"
      >
        <div className="flex-1 relative bg-[var(--bg-surface)] border border-[var(--border)] rounded-2xl flex items-end shadow-sm focus-within:border-[var(--primary)] transition-colors">
          <button
            type="button"
            onClick={() => setShowEmojiPicker((s) => !s)}
            title="Insert Emoji"
            className="p-3 text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors cursor-pointer"
          >
            <Smile size={20} />
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            value={content}
            onChange={handleTyping}
            onKeyDown={handleKeyDown}
            placeholder={
              draftRecipient
                ? `Message @${draftRecipient.username}...`
                : 'Type a message... (Enter to send, Shift+Enter for newline)'
            }
            className="w-full max-h-32 resize-none bg-transparent border-none focus:outline-none py-3 pr-4 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)]"
          />
        </div>

        <button
          type="submit"
          disabled={!content.trim() || submitting}
          className="p-3.5 bg-[var(--primary)] text-white rounded-full hover:bg-[var(--primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md active:scale-95 cursor-pointer"
        >
          <Send
            size={18}
            className={content.trim() ? 'translate-x-0.5 -translate-y-0.5' : ''}
          />
        </button>
      </form>
    </div>
  );
};
