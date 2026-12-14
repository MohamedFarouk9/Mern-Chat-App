import { useEffect, useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { X, ShieldBan, ShieldCheck, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useChatStore } from '../../stores/chatStore';
import { useUiStore } from '../../stores/uiStore';
import * as socialApi from '../../services/api/socialApi';
import { UserAvatar } from '../common/UserAvatar';

/**
 * Right-hand Contact Info Drawer showing profile details, mutual friends,
 * and bidirectional Block / Unblock moderation actions.
 *
 * @returns {import('react').ReactElement | null}
 */
export const ContactInfoDrawer = () => {
  const { user } = useAuth();
  const contactDrawerOpen = useUiStore((s) => s.contactDrawerOpen);
  const setContactDrawerOpen = useUiStore((s) => s.setContactDrawerOpen);

  const selectedConv = useChatStore((s) => s.selectedConv);
  const draftRecipient = useChatStore((s) => s.draftRecipient);
  const onlineUsers = useChatStore((s) => s.onlineUsers);

  const other =
    draftRecipient ||
    selectedConv?.participants?.find((p) => p._id !== user?._id);

  const [isBlocked, setIsBlocked] = useState(false);

  useEffect(() => {
    if (!other?._id) {
      setIsBlocked(false);
      return;
    }
    const blockedList = user?.blockedUsers || [];
    setIsBlocked(
      blockedList.some((id) => (id?._id || id)?.toString() === other._id)
    );
  }, [other?._id, user?.blockedUsers]);

  const mutualQuery = useQuery({
    queryKey: ['mutual-friends', other?._id],
    queryFn: () => socialApi.getMutualFriends(other._id),
    enabled: Boolean(contactDrawerOpen && other?._id),
  });

  const blockMutation = useMutation({
    mutationFn: () => socialApi.blockUser(other._id),
    onSuccess: () => {
      setIsBlocked(true);
      toast.success('User blocked');
    },
    onError: (err) =>
      toast.error(err?.response?.data?.message || 'Block action failed'),
  });

  const unblockMutation = useMutation({
    mutationFn: () => socialApi.unblockUser(other._id),
    onSuccess: () => {
      setIsBlocked(false);
      toast.success('User unblocked');
    },
    onError: (err) =>
      toast.error(err?.response?.data?.message || 'Unblock action failed'),
  });

  if (!contactDrawerOpen || !other) return null;

  const isOnline =
    onlineUsers.includes(other._id) || other.status === 'online';
  const mutating = blockMutation.isPending || unblockMutation.isPending;

  return (
    <aside className="w-72 shrink-0 h-full bg-[var(--bg-surface)] border-l border-[var(--border)] flex flex-col z-20 animate-fade-in">
      <div className="h-16 px-4 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between">
        <h3 className="font-bold text-sm text-[var(--text-primary)]">
          Contact Info
        </h3>
        <button
          type="button"
          onClick={() => setContactDrawerOpen(false)}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
        >
          <X size={17} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <div className="text-center flex flex-col items-center">
          <UserAvatar
            src={other.profileImage}
            firstName={other.firstName}
            lastName={other.lastName}
            username={other.username}
            size="xl"
            className="mb-3"
          />
          <h4 className="font-bold text-base text-[var(--text-primary)]">
            {other.firstName} {other.lastName}
          </h4>
          <p className="text-xs text-[var(--text-muted)]">@{other.username}</p>
          <span
            className={`inline-block mt-2 px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
              isOnline
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
            }`}
          >
            {isOnline ? 'Online Now' : 'Offline'}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
            <Users size={14} className="text-[var(--primary)]" />
            Mutual Friends ({mutualQuery.data?.count || 0})
          </div>
          {mutualQuery.data?.mutualFriends?.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {mutualQuery.data.mutualFriends.slice(0, 6).map((mf) => (
                <span
                  key={mf._id}
                  className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]"
                >
                  @{mf.username}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">No mutual friends yet.</p>
          )}
        </div>

        {isBlocked ? (
          <button
            type="button"
            onClick={() => unblockMutation.mutate()}
            disabled={mutating}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShieldCheck size={15} />
            Unblock @{other.username}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => blockMutation.mutate()}
            disabled={mutating}
            className="w-full py-2.5 px-4 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShieldBan size={15} />
            Block @{other.username}
          </button>
        )}
      </div>
    </aside>
  );
};
