import { useState } from 'react';
import { Users } from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';
import { useFriendsQueries } from '../../hooks/useFriendsQueries';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import { FriendListTab } from './FriendListTab';
import { PendingRequestsTab } from './PendingRequestsTab';
import { DiscoverUsersTab } from './DiscoverUsersTab';
import { cn } from '../../core/utils/cn';

/**
 * Discord-style Social & Friends Hub (Container Orchestrator).
 * Delegates all React Query state to `useFriendsQueries` and renders focused SRP tabs.
 */
export const FriendsHub = () => {
  const [tab, setTab] = useState('friends');
  const [searchInput, setSearchInput] = useState('');
  const debouncedQuery = useDebounce(searchInput.trim(), 300);

  const startDraftConversation = useChatStore((s) => s.startDraftConversation);
  const setActiveNav = useUiStore((s) => s.setActiveNav);

  const {
    friends,
    friendsLoading,
    incoming,
    outgoing,
    discoverList,
    sendRequest,
    sendingRequest,
    respondRequest,
    removeFriend,
    blockUser,
  } = useFriendsQueries({ activeTab: tab, debouncedQuery });

  const openChatWith = (person) => {
    startDraftConversation(person);
    setActiveNav('dms');
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--bg-deep)] overflow-hidden">
      <div className="h-16 px-6 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <Users size={20} className="text-[var(--primary)]" />
          <h1 className="font-bold text-base text-[var(--text-primary)]">
            Friends & Network
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'friends', label: `All (${friends.length})` },
            { id: 'pending', label: `Pending (${incoming.length})` },
            { id: 'discover', label: 'Add Friend' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer',
                tab === item.id
                  ? item.id === 'discover'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-6 max-w-4xl w-full mx-auto">
        {tab === 'friends' && (
          <FriendListTab
            friends={friends}
            isLoading={friendsLoading}
            onMessage={openChatWith}
            onRemove={removeFriend}
            onBlock={blockUser}
            onSwitchToDiscover={() => setTab('discover')}
          />
        )}

        {tab === 'pending' && (
          <PendingRequestsTab
            incoming={incoming}
            outgoing={outgoing}
            onRespond={respondRequest}
          />
        )}

        {tab === 'discover' && (
          <DiscoverUsersTab
            searchInput={searchInput}
            onSearchChange={setSearchInput}
            debouncedQuery={debouncedQuery}
            users={discoverList}
            onMessage={openChatWith}
            onSendRequest={sendRequest}
            sendingRequest={sendingRequest}
          />
        )}
      </div>
    </div>
  );
};
