/**
 * Social Graph & Friends API Repository
 * Handles user search, friends lists, requests, suggestions, mutual friends, and blocking.
 */

import api from '../../api/axios';

/**
 * Searches active users by username or name.
 * @param {{ query: string, limit?: number, page?: number }} params
 * @returns {Promise<Array<object>>}
 */
export const searchUsers = async ({ query, limit = 15, page = 1 }) => {
  const params = new URLSearchParams({
    query,
    limit: String(limit),
    page: String(page),
  });
  const { data } = await api.get(`/api/user/search?${params.toString()}`);
  return data.users || [];
};

/**
 * Fetches current user's friends list.
 * @returns {Promise<Array<object>>}
 */
export const getFriends = async () => {
  const { data } = await api.get('/api/user/friends');
  return data.friends || [];
};

/**
 * Fetches pending incoming or outgoing friend requests.
 * @param {'incoming' | 'outgoing'} [type='incoming']
 * @returns {Promise<Array<object>>}
 */
export const getPendingRequests = async (type = 'incoming') => {
  const { data } = await api.get(`/api/friend/requests/pending?type=${type}`);
  return data.requests || [];
};

/**
 * Fetches suggested active users to connect with.
 * @param {number} [limit=10]
 * @returns {Promise<Array<object>>}
 */
export const getSuggestedFriends = async (limit = 10) => {
  const { data } = await api.get(`/api/friend/suggestions?limit=${limit}`);
  return data.suggestions || [];
};

/**
 * Fetches mutual friends shared with another user.
 * @param {string} userId
 * @returns {Promise<{ mutualFriends: Array<object>, count: number }>}
 */
export const getMutualFriends = async (userId) => {
  const { data } = await api.get(`/api/friend/mutual/${userId}`);
  return {
    mutualFriends: data.mutualFriends || [],
    count: data.count || 0,
  };
};

/**
 * Sends a friend request to `userId`.
 * @param {string} userId
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const sendFriendRequest = async (userId) => {
  const { data } = await api.post(`/api/user/friend-request/${userId}`);
  return data;
};

/**
 * Accepts or declines an incoming friend request notification.
 * @param {string} requestId
 * @param {'accept' | 'decline'} action
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const respondToFriendRequest = async (requestId, action) => {
  const { data } = await api.put(`/api/user/friend-request/${requestId}`, {
    action,
  });
  return data;
};

/**
 * Unfriends a user bidirectionally.
 * @param {string} userId
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const removeFriend = async (userId) => {
  const { data } = await api.delete(`/api/friend/${userId}`);
  return data;
};

/**
 * Blocks a user, preventing DMs and friend requests.
 * @param {string} userId
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const blockUser = async (userId) => {
  const { data } = await api.post(`/api/user/block/${userId}`);
  return data;
};

/**
 * Unblocks a previously blocked user.
 * @param {string} userId
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const unblockUser = async (userId) => {
  const { data } = await api.delete(`/api/user/block/${userId}`);
  return data;
};
