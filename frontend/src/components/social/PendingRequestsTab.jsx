import { Check, X } from 'lucide-react';
import { UserAvatar } from '../common/UserAvatar';

/**
 * Displays incoming (accept/decline) and outgoing pending friend requests.
 *
 * @param {object} props
 * @param {Array<object>} props.incoming
 * @param {Array<object>} props.outgoing
 * @param {(requestId: string, action: 'accept' | 'decline') => void} props.onRespond
 */
export const PendingRequestsTab = ({ incoming, outgoing, onRespond }) => {
  return (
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
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    src={req.senderId?.profileImage}
                    firstName={req.senderId?.firstName}
                    lastName={req.senderId?.lastName}
                    username={req.senderId?.username}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {req.senderId?.firstName} {req.senderId?.lastName}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      @{req.senderId?.username}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRespond(req._id, 'accept')}
                    className="p-2 rounded-xl bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
                    title="Accept"
                  >
                    <Check size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespond(req._id, 'decline')}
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
                <span className="text-xs text-[var(--text-muted)]">Pending</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
