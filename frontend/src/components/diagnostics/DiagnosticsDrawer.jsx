import { useEffect, useState } from 'react';
import { Activity, X } from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';
import { useSocket } from '../../context/SocketContext';
import { apiCircuitBreaker } from '../../core/resilience/CircuitBreaker';
import { messageOutbox } from '../../core/resilience/OfflineOutbox';
import { getAuditEntries, subscribeAudit } from '../../core/audit/auditLogger';
import * as telemetryApi from '../../services/api/telemetryApi';
import { ResilienceMetricsTab } from './ResilienceMetricsTab';
import { AuditTrailTab } from './AuditTrailTab';
import { cn } from '../../core/utils/cn';

/**
 * Senior Engineering Diagnostics & Audit Debugger Drawer (`Ctrl+Shift+D`).
 * Orchestrates `ResilienceMetricsTab` and `AuditTrailTab`.
 */
export const DiagnosticsDrawer = () => {
  const diagnosticsOpen = useUiStore((s) => s.diagnosticsOpen);
  const setDiagnosticsOpen = useUiStore((s) => s.setDiagnosticsOpen);
  const { isConnected, socketTelemetry } = useSocket();

  const [tab, setTab] = useState('health');
  const [breaker, setBreaker] = useState(() => apiCircuitBreaker.getSnapshot());
  const [outboxCount, setOutboxCount] = useState(() => messageOutbox.size());
  const [auditLogs, setAuditLogs] = useState(() => getAuditEntries());
  const [serverTelemetry, setServerTelemetry] = useState(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);

  useEffect(() => {
    const unsubBreaker = apiCircuitBreaker.subscribe(setBreaker);
    const unsubAudit = subscribeAudit(setAuditLogs);
    const unsubOutbox = messageOutbox.subscribe((items) =>
      setOutboxCount(items.length)
    );
    return () => {
      unsubBreaker();
      unsubAudit();
      unsubOutbox();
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

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <div className="flex-1" onClick={() => setDiagnosticsOpen(false)} />
      <aside className="w-full max-w-md h-full bg-[var(--bg-surface)] border-l border-[var(--border)] flex flex-col shadow-2xl animate-fade-in">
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

        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'health' ? (
            <ResilienceMetricsTab
              breaker={breaker}
              isConnected={isConnected}
              socketTelemetry={socketTelemetry}
              outboxCount={outboxCount}
              serverTelemetry={serverTelemetry}
              loadingTelemetry={loadingTelemetry}
              onRefreshTelemetry={fetchBackendTelemetry}
            />
          ) : (
            <AuditTrailTab auditLogs={auditLogs} />
          )}
        </div>
      </aside>
    </div>
  );
};
