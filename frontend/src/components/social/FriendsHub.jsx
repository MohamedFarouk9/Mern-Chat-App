import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  UserPlus,
  Search,
  MessageSquare,
  Check,
  X,
  UserMinus,
  ShieldBan,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import * as socialApi from '../../services/api/socialApi';
import { useDebounce } from '../../hooks/useDebounce';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import { AUDIT_CATEGORIES, logAudit } from '../../core/audit/auditLogger';
import { cn } from '../../core/utils/cn';

/**
 * Discord-style Social & Friends Hub supporting:
 * - All Friends (direct message, unfriend, block)
 * - Pending Requests (incoming accept/decline + outgoing)
 * - Add Friend & Suggestions (debounced user search)
 */
export const FriendsHub = () => {
  const [tab, setTab] = useState('friends'); // 'friends' | 'pending' | 'discover'
  const [searchInput, setSearchInput] = useState('');
  const debouncedQuery = useDebounce(searchInput.trim(), 300);

  const queryClient = useQueryClient();
  const startDraftConversation = useChatStore((s) => s.startDraftConversation);
  const setActiveNav = useUiStore((s) => s.setActiveNav);

  const friendsQuery = useQuery({
    queryKey: ['friends'],
    queryFn: socialApi.getFriends,
  });

  const incomingQuery = useQuery({
    queryKey: ['friend-requests', 'incoming'],
    queryFn: () => socialApi.getPendingRequests('incoming'),
  });

  const outgoingQuery = useQuery({
    queryKey: ['friend-requests', 'outgoing'],
    queryFn: () => socialApi.getPendingRequests('outgoing'),
  });

  const suggestionsQuery = useQuery({
    queryKey: ['friend-suggestions'],
    queryFn: () => socialApi.getSuggestedFriends(12),
    enabled: tab === 'discover',
  });

  const searchQuery = useQuery({
    queryKey: ['user-search', debouncedQuery],
    queryFn: () => socialApi.searchUsers({ query: debouncedQuery, limit: 20 }),
    enabled: tab === 'discover' && debouncedQuery.length >= 1,
  });

  const sendReqMutation = useMutation({
    mutationFn: socialApi.sendFriendRequest,
    onSuccess: (_data, targetUserId) => {
      toast.success('Friend request sent');
      queryClient.invalidateQueries({ queryKey: ['friend-requests'] });
      logAudit({
        category: AUDIT_CATEGORIES.SOCIAL,
        action: 'FRIEND_REQUEST_SENT',
        status: 'success',
        targetId: targetUserId,
      });
    },
    onError: (err) =>
      toast.error(err?.response?.data?.message || err.message || 'Request failed'),
  });

  const respondMutation = useMutation({
    mutationFn: ({ requestId, action }) =>
      socialApi.respondToFriendRequest(requestId, action),
    onSuccess: (_data, vars) => {
      toast.success(`Friend request ${vars.action}ed`);
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['friend-requests'] });
      queryClient.invalidateQueries({ queryKey: ['friend-suggestions'] });
      logAudit({
        category: AUDIT_CATEGORIES.SOCIAL,
        action: `FRIEND_REQUEST_${vars.action.toUpperCase()}ED`,
        status: 'success',
        targetId: vars.requestId,
      });
    },
    onError: (err) =>
      toast.error(err?.response?.data?.message || 'Action failed'),
  });

  const removeMutation = useMutation({
    mutationFn: socialApi.removeFriend,
    onSuccess: (_data, userId) => {
      toast.success('Friend removed');
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      logAudit({
        category: AUDIT_CATEGORIES.SOCIAL,
        action: 'FRIEND_REMOVED',
        status: 'info',
        targetId: userId,
      });
    },
    onError: (err) =>
      toast.error(err?.response?.data?.message || 'Could not remove friend'),
  });

  const blockMutation = useMutation({
    mutationFn: socialApi.blockUser,
    onSuccess: (_data, userId) => {
      toast.success('User blocked');
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      logAudit({
        category: AUDIT_CATEGORIES.SOCIAL,
        action: 'USER_BLOCKED',
        status: 'warn',
        targetId: userId,
      });
    },
    onError: (err) =>
      toast.error(err?.response?.data?.message || 'Could not block user'),
  });

  const openChatWith = (person) => {
    startDraftConversation(person);
    setActiveNav('dms');
  };

  const friends = friendsQuery.data || [];
  const incoming = incomingQuery.data || [];
  const outgoing = outgoingQuery.data || [];
  const discoverList =
    debouncedQuery.length >= 1
      ? searchQuery.data || []
      : suggestionsQuery.data || [];

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--bg-deep)] overflow-hidden">
      {/* Top Bar */}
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

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 max-w-4xl w-full mx-auto">
        {tab === 'friends' && (
          <div className="space-y-2">
            {friendsQuery.isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-xl skeleton" />
                ))}
              </div>
            ) : friends.length === 0 ? (
              <div className="text-center py-16 text-[var(--text-muted)] space-y-3">
                <Users size={40} className="mx-auto opacity-50" />
                <p className="text-sm">You haven't added any friends yet.</p>
                <button
                  type="button"
                  onClick={() => setTab('discover')}
                  className="px-4 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold cursor-pointer"
                >
                  Find People
                </button>
              </div>
            ) : (
              friends.map((f) => (
                <div
                  key={f._id}
                  className="p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-between gap-3 hover:border-[var(--border-hover)] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[var(--primary)] text-white font-bold text-xs flex items-center justify-center shrink-0">
                      {f.profileImage ? (
                        <img
                          src={f.profileImage}
                          alt={f.username}
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        `${f.firstName?.[0] || ''}${f.lastName?.[0] || ''}`.toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {f.firstName} {f.lastName}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        @{f.username} · {f.status || 'offline'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openChatWith(f)}
                      title="Message"
                      className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--primary)] hover:text-white text-[var(--text-secondary)] transition-colors cursor-pointer"
                    >
                      <MessageSquare size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeMutation.mutate(f._id)}
                      title="Unfriend"
                      className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-amber-500/20 text-[var(--text-secondary)] hover:text-amber-400 transition-colors cursor-pointer"
                    >
                      <UserMinus size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => blockMutation.mutate(f._id)}
                      title="Block User"
                      className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-red-500/20 text-[var(--text-secondary)] hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <ShieldBan size={16} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'pending' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">
                Incoming Requests ({incoming.length})
              </h3>
              {incoming.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No pending incoming requests.
                </p>
              ) : (
                <div className="space-y-2">
                  {incoming.map((req) => (
                    <div
                      key={req._id}
                      className="p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[var(--text-primary)]">
                          {req.senderId?.firstName} {req.senderId?.lastName}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          @{req.senderId?.username}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            respondMutation.mutate({
                              requestId: req._id,
                              action: 'accept',
                            })
                          }
                          className="p-2 rounded-xl bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
                          title="Accept"
                        >
                          <Check size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            respondMutation.mutate({
                              requestId: req._id,
                              action: 'decline',
                            })
                          }
                          className="p-2 rounded-xl bg-red-500/15 text-red-400 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
                          title="Decline"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">
                Sent Requests ({outgoing.length})
              </h3>
              {outgoing.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No pending outgoing requests.
                </p>
              ) : (
                <div className="space-y-2">
                  {outgoing.map((req) => (
                    <div
                      key={req._id}
                      className="p-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-between"
                    >
                      <span className="text-sm text-[var(--text-primary)]">
                        {req.userId?.firstName} {req.userId?.lastName} (@
                        {req.userId?.username})
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        Pending
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'discover' && (
          <div className="space-y-5">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3.5 top-3 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search users by name or @username..."
                className="input-field pl-10"
              />
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Sparkles size={14} className="text-[var(--primary)]" />
              {debouncedQuery ? 'Search Results' : 'Suggested People'}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {discoverList.map((person) => (
                <div
                  key={person._id}
                  className="p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {person.firstName} {person.lastName}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      @{person.username}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openChatWith(person)}
                      title="Message directly"
                      className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
                    >
                      <MessageSquare size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendReqMutation.mutate(person._id)}
                      disabled={sendReqMutation.isPending}
                      className="px-3 py-1.5 rounded-xl bg-[var(--primary)] text-white text-xs font-medium hover:bg-[var(--primary-hover)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus size={14} />
                      Add
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
