/**
 * Axios HTTP Transport Adapter
 *
 * Integrates:
 * 1. Automatic JWT Bearer attachment
 * 2. Client-side CircuitBreaker gating (trips ONLY on 5xx / network errors, never 4xx)
 * 3. Audit trail logging for resilience transitions
 * 4. Global 401 unauthorized session cleanup event
 */

import axios from 'axios';
import {
  apiCircuitBreaker,
  CircuitOpenError,
} from '../core/resilience/CircuitBreaker';
import { AUDIT_CATEGORIES, logAudit } from '../core/audit/auditLogger';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: gate via CircuitBreaker & attach JWT token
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

    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: update CircuitBreaker health & handle 401 expiration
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

    // Trip CircuitBreaker ONLY on 5xx server faults or network/timeout failures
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
      // 4xx responses prove the backend is reachable and healthy
      apiCircuitBreaker.recordSuccess();
    }

    const isAuthAttempt =
      url.includes('/api/auth/login') || url.includes('/api/auth/register');

    if (status === 401 && !isAuthAttempt) {
      localStorage.removeItem('token');
      logAudit({
        category: AUDIT_CATEGORIES.AUTH,
        action: 'SESSION_EXPIRED_401',
        status: 'warn',
        meta: { url },
      });
      window.dispatchEvent(new Event('auth:unauthorized'));
    }

    return Promise.reject(error);
  }
);

export default api;
