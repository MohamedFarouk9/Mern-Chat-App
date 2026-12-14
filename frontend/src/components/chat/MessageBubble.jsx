import { memo, useMemo } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  AlertCircle,
  Reply,
  Pencil,
  Trash2,
  FileText,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import * as messagingApi from '../../services/api/messagingApi';
import { resolveMessageStrategy } from '../../core/patterns/messageRenderStrategy';
import { AUDIT_CATEGORIES, logAudit } from '../../core/audit/auditLogger';
import { cn } from '../../core/utils/cn';

const QUICK_REACTIONS = ['❤️', '👍', '😂', '🔥', '🎉'];

/**
 * Memoized chat message presenter powered by the Strategy Pattern
 * (`resolveMessageStrategy`) to decouple rendering rules from bubble layout.
 * Supports reply quotes, emoji reactions, inline edit, soft delete, and optimistic retry.
 *
 * @param {{ message: object, onRetryFailed?: (msg: object) => void }} props
 */
export const MessageBubble = memo(({ message, onRetryFailed }) => {
  const { user } = useAuth();
  const updateMessageReactions = useChatStore((s) => s.updateMessageReactions);
  const markMessageDeleted = useChatStore((s) => s.markMessageDeleted);
  const removeOptimisticMessage = useChatStore((s) => s.removeOptimisticMessage);
  const setReplyingTo = useUiStore((s) => s.setReplyingTo);
  const setEditingMessage = useUiStore((s) => s.setEditingMessage);

  const senderId = message.senderId?._id || message.senderId;
  const isMine = senderId === user?._id;
  const isOptimisticPending = message.optimisticStatus === 'sending';
  const isOptimisticFailed = message.optimisticStatus === 'failed';

  const strategy = resolveMessageStrategy(message);

  const time = useMemo(() => {
    try {
      return new Date(message.createdAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [message.createdAt]);

  // Group reactions by emoji: [{ emoji, count, reactedByMe }]
  const groupedReactions = useMemo(() => {
    const map = new Map();
    (message.reactions || []).forEach((r) => {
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
  }, [message.reactions, user?._id]);

  const handleToggleReaction = async (emoji) => {
    if (!message._id || isOptimisticPending || isOptimisticFailed) return;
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

  const handleDelete = async () => {
    if (!message._id) return;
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

  return (
    <div
      className={cn(
        'flex w-full pb-3 group px-2',
        isMine ? 'justify-end' : 'justify-start'
      )}
    >
      <div
        className={cn(
          'max-w-[78%] sm:max-w-[68%] flex flex-col relative',
          isMine ? 'items-end' : 'items-start'
        )}
      >
        {/* Hover Action Toolbar */}
        {strategy.allowActions && !isOptimisticPending && !isOptimisticFailed && (
          <div
            className={cn(
              'hidden group-hover:flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] shadow-md mb-1 z-10',
              isMine ? 'self-end' : 'self-start'
            )}
          >
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleToggleReaction(emoji)}
                className="w-6 h-6 text-xs rounded-md hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
                title={`React with ${emoji}`}
              >
                {emoji}
              </button>
            ))}
            <div className="w-px h-4 bg-[var(--border)] mx-0.5" />
            <button
              type="button"
              onClick={() => setReplyingTo(message)}
              title="Reply"
              className="p-1 text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--bg-hover)] rounded-md cursor-pointer"
            >
              <Reply size={13} />
            </button>
            {isMine && (
              <>
                <button
                  type="button"
                  onClick={() => setEditingMessage(message)}
                  title="Edit"
                  className="p-1 text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--bg-hover)] rounded-md cursor-pointer"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  title="Delete"
                  className="p-1 text-[var(--text-secondary)] hover:text-red-400 hover:bg-red-500/10 rounded-md cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        )}

        {/* Bubble Container */}
        <div
          className={cn(
            'px-4 py-2.5 rounded-2xl relative transition-opacity',
            isMine
              ? 'bg-[var(--primary)] text-white rounded-br-sm'
              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] rounded-bl-sm border border-[var(--border)]',
            isOptimisticPending && 'opacity-75',
            isOptimisticFailed && 'border-red-500/70 bg-red-950/60 text-red-100'
          )}
          style={{
            boxShadow: isMine ? 'var(--shadow-glow)' : 'var(--shadow-sm)',
          }}
        >
          {/* Reply-To Quote Snippet */}
          {!message.isDeleted && message.replyTo && (
            <div
              className={cn(
                'mb-2 px-2.5 py-1.5 rounded-lg border-l-2 text-xs',
                isMine
                  ? 'bg-black/20 border-white/60 text-blue-100'
                  : 'bg-[var(--bg-surface)] border-[var(--primary)] text-[var(--text-secondary)]'
              )}
            >
              <p className="truncate italic">
                {message.replyTo.isDeleted
                  ? 'Original message deleted'
                  : message.replyTo.content || 'Attachment'}
              </p>
            </div>
          )}

          {/* Strategy: Deleted Placeholder */}
          {strategy.kind === 'deleted' && (
            <p className="text-xs italic opacity-75">{strategy.fallbackLabel}</p>
          )}

          {/* Strategy: Image / File Preview */}
          {strategy.showMedia && message.imageUrl && (
            <a
              href={message.imageUrl}
              target="_blank"
              rel="noreferrer"
              className="block mb-2 overflow-hidden rounded-xl"
            >
              <img
                src={message.imageUrl}
                alt="Attachment"
                loading="lazy"
                className="max-h-64 rounded-xl object-cover"
              />
            </a>
          )}

          {strategy.showMedia && message.fileUrl && (
            <a
              href={message.fileUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 mb-2 px-3 py-2 rounded-xl bg-black/20 text-xs underline"
            >
              <FileText size={15} />
              <span>{message.fileMetadata?.filename || 'Download File'}</span>
            </a>
          )}

          {/* Strategy: Text Body */}
          {strategy.showText && message.content && (
            <p className="text-[14.5px] leading-relaxed break-words whitespace-pre-wrap">
              {message.content}
            </p>
          )}

          {/* Timestamp & Delivery Status */}
          <div
            className={cn(
              'flex items-center gap-1.5 mt-1 text-[10.5px]',
              isMine
                ? 'text-blue-100/90 justify-end'
                : 'text-[var(--text-muted)]'
            )}
          >
            {message.isEdited && !message.isDeleted && <span>(edited)</span>}
            <span>{time}</span>
            {isMine && !message.isDeleted && (
              <span className="flex items-center">
                {isOptimisticPending ? (
                  <Clock size={12} className="opacity-80" />
                ) : isOptimisticFailed ? (
                  <AlertCircle size={13} className="text-red-300" />
                ) : message.isRead || message.status === 'read' ? (
                  <CheckCheck size={14} className="text-sky-200" />
                ) : (
                  <Check size={13} className="opacity-75" />
                )}
              </span>
            )}
          </div>
        </div>

        {/* Failed Optimistic Retry Bar */}
        {isOptimisticFailed && (
          <div className="flex items-center gap-2 mt-1 text-[11px] text-red-400">
            <span>Failed to send</span>
            {onRetryFailed && (
              <button
                type="button"
                onClick={() => onRetryFailed(message)}
                className="underline font-medium hover:text-red-300 cursor-pointer"
              >
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={() => removeOptimisticMessage(message.clientMessageId)}
              className="underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Discard
            </button>
          </div>
        )}

        {/* Reaction Pills */}
        {groupedReactions.length > 0 && !message.isDeleted && (
          <div className="flex flex-wrap gap-1 mt-1">
            {groupedReactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => handleToggleReaction(r.emoji)}
                className={cn(
                  'px-2 py-0.5 rounded-full text-xs border flex items-center gap-1 transition-colors cursor-pointer',
                  r.reactedByMe
                    ? 'bg-[var(--primary-light)] border-[var(--primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]'
                )}
              >
                <span>{r.emoji}</span>
                <span className="text-[11px] font-medium">{r.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

MessageBubble.displayName = 'MessageBubble';
