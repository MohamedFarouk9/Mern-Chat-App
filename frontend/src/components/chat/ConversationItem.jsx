import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { formatDistanceToNow } from 'date-fns';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import { cn } from '../../core/utils/cn';

/**
 * Memoized sidebar conversation row subscribing only to relevant slices
 * via `useShallow` to prevent O(N) re-renders during typing/message bursts.
 *
 * @param {{ conversation: object, currentUser: object }} props
 */
export const ConversationItem = memo(({ conversation, currentUser }) => {
  const {
    isSelected,
    isTyping,
    isOnline,
    unreadCount,
    setSelectedConv,
  } = useChatStore(
    useShallow((state) => {
      const other = conversation.participants?.find(
        (p) => p._id !== currentUser?._id
      );
      const otherId = other?._id;
      return {
        isSelected: state.selectedConv?._id === conversation._id,
        isTyping: (state.typingUsers[conversation._id] || []).includes(otherId),
        isOnline:
          (otherId && state.onlineUsers.includes(otherId)) ||
          other?.status === 'online',
        unreadCount: state.unreadCounts[conversation._id] || 0,
        setSelectedConv: state.setSelectedConv,
      };
    })
  );

  const { setActiveNav, setMobileSidebarOpen } = useUiStore(
    useShallow((s) => ({
      setActiveNav: s.setActiveNav,
      setMobileSidebarOpen: s.setMobileSidebarOpen,
    }))
  );

  const otherParticipant = conversation.participants?.find(
    (p) => p._id !== currentUser?._id
  );
  if (!otherParticipant) return null;

  const initials = `${otherParticipant.firstName?.[0] || ''}${otherParticipant.lastName?.[0] || ''}`.toUpperCase();

  const rawDate = conversation.lastMessageTime || conversation.updatedAt;
  let relativeTime = '';
  if (conversation.lastMessage && rawDate) {
    try {
      relativeTime = formatDistanceToNow(new Date(rawDate), { addSuffix: false });
    } catch {
      relativeTime = '';
    }
  }

  const previewText = conversation.lastMessage?.isDeleted
    ? 'Message deleted'
    : conversation.lastMessage?.imageUrl
      ? '📷 Photo'
      : conversation.lastMessage?.fileUrl
        ? '📎 Attachment'
        : conversation.lastMessage?.content || 'No messages yet';

  return (
    <button
      type="button"
      onClick={() => {
        setSelectedConv(conversation);
        setActiveNav('dms');
        setMobileSidebarOpen(false);
      }}
      className={cn(
        'w-full text-left px-3.5 py-3 cursor-pointer border-b border-[var(--border)] flex items-center gap-3 transition-colors border-l-4',
        isSelected
          ? 'bg-[var(--bg-hover)] border-l-[var(--primary)]'
          : 'hover:bg-[var(--bg-elevated)] border-l-transparent'
      )}
    >
      {/* Avatar */}
      <div className="relative shrink-0">
        {otherParticipant.profileImage ? (
          <img
            src={otherParticipant.profileImage}
            alt={otherParticipant.firstName}
            className="w-11 h-11 rounded-full object-cover"
          />
        ) : (
          <div className="w-11 h-11 rounded-full bg-[var(--primary)] flex items-center justify-center text-white font-bold text-sm">
            {initials}
          </div>
        )}

        <span
          className={cn(
            'absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[var(--bg-surface)]',
            isOnline ? 'bg-[var(--online)]' : 'bg-[var(--offline)]'
          )}
        />
      </div>

      {/* Text Content */}
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-baseline gap-2 mb-0.5">
          <h3 className="font-semibold text-sm truncate text-[var(--text-primary)]">
            {otherParticipant.firstName} {otherParticipant.lastName}
          </h3>
          <span className="text-[11px] text-[var(--text-muted)] shrink-0">
            {relativeTime}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          {isTyping ? (
            <p className="text-xs text-[var(--primary)] font-medium italic truncate">
              typing...
            </p>
          ) : (
            <p
              className={cn(
                'text-xs truncate',
                unreadCount > 0
                  ? 'text-[var(--text-primary)] font-medium'
                  : isSelected
                    ? 'text-[var(--text-secondary)]'
                    : 'text-[var(--text-muted)]'
              )}
            >
              {previewText}
            </p>
          )}

          {unreadCount > 0 && (
            <span className="shrink-0 min-w-[18px] h-[18px] px-1.5 rounded-full bg-[var(--primary)] text-white text-[10px] font-bold flex items-center justify-center">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
});

ConversationItem.displayName = 'ConversationItem';
