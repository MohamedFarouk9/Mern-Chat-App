import { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';
import { useSocket } from '../../context/SocketContext';
import {
  apiCircuitBreaker,
  BREAKER_STATES,
} from '../../core/resilience/CircuitBreaker';
import {
  clearAuditEntries,
  exportAuditJson,
  getAuditEntries,
  subscribeAudit,
} from '../../core/audit/auditLogger';
import * as telemetryApi from '../../services/api/telemetryApi';
import { cn } from '../../core/utils/cn';

/**
 * Senior Engineering Diagnostics & Audit Debugger Drawer (`Ctrl+Shift+D`).
 * Surfaces live Circuit Breaker state, Socket.IO transport metrics, backend
 * `/api/ready` + `/api/metrics` telemetry, and a filterable client Audit Trail.
 */
export const DiagnosticsDrawer = () => {
  const diagnosticsOpen = useUiStore((s) => s.diagnosticsOpen);
  const setDiagnosticsOpen = useUiStore((s) => s.setDiagnosticsOpen);
  const { isConnected, socketTelemetry } = useSocket();

  const [tab, setTab] = useState('health'); // 'health' | 'audit'
  const [breaker, setBreaker] = useState(() => apiCircuitBreaker.getSnapshot());
  const [auditLogs, setAuditLogs] = useState(() => getAuditEntries());
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [serverTelemetry, setServerTelemetry] = useState(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);

  useEffect(() => {
    const unsubBreaker = apiCircuitBreaker.subscribe(setBreaker);
    const unsubAudit = subscribeAudit(setAuditLogs);
    return () => {
      unsubBreaker();
      unsubAudit();
    };
  }, []);

  const fetchBackendTelemetry = async () => {
    try {
      setLoadingTelemetry(true);
      const [ready, metrics] = await Promise.all([
        telemetryApi.getReadyStatus(),
        telemetryApi.getServerMetrics(),
      ]);
      setServerTelemetry({ ready, metrics });
    } catch (error) {
      setServerTelemetry({ error: error.message });
    } finally {
      setLoadingTelemetry(false);
    }
  };

  useEffect(() => {
    if (diagnosticsOpen && tab === 'health') {
      fetchBackendTelemetry();
    }
  }, [diagnosticsOpen, tab]);

  if (!diagnosticsOpen) return null;

  const filteredAudit =
    categoryFilter === 'ALL'
      ? auditLogs
      : auditLogs.filter((entry) => entry.category === categoryFilter);

  const handleExportAudit = () => {
    const blob = new Blob([exportAuditJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulsemesh-audit-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <div className="flex-1" onClick={() => setDiagnosticsOpen(false)} />
      <aside className="w-full max-w-md h-full bg-[var(--bg-surface)] border-l border-[var(--border)] flex flex-col shadow-2xl animate-fade-in">
        {/* Header */}
        <div className="h-16 px-4 border-b border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm text-[var(--text-primary)]">
            <Activity size={17} className="text-[var(--primary)]" />
            Diagnostics & Audit
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] font-normal">
              Ctrl+Shift+D
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDiagnosticsOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 py-2.5 border-b border-[var(--border)] flex gap-2 bg-[var(--bg-card)]">
          <button
            type="button"
            onClick={() => setTab('health')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer',
              tab === 'health'
                ? 'bg-[var(--primary)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            )}
          >
            Resilience & Metrics
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer',
              tab === 'audit'
                ? 'bg-[var(--primary)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            )}
          >
            Audit Trail ({auditLogs.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'health' ? (
            <>
              {/* Client Circuit Breaker Card */}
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

              {/* WebSocket Telemetry */}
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

              {/* Backend /api/metrics Snapshot */}
              <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Live Backend Telemetry
                  </span>
                  <button
                    type="button"
                    onClick={fetchBackendTelemetry}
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
                  <div className="space-y-2">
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
                  </div>
                ) : (
                  <p className="text-[var(--text-muted)]">Click refresh to inspect server.</p>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="bg-[var(--bg-card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  {['ALL', 'AUTH', 'MESSAGING', 'SOCIAL', 'RESILIENCE', 'SOCKET'].map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    )
                  )}
                </select>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleExportAudit}
                    className="btn-secondary px-2.5 py-1 text-xs flex items-center gap-1"
                  >
                    <Download size={12} />
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={clearAuditEntries}
                    className="btn-secondary px-2.5 py-1 text-xs flex items-center gap-1 text-red-400"
                  >
                    <Trash2 size={12} />
                    Clear
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {filteredAudit.length === 0 ? (
                  <p className="text-center text-xs text-[var(--text-muted)] py-10">
                    No audit entries recorded yet.
                  </p>
                ) : (
                  filteredAudit.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[var(--primary)]">
                          [{entry.category}] {entry.action}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {new Date(entry.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      {entry.meta && (
                        <pre className="text-[10px] text-[var(--text-secondary)] overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(entry.meta)}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
