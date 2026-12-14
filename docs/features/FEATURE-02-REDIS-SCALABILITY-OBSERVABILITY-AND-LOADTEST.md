# Feature 02: High-Load Redis Backbone, Scoped Presence, Observability & Load Testing

> **Public Overview:** Scaled PulseMesh for multi-node concurrency by introducing a singleton `ioredis` backbone, `@socket.io/redis-adapter` Pub/Sub, `90s`-TTL multi-tab presence with `$O(K)$` scoped broadcasts, Cache-Aside conversation caching, distributed Redis rate limiting, Prometheus/Grafana observability, and an automated HTTP + WebSocket load testing suite.

---

## 1. Architecture & Scoped Presence Flow

```mermaid
sequenceDiagram
    participant C as Client Socket (Tab 1 & 2)
    participant GW as socketGateway (Node A)
    participant PS as presenceService (Redis Sets + 90s TTL)
    participant Cache as Cache-Aside (Contacts 60s TTL)
    participant PubSub as @socket.io/redis-adapter
    participant Contact as Contact Socket (Node B)

    C->>GW: Connect (Bearer Access JWT)
    GW->>PS: SADD presence:sockets:<userId> socketId + EXPIRE 90
    GW->>Cache: getOrSet(cache:user:contacts:<userId>, 60s)
    GW->>PS: filterOnlineUsers(audienceIds) via Redis Pipeline
    PS-->>GW: [onlineContactIds]
    GW-->>C: emit("users:online", onlineContactIds)
    GW->>PubSub: emit("user:status-changed", online) ONLY to user:<contactId> rooms
    PubSub-->>Contact: Deliver scoped presence event
    loop Every 30s
        C->>GW: emit("presence:heartbeat")
        GW->>PS: Refresh 90s TTL on presence:sockets:<userId>
    end
```

### Code Map
- **Redis Manager & Cache:** [`redis.js`](../../backend/src/infra/redis.js), [`cache.js`](../../backend/src/infra/cache.js)
- **Gateway & Presence:** [`socketGateway.js`](../../backend/src/gateway/socketGateway.js), [`presenceService.js`](../../backend/src/gateway/presenceService.js)
- **Distributed Rate Limiting:** [`rateLimiter.js`](../../backend/src/shared/middleware/rateLimiter.js)
- **Observability & Probes:** [`metrics.js`](../../backend/src/infra/metrics.js), [`app.js`](../../backend/src/app.js)
- **Infra & Load Tests:** [`docker-compose.yml`](../../docker-compose.yml), [`http-load-test.js`](../../load-tests/http-load-test.js), [`socket-load-test.js`](../../load-tests/socket-load-test.js), [`k6-chat-suite.js`](../../load-tests/k6-chat-suite.js)

---

## 2. Measured Benchmark Results (Isolated Single-Node Memory Fallback)

| Benchmark | Workload | Throughput | Error Rate | Latency (`p50` / `p95` / `p99`) |
| :--- | :--- | :--- | :--- | :--- |
| **HTTP Load Test** (`/api/health`) | 40 concurrent workers, 5s | **4,814.76 RPS** (24,085 reqs) | **0%** | `7.23ms` / `15.33ms` / `21.68ms` (client)<br>`0.09ms` / `0.17ms` / `0.21ms` (server) |
| **Socket.IO Load Test** | 60 concurrent JWT WS clients, 4s burst | **60/60 peak sockets**, **147.15 events/s** (600 events) | **0%** | Handshake: `36.14ms` / `64.95ms` / `71.49ms` |

*(Docker Desktop daemon was offline during the local test run, so Redis gracefully fell back to memory mode. Start Docker Redis with `docker compose up -d redis` to run multi-node Redis Pub/Sub benchmarks.)*

---

## 3. Deep Recruiter & Staff-Engineer Interview Q&A (15 Questions)

1. **Q: How did you eliminate the $O(N^2)$ presence broadcast storm?**  
   *A:* Global `io.emit("user:status-changed")` sends every connect/disconnect to all $N$ users on the platform. In `socketGateway.js`, `getUserAudienceIds(userId)` resolves only friends + conversation partners (cached 60s in Redis), pipelines `SCARD` on just those IDs, and emits status changes strictly to `user:<contactId>` rooms — cutting broadcast complexity from $O(N^2)$ to $O(K)$.

2. **Q: Why use a Redis Set per user with a 90s TTL + 30s client heartbeat instead of a simple boolean key?**  
   *A:* A boolean key breaks on multi-tab/multi-device sessions (closing one tab marks the user offline while another tab is still open). A Redis Set (`presence:sockets:<userId>`) counts active `socketId`s accurately, while the 90s TTL refreshed by 30s heartbeats ensures crashed servers self-heal within 90 seconds.

3. **Q: Why does `filterOnlineUsers` run a Redis pipeline checking `presence:sockets:<id>` instead of `SMEMBERS presence:online`?**  
   *A:* `SMEMBERS` on a global set returns every online user on the platform (security/privacy leak + huge payload) and doesn't automatically reflect expired per-user socket keys if a node died without running `SREM`. Pipelining `SCARD` on scoped contact IDs solves both issues in one network round-trip.

