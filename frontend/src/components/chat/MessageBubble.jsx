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
import { useMessageActions } from '../../hooks/useMessageActions';
import { useUiStore } from '../../stores/uiStore';
import { resolveMessageStrategy } from '../../core/patterns/messageRenderStrategy';
import { cn } from '../../core/utils/cn';

const QUICK_REACTIONS = ['❤️', '👍', '😂', '🔥', '🎉'];

/**
 * Memoized chat message presenter powered by the Strategy Pattern
 * (`resolveMessageStrategy`) and `useMessageActions`.
 *
 * @param {{ message: object }} props
 */
export const MessageBubble = memo(({ message }) => {
  const compactMode = useUiStore((s) => s.compactMode);
  const {
    currentUserId,
    groupedReactions,
    toggleReaction,
    deleteMessage,
    retryFailed,
    discardFailed,
    startReply,
    startEdit,
  } = useMessageActions(message);

  const senderId = message.senderId?._id || message.senderId;
  const isMine = senderId === currentUserId;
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

  return (
    <div
      className={cn(
        'flex w-full group px-2',
        compactMode ? 'pb-1.5' : 'pb-3',
        isMine ? 'justify-end' : 'justify-start'
      )}
    >
      <div
        className={cn(
          'max-w-[78%] sm:max-w-[68%] flex flex-col relative',
          isMine ? 'items-end' : 'items-start'
        )}
      >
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
                onClick={() => toggleReaction(emoji)}
                className="w-6 h-6 text-xs rounded-md hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
                title={`React with ${emoji}`}
              >
                {emoji}
              </button>
            ))}
            <div className="w-px h-4 bg-[var(--border)] mx-0.5" />
            <button
              type="button"
              onClick={startReply}
              title="Reply"
              className="p-1 text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--bg-hover)] rounded-md cursor-pointer"
            >
              <Reply size={13} />
            </button>
            {isMine && (
              <>
                <button
                  type="button"
                  onClick={startEdit}
                  title="Edit"
                  className="p-1 text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--bg-hover)] rounded-md cursor-pointer"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={deleteMessage}
                  title="Delete"
                  className="p-1 text-[var(--text-secondary)] hover:text-red-400 hover:bg-red-500/10 rounded-md cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        )}

        <div
          className={cn(
            'rounded-2xl relative transition-opacity',
            compactMode ? 'px-3 py-1.5' : 'px-4 py-2.5',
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

          {strategy.kind === 'deleted' && (
            <p className="text-xs italic opacity-75">{strategy.fallbackLabel}</p>
          )}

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

          {strategy.showText && message.content && (
            <p className="text-[14.5px] leading-relaxed break-words whitespace-pre-wrap">
              {message.content}
            </p>
          )}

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

        {isOptimisticFailed && (
          <div className="flex items-center gap-2 mt-1 text-[11px] text-red-400">
            <span>Failed to send</span>
            <button
              type="button"
              onClick={retryFailed}
              className="underline font-medium hover:text-red-300 cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={discardFailed}
              className="underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Discard
            </button>
          </div>
        )}

        {groupedReactions.length > 0 && !message.isDeleted && (
          <div className="flex flex-wrap gap-1 mt-1">
            {groupedReactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => toggleReaction(r.emoji)}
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
