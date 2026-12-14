import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useShallow } from 'zustand/react/shallow';
import { format, isToday, isYesterday } from 'date-fns';
import { ArrowDown, MessageSquareDashed, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import * as messagingApi from '../../services/api/messagingApi';
import { MessageBubble } from './MessageBubble';

/**
 * Formats a human-readable date divider label (Today / Yesterday / Calendar Date).
 * @param {string | Date} value
 * @returns {string}
 */
function formatDateLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return format(date, 'MMMM d, yyyy');
}

/**
 * High-Performance Virtualized Message List powered by `@tanstack/react-virtual`.
 * Renders only visible messages + overscan window so 10,000+ messages stay at 60fps,
 * includes automatic date dividers, cursor pagination, in-chat filtering, and "Jump to latest".
 *
 * @param {{ isLoading?: boolean, onRetryFailed?: (msg: object) => void }} props
 */
export const MessageList = ({ isLoading = false, onRetryFailed }) => {
  const parentRef = useRef(null);
  const [showJumpButton, setShowJumpButton] = useState(false);

  const {
    messages,
    selectedConv,
    draftRecipient,
    pagination,
    prependMessages,
    setLoadingMore,
  } = useChatStore(
    useShallow((s) => ({
      messages: s.messages,
      selectedConv: s.selectedConv,
      draftRecipient: s.draftRecipient,
      pagination: s.pagination,
      prependMessages: s.prependMessages,
      setLoadingMore: s.setLoadingMore,
    }))
  );

  const chatSearchQuery = useUiStore((s) => s.chatSearchQuery);

  // Flatten filtered messages + date divider rows into a memoized virtualizable array
  const virtualRows = useMemo(() => {
    const query = chatSearchQuery.trim().toLowerCase();
    const filtered = query
      ? messages.filter((m) => (m.content || '').toLowerCase().includes(query))
      : messages;

    /** @type {Array<{ type: 'date', key: string, label: string } | { type: 'message', key: string, message: object }>} */
    const rows = [];
    let lastDayKey = '';

    filtered.forEach((msg, index) => {
      const dateObj = msg.createdAt ? new Date(msg.createdAt) : new Date();
      const dayKey = Number.isNaN(dateObj.getTime())
        ? ''
        : dateObj.toISOString().slice(0, 10);

      if (dayKey && dayKey !== lastDayKey) {
        lastDayKey = dayKey;
        rows.push({
          type: 'date',
          key: `date-${dayKey}`,
          label: formatDateLabel(dateObj),
        });
      }

      rows.push({
        type: 'message',
        key: msg._id || msg.clientMessageId || `idx-${index}`,
        message: msg,
      });
    });

    return rows;
  }, [messages, chatSearchQuery]);

  const virtualizer = useVirtualizer({
    count: virtualRows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (index) => (virtualRows[index]?.type === 'date' ? 40 : 88),
    overscan: 10,
  });

  // Auto-scroll to newest message when user is near the bottom
  const prevLengthRef = useRef(0);
  useEffect(() => {
    if (virtualRows.length === 0) {
      prevLengthRef.current = 0;
      return;
    }

    const isInitialLoad = prevLengthRef.current === 0;
    const isAppended = virtualRows.length > prevLengthRef.current;
    prevLengthRef.current = virtualRows.length;

    const el = parentRef.current;
    if (!el) return;

    const distanceFromBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight;
    if (isInitialLoad || (isAppended && distanceFromBottom < 260)) {
      virtualizer.scrollToIndex(virtualRows.length - 1, { align: 'end' });
    }
  }, [virtualRows.length, virtualizer]);

  const handleScroll = () => {
    const el = parentRef.current;
    if (!el) return;
    const distanceFromBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpButton(distanceFromBottom > 320);
  };

  const handleLoadOlder = async () => {
    if (!selectedConv?._id || !pagination.nextCursor || pagination.loadingMore) {
      return;
    }
    try {
      setLoadingMore(true);
      const res = await messagingApi.getConversationMessages(selectedConv._id, {
        limit: 50,
        before: pagination.nextCursor,
      });
      prependMessages(res.messages, res.pagination);
    } catch (error) {
      setLoadingMore(false);
      toast.error(error?.message || 'Could not load older messages');
    }
  };

  if (!selectedConv && !draftRecipient) return null;

  return (
    <div className="flex-1 relative flex flex-col min-h-0 bg-[var(--bg-deep)]">
      <div
        ref={parentRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-3 md:px-6 py-4"
      >
        {/* Cursor Pagination Trigger */}
        {pagination.hasMore && !chatSearchQuery && (
          <div className="flex justify-center mb-4">
            <button
              type="button"
              onClick={handleLoadOlder}
              disabled={pagination.loadingMore}
              className="px-3.5 py-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] flex items-center gap-2 transition-colors cursor-pointer"
            >
              {pagination.loadingMore && (
                <Loader2 size={13} className="animate-spin" />
              )}
              {pagination.loadingMore
                ? 'Loading older messages...'
                : 'Load older messages'}
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="space-y-4 py-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className={`flex ${i % 2 === 0 ? 'justify-end' : 'justify-start'}`}
              >
                <div className="h-14 w-56 rounded-2xl skeleton" />
              </div>
            ))}
          </div>
        ) : virtualRows.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-[var(--text-muted)] gap-3 opacity-80 py-12">
            <MessageSquareDashed size={44} strokeWidth={1.25} />
            <p className="text-sm">
              {chatSearchQuery
                ? 'No messages match that search query.'
                : 'No messages here yet. Say hello!'}
            </p>
          </div>
        ) : (
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualizer.getVirtualItems().map((virtualItem) => {
              const row = virtualRows[virtualItem.index];
              if (!row) return null;

              return (
                <div
                  key={row.key}
                  data-index={virtualItem.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualItem.start}px)`,
                  }}
                >
                  {row.type === 'date' ? (
                    <div className="flex items-center justify-center my-3">
                      <span className="px-3 py-1 rounded-full bg-[var(--bg-card)] border border-[var(--border)] text-[11px] font-medium text-[var(--text-muted)]">
                        {row.label}
                      </span>
                    </div>
                  ) : (
                    <MessageBubble
                      message={row.message}
                      onRetryFailed={onRetryFailed}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Jump to Latest Floating Action */}
      {showJumpButton && virtualRows.length > 0 && (
        <button
          type="button"
          onClick={() =>
            virtualizer.scrollToIndex(virtualRows.length - 1, {
              align: 'end',
              behavior: 'smooth',
            })
          }
          className="absolute bottom-4 right-6 px-3 py-2 rounded-full bg-[var(--primary)] text-white text-xs font-medium shadow-lg flex items-center gap-1.5 hover:bg-[var(--primary-hover)] transition-all cursor-pointer"
        >
          <ArrowDown size={14} />
          Jump to latest
        </button>
      )}
    </div>
  );
};
