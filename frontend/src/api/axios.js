/**
 * Axios HTTP Transport Adapter
 *
 * Integrates:
 * 1. Automatic JWT Bearer attachment via `appStorage` (DIP)
 * 2. Client-side CircuitBreaker gating (trips ONLY on 5xx / network errors, never 4xx)
 * 3. Audit trail logging for resilience transitions
 * 4. Decoupled `eventBus` notification on 401 session expiration
 */

import axios from 'axios';
import {
  apiCircuitBreaker,
  CircuitOpenError,
} from '../core/resilience/CircuitBreaker';
import { AUDIT_CATEGORIES, logAudit } from '../core/audit/auditLogger';
import { APP_EVENTS, eventBus } from '../core/events/eventBus';
import { appStorage, STORAGE_KEYS } from '../core/storage/storageAdapter';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const check = apiCircuitBreaker.canExecute();
    if (!check.allowed) {
      logAudit({
        category: AUDIT_CATEGORIES.RESILIENCE,
        action: 'CIRCUIT_REQUEST_BLOCKED',
        status: 'warn',
        meta: { url: config.url, retryAfterMs: check.retryAfterMs },
      });
      return Promise.reject(new CircuitOpenError(check.retryAfterMs));
    }

    const token = appStorage.get(STORAGE_KEYS.TOKEN);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => {
    apiCircuitBreaker.recordSuccess();
    return response;
  },
  (error) => {
    if (error?.isCircuitOpen) {
      return Promise.reject(error);
    }

    const status = error.response?.status;
    const url = error.config?.url || '';

    if (!error.response || status >= 500) {
      const reason = error.response
        ? `HTTP ${status} on ${url}`
        : error.message || 'Network unreachable';
      const tripped = apiCircuitBreaker.recordFailure(reason);

      if (tripped) {
        logAudit({
          category: AUDIT_CATEGORIES.RESILIENCE,
          action: 'CIRCUIT_OPENED',
          status: 'error',
          meta: { reason },
        });
      }
    } else {
      apiCircuitBreaker.recordSuccess();
    }

    const isAuthAttempt =
      url.includes('/api/auth/login') || url.includes('/api/auth/register');

    if (status === 401 && !isAuthAttempt) {
      appStorage.remove(STORAGE_KEYS.TOKEN);
      logAudit({
        category: AUDIT_CATEGORIES.AUTH,
        action: 'SESSION_EXPIRED_401',
        status: 'warn',
        meta: { url },
      });
      eventBus.emit(APP_EVENTS.AUTH_UNAUTHORIZED);
    }

    return Promise.reject(error);
  }
);

export default api;
