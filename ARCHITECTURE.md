# PulseMesh — Enterprise System Architecture

> **Architecture Style:** Domain-Isolated **Modular Monolith** (`backend/src/modules/*`) engineered for horizontal stateless scaling behind Nginx + Redis 7 + LiveKit WebRTC SFU.

---

## 1. High-Level Topology

```mermaid
flowchart TB
    subgraph Clients["Clients & Load Lab"]
        SPA["React 19 Web Client\n(Virtualization + CircuitBreaker + LiveKit SDK)"]
        Embed["3rd-Party Sites\n(pulsemesh-widget.js -> /embed iframe)"]
        Chaos["Chaos & Load Harnesses\n(k6 / Node HTTP & WS / chaos-failover-test.js)"]
    end

    subgraph Edge["Edge Load Balancer & Observability"]
        Nginx["Nginx Reverse Proxy (:8080)\nip_hash + WebSocket Upgrade + proxy_next_upstream"]
        Prom["Prometheus (:9090)\nScrapes /metrics every 5s"]
        Graf["Grafana (:3001)\nCluster Latency, Event-Loop Lag & Media Dashboards"]
    end

    subgraph Cluster["Stateless PulseMesh Node.js 24 Cluster"]
        API1["api-1 (Express 5 + Socket.IO)\nX-PulseMesh-Instance: api-1"]
        API2["api-2 (Express 5 + Socket.IO)\nX-PulseMesh-Instance: api-2"]
        Bull["BullMQ Workers & DLQ\n(Verification & Reset Emails)"]
    end

    subgraph StateMedia["Distributed State, Persistence & Media SFU"]
        Redis[("Redis 7\nPub/Sub Adapter | 90s TTL Presence | Cache-Aside\nDistributed Rate Limit | ZSET Feeds | BullMQ")]
        Mongo[("MongoDB 7\nUsers | Guilds | Channels | ForumPosts\nMessages (partial unique clientMessageId + seq)")]
        LiveKit["Self-Hosted LiveKit SFU\nSimulcast WebRTC Audio/Video/1080p60 + TURN/UDP"]
        Cloudinary["Cloudinary Media Storage"]
    end

    SPA & Embed & Chaos --> Nginx
    Nginx --> API1 & API2
    SPA -.->|"WebRTC SRTP Media"| LiveKit
    Prom --> API1 & API2
    Graf --> Prom
    API1 & API2 <--> Redis
    API1 & API2 <--> Mongo
    API1 & API2 -->|"Mint JWTs / Verify SHA-256 Webhooks"| LiveKit
    API1 & API2 --> Cloudinary
    Bull <--> Redis
```

---

## 2. Modular Monolith Dependency Rules

```text
backend/src/
├── config/      # Env boot (loadEnv.js first-line ESM), Joi envConfig validation, constants
├── infra/       # Singletons & infrastructure adapters: mongo, redis, cache, metrics, logger, queue, idempotency
├── shared/      # Cross-cutting middleware (JWT auth, validator -> req.validatedQuery, CORS, rateLimiter, errorHandler)
├── gateway/     # socketGateway.js (JWT + Widget guest sandbox), presenceService.js (O(K)), backpressureEngine.js
└── modules/     # Self-contained vertical domain slices (model + service + controller + routes)
    ├── auth/
    ├── users/
    ├── friends/
    ├── messaging/
    ├── notifications/
    ├── guilds/      # Guilds, channels, bitfield BigInt RBAC, channel permission overrides
    ├── media/       # LiveKit token minter, room roster state, webhook SHA-256 handler
    ├── forum/       # Forum threads, comments, Redis ZSET hot/latest hybrid ranking
    └── widget/      # Cross-origin SDK generator & sandboxed guest channel API
```

**Enforced Invariants:**
1. **Thin Controllers / Fat Services:** `*.controller.js` parses validated inputs and formats HTTP responses; business logic, transactions, and cache invalidation live in `*.service.js`.
2. **Services Never Touch `req`/`res`:** Domain services accept typed primitives/objects, making them reusable from HTTP routes, Socket listeners, and BullMQ jobs alike.
3. **Graceful In-Memory Degradation:** Every Redis-backed subsystem (`cache.js`, `presenceService.js`, `rateLimiter.js`, `queue.js`, `forumFeedCache.js`, `mediaRoomState.js`, `@socket.io/redis-adapter`) detects `REDIS_DISABLED=true` or offline Redis and degrades to a contract-identical in-memory adapter (`LSP`).

---

## 3. Core Engineering Pipelines

