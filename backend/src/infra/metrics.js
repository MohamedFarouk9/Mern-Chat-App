// Production Observability & Prometheus Metrics Engine
// Measures rolling HTTP p50/p95/p99 latency via a bounded ring buffer and Node.js
// event-loop lag using perf_hooks.monitorEventLoopDelay without blocking the main thread.

import { monitorEventLoopDelay, performance } from "perf_hooks";

const MAX_LATENCY_SAMPLES = 1000;

/** @type {number[]} */
const latencyRing = [];
let latencyWriteIndex = 0;

let totalRequests = 0;
let inFlightRequests = 0;
const statusBuckets = {
  "2xx": 0,
  "3xx": 0,
  "4xx": 0,
  "5xx": 0,
};

const eventLoopHistogram = monitorEventLoopDelay({ resolution: 20 });
eventLoopHistogram.enable();

/**
 * Returns the instantaneous p95 Node.js event-loop delay in milliseconds.
 * Used by the Hot-Room Backpressure Engine for non-blocking O(1) load shedding decisions.
 *
 * @returns {number} p95 event-loop lag in milliseconds.
 */
export const getCurrentEventLoopLagMs = () => {
  return Number((eventLoopHistogram.percentile(95) / 1e6).toFixed(2));
};

/**
 * Records a single HTTP request duration into the bounded rolling ring buffer.
 *
 * @param {number} durationMs - Request duration in milliseconds.
 * @returns {void}
 */
function recordLatencySample(durationMs) {
  if (latencyRing.length < MAX_LATENCY_SAMPLES) {
    latencyRing.push(durationMs);
  } else {
    latencyRing[latencyWriteIndex] = durationMs;
    latencyWriteIndex = (latencyWriteIndex + 1) % MAX_LATENCY_SAMPLES;
  }
}

/**
 * Computes a percentile from a numeric sample array using nearest-rank interpolation.
 *
 * @param {number[]} sorted - Ascending sorted numeric values.
 * @param {number} percentile - Target percentile in [0, 100].
 * @returns {number} Percentile value rounded to 2 decimal places.
 */
function computePercentile(sorted, percentile) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1)
  );
  return Number(sorted[idx].toFixed(2));
}

/**
 * Express middleware that tracks in-flight counts, HTTP status classes,
 * and request completion latencies for `/api/metrics` and Prometheus `/metrics`.
 *
 * @param {import("express").Request} req - Express request object.
 * @param {import("express").Response} res - Express response object.
 * @param {import("express").NextFunction} next - Express next callback.
 * @returns {void}
 */
export const metricsMiddleware = (req, res, next) => {
  // Skip scraping endpoints themselves to keep application latency clean
  if (req.path === "/metrics" || req.path === "/api/metrics") {
    return next();
  }

  const start = performance.now();
  totalRequests += 1;
  inFlightRequests += 1;

  let finished = false;
  const finalize = () => {
    if (finished) return;
    finished = true;
    inFlightRequests = Math.max(0, inFlightRequests - 1);

    const durationMs = performance.now() - start;
    recordLatencySample(durationMs);

    const bucket = `${Math.floor(res.statusCode / 100)}xx`;
    if (bucket in statusBuckets) {
      statusBuckets[bucket] += 1;
    }
  };

  res.on("finish", finalize);
  res.on("close", finalize);
  next();
};

/**
 * Returns aggregated HTTP latency percentiles, status counters, event-loop delay,
 * and process memory metrics as structured JSON.
 *
 * @returns {{
 *   http: { totalRequests: number, inFlight: number, statusBuckets: Record<string, number>, sampleCount: number, latencyMs: { avg: number, p50: number, p95: number, p99: number, max: number } },
 *   eventLoopLagMs: { p50: number, p95: number, p99: number, max: number },
 *   memoryBytes: NodeJS.MemoryUsage,
 *   uptimeSeconds: number
 * }}
 */
export const getHttpMetrics = () => {
  const sorted = [...latencyRing].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const avg = sorted.length > 0 ? Number((sum / sorted.length).toFixed(2)) : 0;

  // perf_hooks reports nanoseconds; divide by 1e6 for milliseconds
  const nsToMs = (ns) => Number((ns / 1e6).toFixed(2));

  return {
    http: {
      totalRequests,
      inFlight: inFlightRequests,
      statusBuckets: { ...statusBuckets },
      sampleCount: sorted.length,
      latencyMs: {
        avg,
        p50: computePercentile(sorted, 50),
        p95: computePercentile(sorted, 95),
        p99: computePercentile(sorted, 99),
        max: sorted.length > 0 ? Number(sorted[sorted.length - 1].toFixed(2)) : 0,
      },
    },
    eventLoopLagMs: {
      p50: nsToMs(eventLoopHistogram.percentile(50)),
      p95: nsToMs(eventLoopHistogram.percentile(95)),
      p99: nsToMs(eventLoopHistogram.percentile(99)),
      max: nsToMs(eventLoopHistogram.max),
    },
    memoryBytes: process.memoryUsage(),
    uptimeSeconds: Number(process.uptime().toFixed(2)),
  };
};

