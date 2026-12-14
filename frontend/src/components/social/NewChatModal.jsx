import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X, MessageSquare } from 'lucide-react';
import * as socialApi from '../../services/api/socialApi';
import { useDebounce } from '../../hooks/useDebounce';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';

/**
 * Modal allowing users to search contacts/users (debounced) and launch a DM immediately.
 */
export const NewChatModal = () => {
  const [query, setQuery] = useState('');
  const debounced = useDebounce(query.trim(), 250);

  const newChatModalOpen = useUiStore((s) => s.newChatModalOpen);
  const setNewChatModalOpen = useUiStore((s) => s.setNewChatModalOpen);
  const setActiveNav = useUiStore((s) => s.setActiveNav);
  const startDraftConversation = useChatStore((s) => s.startDraftConversation);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['new-chat-search', debounced],
    queryFn: () =>
      debounced
        ? socialApi.searchUsers({ query: debounced, limit: 15 })
        : socialApi.getFriends(),
    enabled: newChatModalOpen,
  });

  if (!newChatModalOpen) return null;

  const handleSelect = (person) => {
    startDraftConversation(person);
    setActiveNav('dms');
    setNewChatModalOpen(false);
    setQuery('');
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-fade-in">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h3 className="font-bold text-sm text-[var(--text-primary)]">
            Start New Conversation
          </h3>
          <button
            type="button"
            onClick={() => setNewChatModalOpen(false)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="relative">
            <Search
              size={15}
              className="absolute left-3.5 top-3 text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search friends or users..."
              autoFocus
              className="input-field pl-10 py-2.5 text-sm"
            />
          </div>

          <div className="max-h-72 overflow-y-auto space-y-1.5">
            {isLoading ? (
              <div className="space-y-2 py-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 rounded-xl skeleton" />
                ))}
              </div>
            ) : users.length === 0 ? (
              <p className="text-center text-xs text-[var(--text-muted)] py-8">
                No users found.
              </p>
            ) : (
              users.map((u) => (
                <button
                  key={u._id}
                  type="button"
                  onClick={() => handleSelect(u)}
                  className="w-full p-2.5 rounded-xl hover:bg-[var(--bg-hover)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {u.firstName} {u.lastName}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      @{u.username}
                    </p>
                  </div>
                  <MessageSquare size={15} className="text-[var(--primary)] shrink-0" />
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