### 3.1 Zero-Drop Messaging & Hot-Room Backpressure
- **Idempotent Writes:** Every message carries a client-generated `clientMessageId`. MongoDB enforces `{ conversationId: 1, clientMessageId: 1 }` / `{ channelId: 1, clientMessageId: 1 }` partial unique indexes + Redis/memory idempotency cache so retries after network blips never duplicate messages.
- **Sequence Delta Sync:** Each conversation/channel maintains an atomic `seq` counter (`$inc`). Reconnecting clients call `GET /sync?afterSeq=<lastSeq>` to fetch exact missing deltas without re-downloading full history.
- **100ms Coalescing Frame Batching (`RoomCoalescer`):** Under live-stream bursts, per-room events buffer inside 100ms windows and flush as a single `channel:message-batch` frame, preserving event-loop headroom.
- **Event-Loop Load Shedding:** `perf_hooks.monitorEventLoopDelay` classifies the process into `NORMAL` (< 40ms), `ELEVATED` (40–100ms), or `CRITICAL` (> 100ms) and drops `ephemeral` (typing indicators) before `low` before `critical` messages.

### 3.2 Scoped Presence ($O(K)$ vs $O(N^2)$)
- Connections register into Redis Sets `presence:user:<userId>` with a `90s` TTL refreshed by 30s frontend heartbeats. Multi-tab disconnects only emit `offline` when `SCARD === 0`.
- Status updates fan out **only** to the user's $K$ contacts (`io.to("user:<contactId>")`), eliminating global `io.emit()` broadcast storms.

### 3.3 Self-Hosted LiveKit WebRTC SFU & Bitfield RBAC
- Discord-style 64-bit `BigInt` permission masks (`VIEW_CHANNEL`, `SEND_MESSAGES`, `SPEAK`, `STREAM`, `MANAGE_CHANNELS`, `ADMINISTRATOR`) evaluate Role Unions + Channel Overrides before minting short-lived LiveKit Room JWTs (`canPublish`, `canSubscribe`, `canPublishSources`).
- `/api/media/webhook` captures raw body bytes in Express `verify` hook to check `Authorization` SHA-256 HMAC signatures cleanly (`application/webhook+json`), syncing live speaker/participant rosters into Redis and Socket.IO.

### 3.4 Redis `ZSET` Forum Ranking & Sandboxed Widget SDK
- Guild Forums maintain two sorted indices per channel (`forum:hot:<channelId>` and `forum:latest:<channelId>`), combining logarithmic engagement gravity with recency in $O(\log N)$ time.
- External websites embed `<script src=".../api/widget/sdk.js" data-widget-key="...">`, opening an isolated `/embed` iframe communicating via an origin-verified `postMessage` bridge (`widgetBridge.js`) and guest Socket.IO connections locked solely to `widget:<key>`.

### 3.5 Multi-Node Failover & Chaos Resilience
- Nginx pins Socket.IO connections with `ip_hash` so HTTP polling and WebSocket upgrades hit the same node, while `proxy_next_upstream` shifts HTTP traffic transparently across healthy instances on `502`/`503`/`504`.
- On `SIGINT`/`SIGTERM`, `server.js` sets `setServerDraining(true)` -> `/api/ready` immediately returns `503 DRAINING` and `pulsemesh_node_draining 1` prior to draining active connections.

---

## 4. Prometheus Observability Metrics Catalog

| Metric Name | Type | Description |
| :--- | :--- | :--- |
| `pulsemesh_http_requests_total` / `pulsemesh_http_request_duration_ms` | Counter / Summary | Rolling HTTP throughput and p50/p95/p99 latencies |
| `pulsemesh_event_loop_lag_ms` | Summary | Node.js `perf_hooks` p50/p95/p99 event-loop delay |
| `pulsemesh_active_sockets` / `pulsemesh_online_users` | Gauge | Active WebSocket connections and unique online users |
| `pulsemesh_backpressure_load_tier` / `pulsemesh_backpressure_coalesced_batches_total` | Gauge / Counter | Load-shedding tier (`0/1/2`) and coalesced batch count |
| `pulsemesh_queue_jobs_total` / `pulsemesh_queue_dlq_size` | Counter / Gauge | BullMQ background job states and Dead-Letter Queue depth |
| `pulsemesh_media_active_rooms` / `pulsemesh_media_tokens_minted_total` | Gauge / Counter | LiveKit SFU room counts and issued RBAC media JWTs |
| `pulsemesh_forum_posts_total` / `pulsemesh_forum_zset_hits_total` | Counter | Forum posts indexed and `ZSET` sorted queries served |
| `pulsemesh_widget_sdk_loads_total` / `pulsemesh_widget_messages_total` | Counter | Embedded widget script loads and guest messages |
| `pulsemesh_node_draining` | Gauge | `1` while instance is draining during graceful shutdown |
