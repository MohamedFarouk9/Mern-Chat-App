import { useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Trash2, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useUiStore } from '../../stores/uiStore';
import { useNotificationStore } from '../../stores/notificationStore';
import * as notificationApi from '../../services/api/notificationApi';
import { cn } from '../../core/utils/cn';

/**
 * Slide-over Notifications Drawer synchronized with both React Query and
 * real-time Socket.IO events via `notificationStore`.
 */
export const NotificationsDrawer = () => {
  const notificationsOpen = useUiStore((s) => s.notificationsOpen);
  const setNotificationsOpen = useUiStore((s) => s.setNotificationsOpen);

  const notifications = useNotificationStore((s) => s.notifications);
  const setNotifications = useNotificationStore((s) => s.setNotifications);
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);
  const markLocalRead = useNotificationStore((s) => s.markAsRead);
  const markLocalAllRead = useNotificationStore((s) => s.markAllAsRead);

  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationApi.getNotifications({ page: 1, limit: 30 }),
    enabled: notificationsOpen,
  });

  useEffect(() => {
    if (data) {
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    }
  }, [data, setNotifications, setUnreadCount]);

  const markAllMutation = useMutation({
    mutationFn: notificationApi.markAllNotificationsRead,
    onSuccess: () => {
      markLocalAllRead();
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markOneMutation = useMutation({
    mutationFn: notificationApi.markNotificationRead,
    onSuccess: (_res, id) => {
      markLocalRead(id);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: notificationApi.deleteNotification,
    onSuccess: (_res, id) => {
      setNotifications(notifications.filter((n) => n._id !== id));
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  if (!notificationsOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div
        className="flex-1"
        onClick={() => setNotificationsOpen(false)}
      />
      <aside className="w-80 sm:w-96 h-full bg-[var(--bg-surface)] border-l border-[var(--border)] flex flex-col shadow-2xl animate-fade-in">
        <div className="h-16 px-4 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm text-[var(--text-primary)]">
            <Bell size={17} className="text-[var(--primary)]" />
            Notifications
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => markAllMutation.mutate()}
              title="Mark all as read"
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs text-[var(--text-secondary)] flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck size={13} />
              Read all
            </button>
            <button
              type="button"
              onClick={() => setNotificationsOpen(false)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {notifications.length === 0 ? (
            <div className="text-center py-16 text-xs text-[var(--text-muted)]">
              You're all caught up!
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n._id}
                onClick={() => {
                  if (!n.isRead && n._id) markOneMutation.mutate(n._id);
                }}
                className={cn(
                  'p-3 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-2.5',
                  n.isRead
                    ? 'bg-[var(--bg-card)] border-[var(--border)] opacity-75'
                    : 'bg-[var(--primary-light)] border-[var(--primary)]/40'
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    {n.senderId
                      ? `${n.senderId.firstName} ${n.senderId.lastName}`
                      : 'PulseMesh System'}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 break-words">
                    {n.content ||
                      (n.type === 'friend_request'
                        ? 'Sent you a friend request'
                        : 'New message received')}
                  </p>
                  {n.createdAt && (
                    <p className="text-[10px] text-[var(--text-muted)] mt-1">
                      {formatDistanceToNow(new Date(n.createdAt), {
                        addSuffix: true,
                      })}
                    </p>
                  )}
                </div>
                {n._id && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteMutation.mutate(n._id);
                    }}
                    className="p-1 text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