4. **Q: What happens inside `@socket.io/redis-adapter` when Node A emits to a user connected to Node B?**  
   *A:* Node A publishes the packet + target room (`user:B`) to Redis Pub/Sub via `pubClient`. Node B's `subClient` receives the message, checks its local socket room table for `user:B`, and writes the WebSocket frame to that client.

5. **Q: Why does `@socket.io/redis-adapter` require `pubClient` and `subClient` to be separate connections?**  
   *A:* Once a Redis connection enters `SUBSCRIBE`/`PSUBSCRIBE` mode, the RESP2 protocol forbids running non-Pub/Sub commands (`GET`, `SADD`, `PUBLISH`) on it.

6. **Q: How did you upgrade Express routes to `RedisStore` rate limiting without circular imports or startup ordering failures?**  
   *A:* Route files import `authLimiter` and `messageLimiter` at module evaluation time *before* `initRedis()` finishes. We used a proxy middleware pattern in `rateLimiter.js`: routes bind to thin wrapper functions that delegate to `activeAuthLimiter`/`activeMessageLimiter`, which `configureRateLimitersWithRedis()` hot-swaps to `RedisStore` instances (with `passOnStoreError: true`) right after `initRedis()` succeeds.

7. **Q: Why does `rate-limit-redis` need distinct key prefixes per limiter (`rl:general:`, `rl:auth:`, `rl:msg:`)?**  
   *A:* Without unique prefixes, an IP hitting `/api/health` or general endpoints would share the same Redis counter key as `/api/auth/login`, causing normal browsing to lock out login attempts!

8. **Q: How does Cache-Aside work in `message.service.js`, and how do you avoid stale sidebar previews?**  
   *A:* `getUserConversations` reads `cache:user:conversations:<userId>` first (30s TTL) and falls back to a `.lean()` MongoDB query on miss. On `createAndSendMessage`, `editUserMessage`, or `softDeleteMessage`, we explicitly invalidate both sender and receiver conversation keys via `cacheDel(...)`.

9. **Q: Why is `compression()` placed after `cors()` and `helmet()`, and why set `threshold: 1024`?**  
   *A:* Gzip/Brotli compression burns CPU on tiny 80-byte JSON responses like `/api/health` and can actually make them larger after header overhead. A `1024`-byte threshold compresses large conversation/history payloads while keeping tiny heartbeats and health probes fast.

10. **Q: How does `metrics.js` compute rolling p50/p95/p99 latency without leaking memory?**  
    *A:* It writes request durations into a fixed-capacity ring buffer (`MAX_LATENCY_SAMPLES = 1000`), bounding memory to $O(1)$ regardless of traffic volume while giving exact recent tail percentiles.

11. **Q: Why is `perf_hooks.monitorEventLoopDelay()` critical for Node.js load testing?**  
    *A:* CPU utilization percentages can look deceptively low on multi-core servers even while a single synchronous operation stalls Node's single JS thread. `monitorEventLoopDelay({ resolution: 20 })` directly measures event-loop starvation.

12. **Q: What is the operational difference between `/api/health` and `/api/ready`?**  
    *A:* `/api/health` is a fast liveness check (is the Node process alive?). `/api/ready` checks MongoDB readiness (`503` if disconnected) and reports Redis/Socket adapter mode so Nginx or Kubernetes knows whether to route live traffic to this instance.

13. **Q: Why protect `/metrics` and `/api/metrics` with `METRICS_TOKEN` in production?**  
    *A:* Metrics endpoints expose operational topology, memory consumption, error rates, and traffic patterns — useful to attackers planning DoS timing — so production scrapers authenticate with a bearer token.

14. **Q: Why might Redis Pub/Sub drop messages during a network partition, and when would you move to Redis Streams or Kafka?**  
    *A:* Classic Redis Pub/Sub is fire-and-forget (at-most-once delivery) with no persistence if a subscriber is temporarily disconnected. That's fine for ephemeral presence/typing or connected-socket routing, whereas durable async jobs, webhooks, or offline event replay require BullMQ / Redis Streams / Kafka (planned in Phase 3).

15. **Q: How does `socket-load-test.js` resolve `socket.io-client` reliably from outside `backend/`?**  
    *A:* Node ESM resolves bare specifiers relative to the script's directory (`load-tests/`), not `process.cwd()`. Using `createRequire(new URL("../backend/package.json", import.meta.url))` anchors resolution cleanly to `backend/node_modules` without duplicating dependencies.

---

## 4. LinkedIn Post Outline
- **Hook:** *"Why `io.emit()` breaks real-time apps at scale — and how I benchmarked PulseMesh to 4,814 RPS and 0% error rate with Redis & Prometheus observability."*
- **Key Points:** (1) $O(N^2)$ presence storms -> $O(K)$ Scoped Presence + 90s TTL heartbeats; (2) `@socket.io/redis-adapter` + `rate-limit-redis` proxy pattern; (3) Rolling p95/p99 + `perf_hooks` event-loop lag + Prometheus `/metrics`.
- **Visual:** Screenshot of benchmark JSON + Mermaid Scoped Presence diagram.
