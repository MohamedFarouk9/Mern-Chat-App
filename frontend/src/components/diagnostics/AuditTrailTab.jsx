import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import {
  clearAuditEntries,
  exportAuditJson,
} from '../../core/audit/auditLogger';

/**
 * Filterable Client Audit Log Viewer with JSON Export.
 * @param {{ auditLogs: Array<object> }} props
 */
export const AuditTrailTab = ({ auditLogs }) => {
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const filtered =
    categoryFilter === 'ALL'
      ? auditLogs
      : auditLogs.filter((entry) => entry.category === categoryFilter);

  const handleExport = () => {
    const blob = new Blob([exportAuditJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulsemesh-audit-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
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
            onClick={handleExport}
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
        {filtered.length === 0 ? (
          <p className="text-center text-xs text-[var(--text-muted)] py-10">
            No audit entries recorded yet.
          </p>
        ) : (
          filtered.map((entry) => (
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
  );
};
