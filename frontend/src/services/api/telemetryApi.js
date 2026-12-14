/**
 * Telemetry & Readiness API Repository
 * Queries backend `/api/ready` and `/api/metrics` for the live Diagnostics Drawer.
 */

import api from '../../api/axios';

/**
 * Fetches dependency readiness (`/api/ready`). Returns payload even on 503 so
 * diagnostics can display exact MongoDB/Redis state.
 *
 * @returns {Promise<object>}
 */
export const getReadyStatus = async () => {
  const res = await api.get('/api/ready', {
    validateStatus: (status) => status === 200 || status === 503,
  });
  return res.data;
};

/**
 * Fetches rolling HTTP p50/p95/p99 latency, event-loop lag, socket, and memory metrics.
 * @returns {Promise<object>}
 */
export const getServerMetrics = async () => {
  const { data } = await api.get('/api/metrics');
  return data;
};
