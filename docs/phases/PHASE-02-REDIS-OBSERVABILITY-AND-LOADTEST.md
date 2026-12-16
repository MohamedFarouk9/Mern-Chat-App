# Phase 2 Engineering Log — Modular Monolith, Redis Backbone, Observability & Load Testing

**Status:** Completed  
**Goal:** Refactor PulseMesh into a domain-isolated **Modular Monolith**, wire the **Redis 7** scaling backbone (`@socket.io/redis-adapter`, TTL presence, Cache-Aside, distributed rate limits), eliminate $O(N^2)$ presence broadcast storms via **Scoped Presence**, expose Prometheus/Grafana observability, and verify throughput with automated HTTP & WebSocket load tests.

---

## 1. Architectural Changes & Files Created/Modified

### Rebrand & Modular Monolith Refactor (`backend/src/`)
- **`backend/src/config/`**: `loadEnv.js`, `envConfig.js` (adds `REDIS_URL` validation), `constants.js` (`APP_NAME = "PulseMesh"`, `PRESENCE_HEARTBEAT`, `CONVERSATION_JOIN`, `CONVERSATION_LEAVE`).
- **`backend/src/infra/`**: `logger.js` (non-blocking `WriteStream`), `mongo.js` (pooling + `getMongoStatus()`), `redis.js` (`ioredis` singleton + Pub/Sub adapter cloning + memory fallback), `cache.js` (Cache-Aside `getOrSet`/`del`), `metrics.js` (`perf_hooks.monitorEventLoopDelay` + 1,000-sample rolling latency ring + Prometheus exposition), `email.js`, `upload.js`.
- **`backend/src/shared/`**: `middleware/` (`authMiddleware.js`, `corsMiddleware.js`, `errorHandler.js`, `rateLimiter.js` with `rate-limit-redis` proxy upgrade, `validator.js` Express 5 safe) and `utils/` (`hashUtil.js`, `tokenUtil.js`, `paginationHelper.js`, `validators.js`).
- **`backend/src/gateway/`**:
  - `presenceService.js`: Multi-tab Redis Sets (`presence:sockets:<userId>` with 90s TTL + `presence:online`) + memory fallback + pipelined `filterOnlineUsers`.
  - `socketGateway.js`: `@socket.io/redis-adapter`, **$O(K)$ Scoped Presence**, `presence:heartbeat`, `conversation:join`/`leave` rooms, `getSocketMetrics()`.
- **`backend/src/modules/`**: Isolated domain folders `auth/`, `users/`, `friends/`, `messaging/` (Cache-Aside `getUserConversations` + cache invalidation), `notifications/`.
- **`backend/src/app.js` & `backend/src/server.js`**: `createApp()` factory + `compression` + `/api/health`, `/api/ready`, `/api/metrics`, `/metrics` + graceful shutdown.

### Frontend, Infra & Load Tests
- **Frontend**: Rebranded `index.html`, `Login.jsx`, `Register.jsx`, `Chat.jsx`, `package.json`; added 30s `presence:heartbeat` emitter in [`SocketContext.jsx`](../../frontend/src/context/SocketContext.jsx).
- **Docker & Monitoring**: [`docker-compose.yml`](../../docker-compose.yml) (Redis 7 AOF, optional MongoDB, Prometheus, Grafana), [`prometheus.yml`](../../infra/monitoring/prometheus.yml), [`datasources/prometheus.yml`](../../infra/monitoring/grafana/provisioning/datasources/prometheus.yml).
- **Load Tests**: [`http-load-test.js`](../../load-tests/http-load-test.js), [`socket-load-test.js`](../../load-tests/socket-load-test.js), [`k6-chat-suite.js`](../../load-tests/k6-chat-suite.js).

---

## 2. Verification & Actual Measured Benchmark Outputs

### Syntax & Build Checks
- `node --check` across all files in `backend/src/`, `backend/server.js`, and `load-tests/` -> **ALL_SYNTAX_OK (exit 0)**.
- `frontend/` `npm run build` (`vite build`) -> **built in 2.71s (exit 0, zero warnings)**.

### Observability & Fallback Verification
- **Note on Local Docker Daemon:** `docker compose up -d redis` returned `open //./pipe/docker_engine: The system cannot find the file specified` because Docker Desktop is not currently running on the host. Consequently, the benchmark verified **single-node memory fallback mode** cleanly (`redis.mode: "memory-fallback"`, `socketio.adapter: "memory"`). Start Docker Desktop and run `docker compose up -d redis` to run with live Redis Pub/Sub.
- `GET /api/ready` -> `503 NOT_READY` (accurately reflecting disconnected MongoDB in isolated benchmark mode).
- `GET /metrics` -> `200 OK` returning Prometheus 0.0.4 text format containing `pulsemesh_http_requests_total`.

### HTTP Concurrency Load Test (`CONCURRENCY=40`, `DURATION_SEC=5`, `GET /api/health`)
```json
{
  "totalRequests": 24085,
  "rps": 4814.76,
  "successCount": 24085,
  "errorCount": 0,
  "errorRatePct": 0,
  "latencyMs": { "min": 2.37, "avg": 8.24, "p50": 7.23, "p95": 15.33, "p99": 21.68, "max": 78.67 }
}
```

### Socket.IO Concurrency Load Test (`CLIENTS=60`, `DURATION_SEC=4`, `EVENTS_PER_CLIENT=5`)
```json
{
  "requestedClients": 60,
  "peakConnected": 60,
  "connectErrors": 0,
  "errorRatePct": 0,
  "totalEventsEmitted": 600,
  "eventsPerSec": 147.15,
  "handshakeLatencyMs": { "min": 15.85, "avg": 43.45, "p50": 36.14, "p95": 64.95, "p99": 71.49, "max": 71.49 }
}
```

### Server Metrics Snapshot Post-Load (`GET /api/metrics`)
- `http.latencyMs` (last 1,000 samples): `avg: 0.11ms`, `p50: 0.09ms`, `p95: 0.17ms`, `p99: 0.21ms`
- `eventLoopLagMs` (`perf_hooks` 20ms resolution): `p50: 30.54ms`, `p95: 32.1ms`, `p99: 32.7ms`
- `socket`: `totalConnections: 60`, `totalEvents: 600`, `activeSockets: 0` (clean disconnect)
- `memoryBytes.rss`: `90,783,744` bytes (~86.6 MB)
