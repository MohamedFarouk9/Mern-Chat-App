import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  MoreVertical,
  Phone,
  Video,
  Info,
  Search,
  Menu,
  X,
  MonitorUp,
} from 'lucide-react';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../core/utils/cn';

/**
 * Active Conversation Header displaying real scoped presence, live typing dots,
 * in-chat search bar, Contact Info drawer toggle, and LiveKit Voice/Video/Stage triggers.
 */
export const ChatHeader = memo(() => {
  const { user } = useAuth();
  const { selectedConv, draftRecipient, typingUsers, onlineUsers } = useChatStore(
    useShallow((s) => ({
      selectedConv: s.selectedConv,
      draftRecipient: s.draftRecipient,
      typingUsers: s.typingUsers,
      onlineUsers: s.onlineUsers,
    }))
  );

  const {
    contactDrawerOpen,
    chatSearchOpen,
    chatSearchQuery,
    setContactDrawerOpen,
    setMobileSidebarOpen,
    toggleChatSearch,
    setChatSearchQuery,
    openLiveStageModal,
  } = useUiStore(
    useShallow((s) => ({
      contactDrawerOpen: s.contactDrawerOpen,
      chatSearchOpen: s.chatSearchOpen,
      chatSearchQuery: s.chatSearchQuery,
      setContactDrawerOpen: s.setContactDrawerOpen,
      setMobileSidebarOpen: s.setMobileSidebarOpen,
      toggleChatSearch: s.toggleChatSearch,
      setChatSearchQuery: s.setChatSearchQuery,
      openLiveStageModal: s.openLiveStageModal,
    }))
  );

  const otherParticipant =
    draftRecipient ||
    selectedConv?.participants?.find((p) => p._id !== user?._id);

  if (!otherParticipant) return null;

  const isTyping = selectedConv
    ? (typingUsers[selectedConv._id] || []).includes(otherParticipant._id)
    : false;
  const isOnline =
    onlineUsers.includes(otherParticipant._id) ||
    otherParticipant.status === 'online';
  const initials = `${otherParticipant.firstName?.[0] || ''}${otherParticipant.lastName?.[0] || ''}`.toUpperCase();

  return (
    <header className="border-b border-[var(--border)] bg-[var(--bg-card)] shadow-sm z-10 shrink-0">
      <div className="h-16 flex items-center justify-between px-4 md:px-6 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="p-2 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] md:hidden cursor-pointer"
          >
            <Menu size={18} />
          </button>

          <div className="relative shrink-0">
            {otherParticipant.profileImage ? (
              <img
                src={otherParticipant.profileImage}
                alt={otherParticipant.firstName}
                className="w-10 h-10 rounded-full object-cover"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[var(--primary)] flex items-center justify-center text-white font-bold text-sm">
                {initials}
              </div>
            )}
            <span
              className={cn(
                'absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[var(--bg-card)]',
                isOnline ? 'bg-[var(--online)]' : 'bg-[var(--offline)]'
              )}
            />
          </div>

          <div className="min-w-0">
            <h2 className="font-semibold text-sm md:text-base text-[var(--text-primary)] truncate">
              {otherParticipant.firstName} {otherParticipant.lastName}
            </h2>
            <div className="text-xs h-4 flex items-center">
              {isTyping ? (
                <span className="text-[var(--primary)] flex items-center gap-1.5 font-medium">
                  typing
                  <span className="typing-dots">
                    <span />
                    <span />
                    <span />
                  </span>
                </span>
              ) : (
                <span
                  className={
                    isOnline ? 'text-[var(--online)]' : 'text-[var(--text-muted)]'
                  }
                >
                  {isOnline ? 'Online' : 'Offline'}
                  {otherParticipant.username ? ` · @${otherParticipant.username}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 md:gap-2 text-[var(--text-secondary)]">
          <button
            type="button"
            onClick={toggleChatSearch}
            title="Search in conversation"
            className={cn(
              'p-2 rounded-full transition-colors cursor-pointer',
              chatSearchOpen
                ? 'bg-[var(--primary-light)] text-[var(--primary)]'
                : 'hover:bg-[var(--bg-hover)]'
            )}
          >
            <Search size={18} />
          </button>
          <button
            type="button"
            onClick={() => openLiveStageModal('voice')}
            title="Start Voice Call (LiveKit SFU Preview)"
            className="p-2 hover:bg-[var(--bg-hover)] rounded-full transition-colors cursor-pointer"
          >
            <Phone size={18} />
          </button>
          <button
            type="button"
            onClick={() => openLiveStageModal('video')}
            title="Start Video Call (LiveKit SFU Preview)"
            className="p-2 hover:bg-[var(--bg-hover)] rounded-full transition-colors cursor-pointer"
          >
            <Video size={18} />
          </button>
          <button
            type="button"
            onClick={() => openLiveStageModal('stage')}
            title="Share Screen / Go Live"
            className="hidden sm:inline-flex p-2 hover:bg-[var(--bg-hover)] rounded-full transition-colors cursor-pointer"
          >
            <MonitorUp size={18} />
          </button>
          <div className="w-px h-5 bg-[var(--border)] mx-1" />
          <button
            type="button"
            onClick={() => setContactDrawerOpen(!contactDrawerOpen)}
            title="Contact Info"
            className={cn(
              'p-2 rounded-full transition-colors cursor-pointer',
              contactDrawerOpen
                ? 'bg-[var(--primary-light)] text-[var(--primary)]'
                : 'hover:bg-[var(--bg-hover)]'
            )}
          >
            <Info size={18} />
          </button>
          <button
            type="button"
            onClick={() => setContactDrawerOpen(!contactDrawerOpen)}
            className="hidden sm:inline-flex p-2 hover:bg-[var(--bg-hover)] rounded-full transition-colors cursor-pointer"
          >
            <MoreVertical size={18} />
          </button>
        </div>
      </div>

      {/* Expandable In-Chat Message Search Bar */}
      {chatSearchOpen && (
        <div className="px-4 md:px-6 pb-3 flex items-center gap-2">
          <div className="relative flex-1 max-w-md">
            <Search
              size={14}
              className="absolute left-3 top-2.5 text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              placeholder="Filter loaded messages..."
              autoFocus
              className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-lg py-1.5 pl-9 pr-8 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
            />
            {chatSearchQuery && (
              <button
                type="button"
                onClick={() => setChatSearchQuery('')}
                className="absolute right-2.5 top-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
});

ChatHeader.displayName = 'ChatHeader';
