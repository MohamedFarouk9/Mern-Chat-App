/**
 * Notifications API Repository
 */

import api from '../../api/axios';

/**
 * Fetches paginated notifications and total unread count.
 * @param {{ page?: number, limit?: number }} [options]
 * @returns {Promise<{ notifications: Array<object>, unreadCount: number, pagination: object }>}
 */
export const getNotifications = async ({ page = 1, limit = 25 } = {}) => {
  const { data } = await api.get(`/api/notification?page=${page}&limit=${limit}`);
  return {
    notifications: data.notifications || [],
    unreadCount: data.unreadCount || 0,
    pagination: data.pagination || { page, limit, total: 0 },
  };
};

/**
 * Marks a single notification as read.
 * @param {string} notificationId
 * @returns {Promise<void>}
 */
export const markNotificationRead = async (notificationId) => {
  await api.put(`/api/notification/${notificationId}/read`);
};

/**
 * Marks all unread notifications as read.
 * @returns {Promise<void>}
 */
export const markAllNotificationsRead = async () => {
  await api.put('/api/notification/read-all');
};

/**
 * Deletes a notification by ID.
 * @param {string} notificationId
 * @returns {Promise<void>}
 */
export const deleteNotification = async (notificationId) => {
  await api.delete(`/api/notification/${notificationId}`);
};
