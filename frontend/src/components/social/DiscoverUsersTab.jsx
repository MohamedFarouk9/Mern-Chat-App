import { Search, Sparkles, MessageSquare, UserPlus } from 'lucide-react';
import { UserAvatar } from '../common/UserAvatar';

/**
 * Debounced user search and friend discovery grid.
 *
 * @param {object} props
 * @param {string} props.searchInput
 * @param {(value: string) => void} props.onSearchChange
 * @param {string} props.debouncedQuery
 * @param {Array<object>} props.users
 * @param {(user: object) => void} props.onMessage
 * @param {(userId: string) => void} props.onSendRequest
 * @param {boolean} props.sendingRequest
 */
export const DiscoverUsersTab = ({
  searchInput,
  onSearchChange,
  debouncedQuery,
  users,
  onMessage,
  onSendRequest,
  sendingRequest,
}) => {
  return (
    <div className="space-y-5">
      <div className="relative">
        <Search
          size={16}
          className="absolute left-3.5 top-3 text-[var(--text-muted)]"
        />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search users by name or @username..."
          className="input-field pl-10"
        />
      </div>

      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        <Sparkles size={14} className="text-[var(--primary)]" />
        {debouncedQuery ? 'Search Results' : 'Suggested People'}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {users.map((person) => (
          <div
            key={person._id}
            className="p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar
                src={person.profileImage}
                firstName={person.firstName}
                lastName={person.lastName}
                username={person.username}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  {person.firstName} {person.lastName}
                </p>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  @{person.username}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onMessage(person)}
                title="Message directly"
                className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              >
                <MessageSquare size={15} />
              </button>
              <button
                type="button"
                onClick={() => onSendRequest(person._id)}
                disabled={sendingRequest}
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
  );
};
