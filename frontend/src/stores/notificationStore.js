import { create } from 'zustand';

/**
 * Real-Time Notifications Store (Zustand)
 * Maintains deduplicated notification list and synchronized unread counter.
 */
export const useNotificationStore = create((set) => ({
  notifications: [],
  unreadCount: 0,

  /** Replaces hydrated notifications list. */
  setNotifications: (notifications) => set({ notifications }),

  /** Updates total unread badge count. */
  setUnreadCount: (unreadCount) => set({ unreadCount }),

  /** Prepends an incoming real-time notification without duplicating existing IDs. */
  addNotification: (notification) =>
    set((state) => {
      if (
        notification?._id &&
        state.notifications.some((n) => n._id === notification._id)
      ) {
        return state;
      }
      return {
        notifications: [notification, ...state.notifications],
        unreadCount: state.unreadCount + 1,
      };
    }),

  /** Marks a single notification read locally and decrements unread count. */
  markAsRead: (notificationId) =>
    set((state) => ({
      notifications: state.notifications.map((n) =>
        n._id === notificationId ? { ...n, isRead: true } : n
      ),
      unreadCount: Math.max(0, state.unreadCount - 1),
    })),

  /** Marks all notifications as read locally. */
  markAllAsRead: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
      unreadCount: 0,
    })),

  /** Removes a deleted notification from state. */
  removeNotification: (notificationId) =>
    set((state) => {
      const target = state.notifications.find((n) => n._id === notificationId);
      const wasUnread = target && !target.isRead;
      return {
        notifications: state.notifications.filter(
          (n) => n._id !== notificationId
        ),
        unreadCount: wasUnread
          ? Math.max(0, state.unreadCount - 1)
          : state.unreadCount,
      };
    }),
}));
