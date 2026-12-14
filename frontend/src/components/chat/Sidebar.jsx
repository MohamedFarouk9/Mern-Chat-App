import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Search, Plus, MessageSquare, Mic, Headphones, Settings, X } from 'lucide-react';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { ConversationItem } from './ConversationItem';
import { cn } from '../../core/utils/cn';

/**
 * Conversations Sidebar with real-time search filtering, loading skeletons,
 * responsive mobile slide-over support, and a Discord-style user voice dock.
 *
 * @param {{ isLoading?: boolean }} props
 */
export const Sidebar = ({ isLoading = false }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [micMuted, setMicMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);

  const conversations = useChatStore((s) => s.conversations);
  const { user } = useAuth();
  const { isConnected } = useSocket();

  const {
    mobileSidebarOpen,
    setMobileSidebarOpen,
    setNewChatModalOpen,
    setProfileModalOpen,
  } = useUiStore(
    useShallow((s) => ({
      mobileSidebarOpen: s.mobileSidebarOpen,
      setMobileSidebarOpen: s.setMobileSidebarOpen,
      setNewChatModalOpen: s.setNewChatModalOpen,
      setProfileModalOpen: s.setProfileModalOpen,
    }))
  );

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return conversations;

    return conversations.filter((conv) => {
      const other = conv.participants?.find((p) => p._id !== user?._id);
      const name = `${other?.firstName || ''} ${other?.lastName || ''} ${other?.username || ''}`.toLowerCase();
      const preview = (conv.lastMessage?.content || '').toLowerCase();
      return name.includes(q) || preview.includes(q);
    });
  }, [conversations, searchTerm, user?._id]);

  const initials = `${user?.firstName?.[0] || ''}${user?.lastName?.[0] || ''}`.toUpperCase() || 'PM';

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
        />
      )}

      <aside
        className={cn(
          'w-72 lg:w-80 shrink-0 h-full bg-[var(--bg-surface)] border-r border-[var(--border)] flex flex-col transition-transform duration-200 z-40',
          'fixed md:static inset-y-0 left-[68px] md:translate-x-0',
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-[130%] md:translate-x-0'
        )}
      >
        {/* Header */}
        <div className="h-16 px-4 border-b border-[var(--border)] flex justify-between items-center bg-[var(--bg-card)] shrink-0">
          <h2 className="text-base font-bold flex items-center gap-2 text-[var(--text-primary)]">
            <MessageSquare size={18} className="text-[var(--primary)]" />
            Direct Messages
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setNewChatModalOpen(true)}
              title="Start New Conversation"
              className="p-2 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Plus size={18} />
            </button>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="p-2 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] md:hidden cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Search Filter */}
        <div className="p-3 border-b border-[var(--border)] shrink-0">
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Find a conversation..."
              className="w-full bg-[var(--bg-elevated)] border border-[var(--border)] rounded-xl py-2 pl-9 pr-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] transition-colors"
            />
            <Search
              size={14}
              className="absolute left-3 top-2.5 text-[var(--text-muted)]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {isLoading ? (
            <div className="p-3 space-y-3">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="flex items-center gap-3 p-2">
                  <div className="w-11 h-11 rounded-full skeleton shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 skeleton" />
                    <div className="h-3 w-4/5 skeleton" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-[var(--text-muted)] text-xs space-y-3">
              <p>
                {searchTerm
                  ? 'No conversations match your filter.'
                  : 'No conversations yet.'}
              </p>
              {!searchTerm && (
                <button
                  type="button"
                  onClick={() => setNewChatModalOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-medium hover:bg-[var(--primary-hover)] transition-colors cursor-pointer"
                >
                  Start a New Chat
                </button>
              )}
            </div>
          ) : (
            filteredConversations.map((conv) => (
              <ConversationItem
                key={conv._id}
                conversation={conv}
                currentUser={user}
              />
            ))
          )}
        </div>

        {/* Discord-style Bottom User Status & Voice Controls Dock */}
        <div className="h-14 px-3 bg-[var(--bg-card)] border-t border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="flex items-center gap-2.5 min-w-0 text-left hover:bg-[var(--bg-hover)] p-1.5 rounded-lg transition-colors cursor-pointer flex-1"
          >
            <div className="relative shrink-0">
              {user?.profileImage ? (
                <img
                  src={user.profileImage}
                  alt={user.username}
                  className="w-8 h-8 rounded-full object-cover"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[var(--primary)] text-white text-xs font-bold flex items-center justify-center">
                  {initials}
                </div>
              )}
              <span
                className={cn(
                  'absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[var(--bg-card)]',
                  isConnected ? 'bg-[var(--online)]' : 'bg-[var(--offline)]'
                )}
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-[10px] text-[var(--text-muted)] truncate">
                @{user?.username} · {isConnected ? 'Connected' : 'Reconnecting'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-0.5 text-[var(--text-secondary)]">
            <button
              type="button"
              onClick={() => setMicMuted((m) => !m)}
              title={micMuted ? 'Unmute Mic (Preview)' : 'Mute Mic (Preview)'}
              className={cn(
                'p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors cursor-pointer',
                micMuted && 'text-red-400 bg-red-500/10'
              )}
            >
              <Mic size={15} />
            </button>
            <button
              type="button"
              onClick={() => setDeafened((d) => !d)}
              title={deafened ? 'Undeafen (Preview)' : 'Deafen (Preview)'}
              className={cn(
                'p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors cursor-pointer',
                deafened && 'text-red-400 bg-red-500/10'
              )}
            >
              <Headphones size={15} />
            </button>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              title="Profile Settings"
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              <Settings size={15} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
