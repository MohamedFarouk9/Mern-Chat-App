import { useEffect, useState } from 'react';
import { ShieldAlert, RefreshCw } from 'lucide-react';
import {
  apiCircuitBreaker,
  BREAKER_STATES,
} from '../../core/resilience/CircuitBreaker';

/**
 * Subscribes to `apiCircuitBreaker` state transitions and surfaces a non-intrusive
 * resilience banner whenever API calls are short-circuited (`OPEN` or `HALF_OPEN`).
 */
export const CircuitBreakerBanner = () => {
  const [snapshot, setSnapshot] = useState(() => apiCircuitBreaker.getSnapshot());
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    const unsubscribe = apiCircuitBreaker.subscribe((next) => {
      setSnapshot(next);
      setSecondsLeft(Math.ceil(next.retryAfterMs / 1000));
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (snapshot.state !== BREAKER_STATES.OPEN) return;
    const interval = setInterval(() => {
      const current = apiCircuitBreaker.getSnapshot();
      setSecondsLeft(Math.max(0, Math.ceil(current.retryAfterMs / 1000)));
      if (current.retryAfterMs === 0) {
        setSnapshot(current);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [snapshot.state, snapshot.openedAt]);

  if (snapshot.state === BREAKER_STATES.CLOSED) return null;

  const isHalfOpen = snapshot.state === BREAKER_STATES.HALF_OPEN;

  return (
    <div
      className={`px-4 py-2 text-xs flex items-center justify-between gap-3 border-b ${
        isHalfOpen
          ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
          : 'bg-red-500/15 border-red-500/30 text-red-300'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <ShieldAlert size={15} className="shrink-0" />
        <span className="truncate font-medium">
          {isHalfOpen
            ? 'Circuit Breaker HALF-OPEN: Probing backend recovery...'
            : `Circuit Breaker OPEN (${snapshot.lastFailureReason || 'Backend unreachable'}) — pausing retries for ${secondsLeft}s`}
        </span>
      </div>
      <button
        type="button"
        onClick={() => apiCircuitBreaker.reset()}
        className="shrink-0 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <RefreshCw size={12} />
        Retry Now
      </button>
    </div>
  );
};
