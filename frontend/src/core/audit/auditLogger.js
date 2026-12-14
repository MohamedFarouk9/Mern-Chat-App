/**
 * Structured Client Audit Trail Logger (Bounded Ring Buffer + Observer Pattern)
 *
 * Captures high-value security, messaging, social, socket, and resilience events
 * inside a fixed-capacity buffer (max 200 entries) so diagnostics stay O(1) memory.
 */

export const AUDIT_CATEGORIES = {
  AUTH: 'AUTH',
  MESSAGING: 'MESSAGING',
  SOCIAL: 'SOCIAL',
  RESILIENCE: 'RESILIENCE',
  SOCKET: 'SOCKET',
  UI: 'UI',
};

const MAX_AUDIT_ENTRIES = 200;

/** @type {Array<{ id: string, timestamp: string, category: string, action: string, status: 'success' | 'warn' | 'error' | 'info', actorId?: string, targetId?: string, meta?: Record<string, any> }>} */
let auditEntries = [];
let sequenceCounter = 0;

/** @type {Set<(entries: typeof auditEntries) => void>} */
const listeners = new Set();

function notifyListeners() {
  const snapshot = [...auditEntries];
  listeners.forEach((fn) => fn(snapshot));
}

/**
 * Appends a structured audit record to the bounded ring buffer and notifies subscribers.
 *
 * @param {object} entry
 * @param {string} entry.category - One of AUDIT_CATEGORIES.
 * @param {string} entry.action - Machine-readable event name (e.g. 'MESSAGE_SENT').
 * @param {'success' | 'warn' | 'error' | 'info'} [entry.status='info'] - Outcome status.
 * @param {string} [entry.actorId] - Acting user ID if available.
 * @param {string} [entry.targetId] - Target conversation/user/message ID.
 * @param {Record<string, any>} [entry.meta] - Extra non-sensitive diagnostic fields.
 * @returns {object} Stored audit record.
 */
export function logAudit({
  category,
  action,
  status = 'info',
  actorId,
  targetId,
  meta,
}) {
  sequenceCounter += 1;
  const record = {
    id: `aud-${Date.now()}-${sequenceCounter}`,
    timestamp: new Date().toISOString(),
    category,
    action,
    status,
    ...(actorId ? { actorId } : {}),
    ...(targetId ? { targetId } : {}),
    ...(meta ? { meta } : {}),
  };

  auditEntries = [record, ...auditEntries].slice(0, MAX_AUDIT_ENTRIES);
  notifyListeners();
  return record;
}

/**
 * Returns a shallow copy of current audit entries (newest first).
 * @returns {typeof auditEntries}
 */
export function getAuditEntries() {
  return [...auditEntries];
}

/**
 * Clears all stored audit entries.
 * @returns {void}
 */
export function clearAuditEntries() {
  auditEntries = [];
  notifyListeners();
}

/**
 * Serializes the audit log as formatted JSON for support/debugging export.
 * @returns {string}
 */
export function exportAuditJson() {
  return JSON.stringify(auditEntries, null, 2);
}

/**
 * Subscribes a React component/listener to live audit stream updates.
 *
 * @param {(entries: typeof auditEntries) => void} listener
 * @returns {() => void} Unsubscribe callback.
 */
export function subscribeAudit(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
