import { ShieldAlert, RefreshCw, UploadCloud } from 'lucide-react';
import {
  apiCircuitBreaker,
  BREAKER_STATES,
} from '../../core/resilience/CircuitBreaker';
import { messageOutbox } from '../../core/resilience/OfflineOutbox';
import { APP_EVENTS, eventBus } from '../../core/events/eventBus';
import { cn } from '../../core/utils/cn';

/**
 * Resilience & Backend Telemetry Tab inside DiagnosticsDrawer.
 * Shows live Circuit Breaker state, OfflineOutbox depth, Socket.IO metrics, and server `/api/metrics`.
 */
export const ResilienceMetricsTab = ({
  breaker,
  isConnected,
  socketTelemetry,
  outboxCount,
  serverTelemetry,
  loadingTelemetry,
  onRefreshTelemetry,
}) => {
  return (
    <div className="space-y-4">
      {/* Circuit Breaker */}
      <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <ShieldAlert size={14} className="text-[var(--primary)]" />
            API Circuit Breaker
          </span>
          <span
            className={cn(
              'px-2 py-0.5 rounded-full text-[11px] font-bold',
              breaker.state === BREAKER_STATES.CLOSED
                ? 'bg-emerald-500/15 text-emerald-400'
                : breaker.state === BREAKER_STATES.HALF_OPEN
                  ? 'bg-amber-500/15 text-amber-400'
                  : 'bg-red-500/15 text-red-400'
            )}
          >
            {breaker.state}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
            <p className="text-[10px] text-[var(--text-muted)]">Failures</p>
            <p className="font-bold">
              {breaker.failureCount}/{breaker.failureThreshold}
            </p>
          </div>
          <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
            <p className="text-[10px] text-[var(--text-muted)]">Trips</p>
            <p className="font-bold">{breaker.totalTrips}</p>
          </div>
          <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
            <p className="text-[10px] text-[var(--text-muted)]">Cooldown</p>
            <p className="font-bold">
              {Math.ceil(breaker.retryAfterMs / 1000)}s
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => apiCircuitBreaker.reset()}
          className="btn-secondary w-full text-xs"
        >
          Force Reset Breaker
        </button>
      </div>

      {/* Offline Outbox Inspector */}
      <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <UploadCloud size={14} className="text-[var(--primary)]" />
            Offline Outbox Queue
          </span>
          <span className="font-bold text-[var(--text-primary)]">
            {outboxCount} queued
          </span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={outboxCount === 0}
            onClick={() => eventBus.emit(APP_EVENTS.OUTBOX_FLUSHED)}
            className="btn-secondary flex-1 text-xs disabled:opacity-40"
          >
            Flush FIFO Queue
          </button>
          <button
            type="button"
            disabled={outboxCount === 0}
            onClick={() => messageOutbox.clear()}
            className="btn-secondary text-xs text-red-400 disabled:opacity-40"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Socket.IO Telemetry */}
      <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Socket.IO Client
          </span>
          <span
            className={
              isConnected ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'
            }
          >
            {isConnected ? 'CONNECTED' : 'DISCONNECTED'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
            <p className="text-[10px] text-[var(--text-muted)]">Transport</p>
            <p className="font-semibold truncate">{socketTelemetry.transport}</p>
          </div>
          <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
            <p className="text-[10px] text-[var(--text-muted)]">Heartbeats</p>
            <p className="font-semibold">{socketTelemetry.heartbeatCount}</p>
          </div>
          <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
            <p className="text-[10px] text-[var(--text-muted)]">Reconnects</p>
            <p className="font-semibold">{socketTelemetry.reconnectCount}</p>
          </div>
        </div>
      </div>

      {/* Live Backend Snapshot */}
      <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Live Backend Telemetry
          </span>
          <button
            type="button"
            onClick={onRefreshTelemetry}
            disabled={loadingTelemetry}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <RefreshCw
              size={14}
              className={loadingTelemetry ? 'animate-spin' : ''}
            />
          </button>
        </div>

        {serverTelemetry?.error ? (
          <p className="text-red-400">{serverTelemetry.error}</p>
        ) : serverTelemetry?.metrics ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
              <p className="text-[10px] text-[var(--text-muted)]">HTTP p95 / p99</p>
              <p className="font-bold">
                {serverTelemetry.metrics.http?.latencyMs?.p95}ms /{' '}
                {serverTelemetry.metrics.http?.latencyMs?.p99}ms
              </p>
            </div>
            <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
              <p className="text-[10px] text-[var(--text-muted)]">Event Loop p99</p>
              <p className="font-bold">
                {serverTelemetry.metrics.eventLoopLagMs?.p99}ms
              </p>
            </div>
            <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
              <p className="text-[10px] text-[var(--text-muted)]">Redis Mode</p>
              <p className="font-bold">
                {serverTelemetry.ready?.dependencies?.redis?.mode || 'n/a'}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-[var(--bg-surface)]">
              <p className="text-[10px] text-[var(--text-muted)]">Active Sockets</p>
              <p className="font-bold">
                {serverTelemetry.metrics.socket?.activeSockets ?? 0}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-[var(--text-muted)]">Click refresh to inspect server.</p>
        )}
      </div>
    </div>
  );
};