/**
 * Renders metrics in Prometheus text exposition format (version 0.0.4)
 * so Prometheus can scrape `/metrics` directly without extra dependencies.
 *
 * @param {object} context - Runtime subsystem metrics.
 * @param {{ activeSockets: number, totalConnections: number, totalEvents: number, adapterMode: string }} context.socketMetrics
 * @param {number} context.onlineUsersCount - Active online users from PresenceService.
 * @param {boolean} context.redisReady - Whether Redis is connected.
 * @param {boolean} context.mongoConnected - Whether MongoDB is connected.
 * @param {Record<string, any>} [context.backpressureMetrics] - Hot-Room Backpressure counters.
 * @param {Record<string, any>} [context.queueMetrics] - BullMQ / Async Queue counters.
 * @param {Record<string, any>} [context.mediaMetrics] - LiveKit SFU room/participant counters.
 * @param {Record<string, any>} [context.forumMetrics] - Forum ZSET feed counters.
 * @param {Record<string, any>} [context.widgetMetrics] - Embeddable widget counters.
 * @param {boolean} [context.nodeDraining=false] - Whether this node is gracefully draining before shutdown.
 * @returns {string} Prometheus plain-text metrics payload.
 */
export const renderPrometheusMetrics = ({
  socketMetrics,
  onlineUsersCount,
  redisReady,
  mongoConnected,
  backpressureMetrics,
  queueMetrics,
  mediaMetrics,
  forumMetrics,
  widgetMetrics,
  nodeDraining = false,
}) => {
  const snapshot = getHttpMetrics();
  const tierCode =
    backpressureMetrics?.loadTier === "CRITICAL"
      ? 2
      : backpressureMetrics?.loadTier === "ELEVATED"
        ? 1
        : 0;

  const lines = [
    "# HELP pulsemesh_http_requests_total Total HTTP requests processed",
    "# TYPE pulsemesh_http_requests_total counter",
    `pulsemesh_http_requests_total ${snapshot.http.totalRequests}`,
    ...Object.entries(snapshot.http.statusBuckets).map(
      ([cls, count]) => `pulsemesh_http_responses_total{status_class="${cls}"} ${count}`
    ),
    "# HELP pulsemesh_http_in_flight Current in-flight HTTP requests",
    "# TYPE pulsemesh_http_in_flight gauge",
    `pulsemesh_http_in_flight ${snapshot.http.inFlight}`,
    "# HELP pulsemesh_http_request_duration_ms Rolling HTTP request latency percentiles in ms",
    "# TYPE pulsemesh_http_request_duration_ms gauge",
    `pulsemesh_http_request_duration_ms{quantile="0.5"} ${snapshot.http.latencyMs.p50}`,
    `pulsemesh_http_request_duration_ms{quantile="0.95"} ${snapshot.http.latencyMs.p95}`,
    `pulsemesh_http_request_duration_ms{quantile="0.99"} ${snapshot.http.latencyMs.p99}`,
    "# HELP pulsemesh_event_loop_lag_ms Node.js event loop delay percentiles in ms",
    "# TYPE pulsemesh_event_loop_lag_ms gauge",
    `pulsemesh_event_loop_lag_ms{quantile="0.5"} ${snapshot.eventLoopLagMs.p50}`,
    `pulsemesh_event_loop_lag_ms{quantile="0.95"} ${snapshot.eventLoopLagMs.p95}`,
    `pulsemesh_event_loop_lag_ms{quantile="0.99"} ${snapshot.eventLoopLagMs.p99}`,
    "# HELP pulsemesh_active_sockets Current active Socket.IO connections",
    "# TYPE pulsemesh_active_sockets gauge",
    `pulsemesh_active_sockets ${socketMetrics.activeSockets}`,
    "# HELP pulsemesh_socket_events_total Total Socket.IO events handled",
    "# TYPE pulsemesh_socket_events_total counter",
    `pulsemesh_socket_events_total ${socketMetrics.totalEvents}`,
    "# HELP pulsemesh_online_users Online users tracked by PresenceService",
    "# TYPE pulsemesh_online_users gauge",
    `pulsemesh_online_users ${onlineUsersCount}`,
    "# HELP pulsemesh_memory_rss_bytes Process resident set size in bytes",
    "# TYPE pulsemesh_memory_rss_bytes gauge",
    `pulsemesh_memory_rss_bytes ${snapshot.memoryBytes.rss}`,
    "# HELP pulsemesh_memory_heap_used_bytes Process V8 heap used in bytes",
    "# TYPE pulsemesh_memory_heap_used_bytes gauge",
    `pulsemesh_memory_heap_used_bytes ${snapshot.memoryBytes.heapUsed}`,
    "# HELP pulsemesh_dependency_up Dependency health (1 = up, 0 = down)",
    "# TYPE pulsemesh_dependency_up gauge",
    `pulsemesh_dependency_up{dependency="mongodb"} ${mongoConnected ? 1 : 0}`,
    `pulsemesh_dependency_up{dependency="redis"} ${redisReady ? 1 : 0}`,
    "# HELP pulsemesh_backpressure_load_tier Current load shedding tier (0=NORMAL,1=ELEVATED,2=CRITICAL)",
    "# TYPE pulsemesh_backpressure_load_tier gauge",
    `pulsemesh_backpressure_load_tier ${tierCode}`,
    "# HELP pulsemesh_backpressure_coalesced_batches_total Coalesced 100ms hot-room frame batches flushed",
    "# TYPE pulsemesh_backpressure_coalesced_batches_total counter",
    `pulsemesh_backpressure_coalesced_batches_total ${backpressureMetrics?.batchesFlushed || 0}`,
    "# HELP pulsemesh_backpressure_events_saved_total Individual Socket.IO broadcasts eliminated by batching",
    "# TYPE pulsemesh_backpressure_events_saved_total counter",
    `pulsemesh_backpressure_events_saved_total ${backpressureMetrics?.eventsSaved || 0}`,
    "# HELP pulsemesh_backpressure_shed_total Low-priority events shed during event-loop pressure",
    "# TYPE pulsemesh_backpressure_shed_total counter",
    `pulsemesh_backpressure_shed_total{priority="ephemeral"} ${backpressureMetrics?.shedEphemeral || 0}`,
    `pulsemesh_backpressure_shed_total{priority="low"} ${backpressureMetrics?.shedLow || 0}`,
    "# HELP pulsemesh_queue_jobs_total Background async queue job counters",
    "# TYPE pulsemesh_queue_jobs_total counter",
    `pulsemesh_queue_jobs_total{status="enqueued"} ${queueMetrics?.enqueued || 0}`,
    `pulsemesh_queue_jobs_total{status="completed"} ${queueMetrics?.completed || 0}`,
    `pulsemesh_queue_jobs_total{status="failed"} ${queueMetrics?.failed || 0}`,
    "# HELP pulsemesh_queue_dlq_size Dead-Letter Queue size of exhausted background jobs",
    "# TYPE pulsemesh_queue_dlq_size gauge",
    `pulsemesh_queue_dlq_size ${queueMetrics?.dlqSize || 0}`,
    "# HELP pulsemesh_media_active_rooms Active LiveKit Voice/Video/Stage rooms",
    "# TYPE pulsemesh_media_active_rooms gauge",
    `pulsemesh_media_active_rooms ${mediaMetrics?.activeRooms || 0}`,
    "# HELP pulsemesh_media_active_participants Active participants connected across LiveKit rooms",
    "# TYPE pulsemesh_media_active_participants gauge",
    `pulsemesh_media_active_participants ${mediaMetrics?.activeParticipants || 0}`,
    "# HELP pulsemesh_media_tokens_minted_total Total RBAC-scoped LiveKit room tokens issued",
    "# TYPE pulsemesh_media_tokens_minted_total counter",
    `pulsemesh_media_tokens_minted_total ${mediaMetrics?.tokensMinted || 0}`,
    "# HELP pulsemesh_media_webhooks_total Total LiveKit SFU webhooks verified and processed",
    "# TYPE pulsemesh_media_webhooks_total counter",
    `pulsemesh_media_webhooks_total ${mediaMetrics?.webhooksProcessed || 0}`,
    "# HELP pulsemesh_forum_posts_total Total forum thread posts created",
    "# TYPE pulsemesh_forum_posts_total counter",
    `pulsemesh_forum_posts_total ${forumMetrics?.postsCreated || 0}`,
    "# HELP pulsemesh_forum_zset_hits_total Total Redis/memory ZSET sorted ranking lookups",
    "# TYPE pulsemesh_forum_zset_hits_total counter",
    `pulsemesh_forum_zset_hits_total ${forumMetrics?.zsetHits || 0}`,
    "# HELP pulsemesh_widget_sdk_loads_total Total external pulsemesh-widget.js SDK script loads",
    "# TYPE pulsemesh_widget_sdk_loads_total counter",
    `pulsemesh_widget_sdk_loads_total ${widgetMetrics?.sdkLoads || 0}`,
    "# HELP pulsemesh_widget_messages_total Total messages posted via embeddable widget",
    "# TYPE pulsemesh_widget_messages_total counter",
    `pulsemesh_widget_messages_total ${widgetMetrics?.widgetMessagesSent || 0}`,
    "# HELP pulsemesh_node_draining Whether this node is gracefully draining before shutdown (1=draining, 0=active)",
    "# TYPE pulsemesh_node_draining gauge",
    `pulsemesh_node_draining ${nodeDraining ? 1 : 0}`,
  ];

  return lines.join("\n") + "\n";
};

/**
 * Disables the event-loop delay monitor cleanly during server shutdown.
 *
 * @returns {void}
 */
export const stopMetricsMonitor = () => {
  eventLoopHistogram.disable();
};
