import { useState, useRef, useEffect, useCallback } from 'react';
import { useShallow } from 'zustand/react/shallow';
import toast from 'react-hot-toast';
import { useChatStore } from '../stores/chatStore';
import { useUiStore } from '../stores/uiStore';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import * as messagingApi from '../services/api/messagingApi';
import { AUDIT_CATEGORIES, logAudit } from '../core/audit/auditLogger';
import { APP_EVENTS, eventBus } from '../core/events/eventBus';
import { messageOutbox } from '../core/resilience/OfflineOutbox';
import { apiCircuitBreaker } from '../core/resilience/CircuitBreaker';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

/**
 * Generates a unique client correlation ID (Idempotency Key).
 * @returns {string}
 */
function createClientMessageId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Encapsulates DM composition logic: Optimistic Command sending, OfflineOutbox queuing/flushing,
 * file attachment validation (<= 5MB), drag-and-drop, inline edit, reply-to, and typing indicators.
 */
export function useMessageComposer() {
  const [content, setContent] = useState('');
  const [attachment, setAttachment] = useState(null); // { file, previewUrl, isImage }
  const [submitting, setSubmitting] = useState(false);

  const { user } = useAuth();
  const { socket } = useSocket();
  const typingTimeoutRef = useRef(null);
  const inputRef = useRef(null);

  const {
    selectedConv,
    draftRecipient,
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

  // Populate composer text when editing an existing message
  useEffect(() => {
    if (editingMessage) {
      setContent(editingMessage.content || '');
      inputRef.current?.focus();
    }
  }, [editingMessage]);

  // Revoke local object preview URLs cleanly on unmount or attachment change
  useEffect(() => {
    return () => {
      if (attachment?.previewUrl) {
        URL.revokeObjectURL(attachment.previewUrl);
      }
    };
  }, [attachment]);

  // Stop typing indicator cleanly when leaving conversation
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
    async ({ text, replyToMsg, existingClientMsgId, pendingAttachment }) => {
      const clientMessageId = existingClientMsgId || createClientMessageId();
      const effectiveContent =
        text ||
        (pendingAttachment
          ? `[Attachment: ${pendingAttachment.file.name}]`
          : '');

      if (!existingClientMsgId) {
        addOptimisticMessage({
          _id: clientMessageId,
          clientMessageId,
          conversationId: selectedConv?._id || 'draft',
          senderId: user,
          receiverId,
          content: effectiveContent,
          messageType: pendingAttachment?.isImage ? 'image' : 'text',
          imageUrl: pendingAttachment?.isImage
            ? pendingAttachment.previewUrl
            : null,
          replyTo: replyToMsg || null,
          reactions: [],
          createdAt: new Date().toISOString(),
          optimisticStatus: 'sending',
        });
      }

      const payload = {
        ...(selectedConv?._id ? { conversationId: selectedConv._id } : {}),
        receiverId,
        clientMessageId,
        content: effectiveContent,
        ...(replyToMsg?._id ? { replyTo: replyToMsg._id } : {}),
      };

      // Queue cleanly in OfflineOutbox if offline or circuit breaker is OPEN
      const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      if (isOffline || !apiCircuitBreaker.canExecute().allowed) {
        messageOutbox.enqueue({ clientMessageId, payload });
        markOptimisticFailed(clientMessageId);
        toast('Queued in Offline Outbox — will sync on recovery', { icon: '📦' });
        return;
      }

      try {
        const persisted = await messagingApi.sendMessage(payload);
        messageOutbox.dequeue(clientMessageId);
        reconcileMessage(clientMessageId, persisted);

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
        if (!error?.response || error?.isCircuitOpen) {
          messageOutbox.enqueue({ clientMessageId, payload });
        }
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

  // Flush OfflineOutbox on browser reconnect or manual sync trigger
  const flushOutbox = useCallback(async () => {
    if (messageOutbox.size() === 0) return;
    const { sentCount } = await messageOutbox.flush(async (entry) => {
      const persisted = await messagingApi.sendMessage(entry.payload);
      reconcileMessage(entry.clientMessageId, persisted);
    });
    if (sentCount > 0) {
      toast.success(`Synced ${sentCount} queued message(s)`);
      logAudit({
        category: AUDIT_CATEGORIES.RESILIENCE,
        action: 'OUTBOX_FLUSHED',
        status: 'success',
        meta: { sentCount },
      });
    }
  }, [reconcileMessage]);

  useEffect(() => {
    const unsubRetry = eventBus.on(APP_EVENTS.MESSAGE_RETRY, (msg) => {
      if (msg?.content) {
        sendOptimisticMessage({
          text: msg.content,
          replyToMsg: msg.replyTo,
          existingClientMsgId: msg.clientMessageId,
        });
      }
    });
    const unsubFlush = eventBus.on(APP_EVENTS.OUTBOX_FLUSHED, flushOutbox);
    window.addEventListener('online', flushOutbox);

    return () => {
      unsubRetry();
      unsubFlush();
      window.removeEventListener('online', flushOutbox);
    };
  }, [sendOptimisticMessage, flushOutbox]);

  const handleSelectFile = useCallback((file) => {
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast.error('File size must be less than 5MB');
      return;
    }
    const isImage = file.type.startsWith('image/');
    const previewUrl = isImage ? URL.createObjectURL(file) : null;
    setAttachment({ file, previewUrl, isImage });
  }, []);

  const clearAttachment = useCallback(() => {
    setAttachment(null);
  }, []);

  const handleTyping = (nextVal) => {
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
    if ((!trimmed && !attachment) || submitting) return;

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
    const pendingAtt = attachment;
    setContent('');
    setAttachment(null);
    clearComposerContext();
    await sendOptimisticMessage({
      text: trimmed,
      replyToMsg: replyCtx,
      pendingAttachment: pendingAtt,
    });
  };

  return {
    content,
    attachment,
    submitting,
    inputRef,
    draftRecipient,
    selectedConv,
    replyingTo,
    editingMessage,
    clearComposerContext,
    handleTyping,
    handleSelectFile,
    clearAttachment,
    handleSubmit,
    appendEmoji: (emoji) => {
      setContent((prev) => `${prev}${emoji}`);
      inputRef.current?.focus();
    },
  };
}
