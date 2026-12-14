import { Users, MessageSquare, UserMinus, ShieldBan } from 'lucide-react';
import { UserAvatar } from '../common/UserAvatar';

/**
 * Displays the user's active friends list with quick DM, unfriend, and block actions.
 *
 * @param {object} props
 * @param {Array<object>} props.friends
 * @param {boolean} props.isLoading
 * @param {(user: object) => void} props.onMessage
 * @param {(userId: string) => void} props.onRemove
 * @param {(userId: string) => void} props.onBlock
 * @param {() => void} props.onSwitchToDiscover
 */
export const FriendListTab = ({
  friends,
  isLoading,
  onMessage,
  onRemove,
  onBlock,
  onSwitchToDiscover,
}) => {
  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-16 rounded-xl skeleton" />
        ))}
      </div>
    );
  }

  if (friends.length === 0) {
    return (
      <div className="text-center py-16 text-[var(--text-muted)] space-y-3">
        <Users size={40} className="mx-auto opacity-50" />
        <p className="text-sm">You haven&apos;t added any friends yet.</p>
        <button
          type="button"
          onClick={onSwitchToDiscover}
          className="px-4 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold cursor-pointer"
        >
          Find People
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {friends.map((f) => (
        <div
          key={f._id}
          className="p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-between gap-3 hover:border-[var(--border-hover)] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              src={f.profileImage}
              firstName={f.firstName}
              lastName={f.lastName}
              username={f.username}
              size="md"
              showStatus
              isOnline={f.status === 'online'}
            />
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
              onClick={() => onMessage(f)}
              title="Message"
              className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--primary)] hover:text-white text-[var(--text-secondary)] transition-colors cursor-pointer"
            >
              <MessageSquare size={16} />
            </button>
            <button
              type="button"
              onClick={() => onRemove(f._id)}
              title="Unfriend"
              className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-amber-500/20 text-[var(--text-secondary)] hover:text-amber-400 transition-colors cursor-pointer"
            >
              <UserMinus size={16} />
            </button>
            <button
              type="button"
              onClick={() => onBlock(f._id)}
              title="Block User"
              className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-red-500/20 text-[var(--text-secondary)] hover:text-red-400 transition-colors cursor-pointer"
            >
              <ShieldBan size={16} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
