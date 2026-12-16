import { WifiOff, UploadCloud } from 'lucide-react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { APP_EVENTS, eventBus } from '../../core/events/eventBus';

/**
 * Renders a resilient offline/outbox status banner whenever the browser loses
 * connectivity or queued messages are awaiting delivery.
 */
export const NetworkStatusBanner = () => {
  const { isOnline, outboxCount } = useNetworkStatus();

  if (isOnline && outboxCount === 0) return null;

  return (
    <div
      className={`px-4 py-1.5 text-xs flex items-center justify-between gap-3 border-b ${
        !isOnline
          ? 'bg-slate-800/90 border-slate-700 text-slate-200'
          : 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {!isOnline ? (
          <WifiOff size={14} className="shrink-0 text-amber-400" />
        ) : (
          <UploadCloud size={14} className="shrink-0 text-indigo-400" />
        )}
        <span className="truncate font-medium">
          {!isOnline
            ? `You are offline${outboxCount > 0 ? ` — ${outboxCount} message(s) queued safely in Outbox` : ' — new messages will queue automatically'}`
            : `${outboxCount} queued message(s) ready to sync`}
        </span>
      </div>

      {isOnline && outboxCount > 0 && (
        <button
          type="button"
          onClick={() => eventBus.emit(APP_EVENTS.OUTBOX_FLUSHED, { manual: true })}
          className="shrink-0 px-2.5 py-0.5 rounded-md bg-[var(--primary)] text-white text-[11px] font-medium hover:bg-[var(--primary-hover)] transition-colors cursor-pointer"
        >
          Sync Now
        </button>
      )}
    </div>
  );
};
