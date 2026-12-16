import { useEffect, useState } from 'react';
import { messageOutbox } from '../core/resilience/OfflineOutbox';
import { AUDIT_CATEGORIES, logAudit } from '../core/audit/auditLogger';

/**
 * Tracks browser connectivity (`navigator.onLine`) and the persistent `messageOutbox`
 * queue size so the UI can warn users offline and flush queued messages on reconnect.
 *
 * @returns {{ isOnline: boolean, outboxCount: number }}
 */
export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [outboxCount, setOutboxCount] = useState(() => messageOutbox.size());

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      logAudit({
        category: AUDIT_CATEGORIES.RESILIENCE,
        action: 'NETWORK_ONLINE',
        status: 'success',
      });
    };
    const onOffline = () => {
      setIsOnline(false);
      logAudit({
        category: AUDIT_CATEGORIES.RESILIENCE,
        action: 'NETWORK_OFFLINE',
        status: 'warn',
      });
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const unsubOutbox = messageOutbox.subscribe((items) =>
      setOutboxCount(items.length)
    );

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      unsubOutbox();
    };
  }, []);

  return { isOnline, outboxCount };
}
