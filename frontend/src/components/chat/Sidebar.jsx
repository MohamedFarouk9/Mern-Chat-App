import { useChatStore } from '../../stores/chatStore';
import { useAuth } from '../../context/AuthContext';
import { ConversationItem } from './ConversationItem';
import { Search, Plus, MessageSquare } from 'lucide-react';

export const Sidebar = () => {
  const { conversations } = useChatStore();
  const { user } = useAuth();

  return (
    <div className="w-1/4 h-full bg-[var(--bg-surface)] border-r border-[var(--border)] flex flex-col">
      {/* Sidebar Header */}
      <div className="p-4 border-b border-[var(--border)] flex justify-between items-center bg-[var(--bg-card)]">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <MessageSquare size={20} className="text-[var(--primary)]" />
          Messages
        </h2>
        <button className="p-2 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] transition-colors">
          <Plus size={20} />
        </button>
      </div>

      {/* Search Bar */}
      <div className="p-4 border-b border-[var(--border)]">
        <div className="relative">
          <input
            type="text"
            placeholder="Search conversations..."
            className="w-full bg-[var(--bg-elevated)] border border-[var(--border)] rounded-full py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-[var(--primary)] transition-colors"
          />
          <Search size={16} className="absolute left-3.5 top-2.5 text-[var(--text-muted)]" />
        </div>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <div className="p-6 text-center text-[var(--text-muted)] text-sm">
            No conversations yet. Start chatting!
          </div>
        ) : (
          conversations.map((conv) => (
            <ConversationItem key={conv._id} conversation={conv} currentUser={user} />
          ))
        )}
      </div>
    </div>
  );
};
