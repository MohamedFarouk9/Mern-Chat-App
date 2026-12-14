import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import * as socialApi from '../services/api/socialApi';
import { AUDIT_CATEGORIES, logAudit } from '../core/audit/auditLogger';

/**
 * Custom React Query Hook encapsulating all Friends & Social Graph queries and mutations
 * so UI presenters remain pure and under SRP boundaries.
 *
 * @param {object} options
 * @param {string} options.activeTab - Currently selected tab ('friends' | 'pending' | 'discover').
 * @param {string} options.debouncedQuery - Debounced search string for user discovery.
 */
export function useFriendsQueries({ activeTab, debouncedQuery }) {
  const queryClient = useQueryClient();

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
    enabled: activeTab === 'discover',
  });

  const searchQuery = useQuery({
    queryKey: ['user-search', debouncedQuery],
    queryFn: () => socialApi.searchUsers({ query: debouncedQuery, limit: 20 }),
    enabled: activeTab === 'discover' && debouncedQuery.length >= 1,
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

  return {
    friends: friendsQuery.data || [],
    friendsLoading: friendsQuery.isLoading,
    incoming: incomingQuery.data || [],
    outgoing: outgoingQuery.data || [],
    discoverList:
      debouncedQuery.length >= 1
        ? searchQuery.data || []
        : suggestionsQuery.data || [],
    sendRequest: (userId) => sendReqMutation.mutate(userId),
    sendingRequest: sendReqMutation.isPending,
    respondRequest: (requestId, action) =>
      respondMutation.mutate({ requestId, action }),
    removeFriend: (userId) => removeMutation.mutate(userId),
    blockUser: (userId) => blockMutation.mutate(userId),
  };
}
