# PulseMesh — Master Engineering Roadmap

> **Mission:** Build **PulseMesh**, an enterprise-grade, Discord-style real-time communication and live-streaming platform engineered for **high concurrency, zero-drop reliability, full observability, and horizontal scalability** — built on a clean **Modular Monolith** architecture.

---

## Target Enterprise Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients & Load Generators"]
        Web["React 19 Web App (Desktop / Mobile / Embed)"]
        Load["Node Load Harness & Grafana k6"]
    end

    subgraph Edge["Edge & Observability"]
        LB["Nginx Load Balancer (Sticky WS + TLS — Phase 7)"]
        Prom["Prometheus + Grafana (Metrics & Alerts)"]
    end

    subgraph AppCluster["Stateless Node.js Modular Monolith Cluster"]
        API1["PulseMesh Node 1 (Express 5 + Socket.IO)"]
        API2["PulseMesh Node 2 (Express 5 + Socket.IO)"]
        Worker["BullMQ Async Workers (Phase 3)"]
    end

    subgraph Backbone["Distributed State, Media & Storage"]
        Redis[("Redis 7: Pub/Sub Adapter, TTL Presence, Cache, Rate Limits, Queues")]
        Mongo[("MongoDB: Users, Guilds, Channels, Messages, Seq Counters")]
        LiveKit["Self-Hosted LiveKit WebRTC SFU (Voice / Video / Screen Share / Live Stage — Phase 4)"]
        Cloud["Cloudinary / Object Storage"]
    end

    Web & Load --> LB
    LB --> API1 & API2
    Prom -->|"Scrape /metrics"| API1 & API2
    Web -.->|"WebRTC SRTP Media (UDP / TURN)"| LiveKit
    API1 & API2 <--> Redis
    API1 & API2 <--> Mongo
    API1 & API2 -->|"Mint Room JWTs & Receive Webhooks"| LiveKit
    API1 & API2 --> Cloud
    Worker <--> Redis
    Worker --> Mongo
```

---

## Technology Stack & Senior Portfolio Matrix

| Layer | Technology | Engineering Purpose in PulseMesh | Phase |
| :--- | :--- | :--- | :--- |
| **Architecture** | Modular Monolith (`backend/src/`) | Domain-isolated modules (`auth`, `users`, `friends`, `messaging`, `notifications`, `guilds`, `media`) ready for microservice extraction | Phase 2 |
| **API & Runtime** | Node.js 24 + Express 5 | Non-blocking I/O, Joi validation, Helmet, Compression, rolling p50/p95/p99 latency tracking, graceful shutdown | Phase 1–2 |
| **Real-Time Bus** | Socket.IO 4 + `@socket.io/redis-adapter` | Cross-node WebSocket routing via Redis Pub/Sub + `O(K)` Scoped Presence + TTL heartbeats | Phase 2 |
| **In-Memory Store** | Redis 7 (`ioredis`) | Multi-tab presence sets (`90s` TTL), Cache-Aside conversations/contacts, `rate-limit-redis` distributed limits | Phase 2 |
| **Observability** | Prometheus (`/metrics`) + Grafana + `perf_hooks` | Live HTTP percentiles, Node event-loop lag monitor, socket gauges, dependency readiness (`/api/ready`) | Phase 2 |
| **Load & Chaos Lab** | Custom Node Harness + Grafana k6 | Automated RPS & WebSocket concurrency benchmarks with p95/p99 SLO gates & node-kill failover tests | Phase 2 & 7 |
| **Reliability & Queues** | Delta Sync (`seq`) + Idempotency + Hot-Room Batching + **BullMQ** | Zero duplicate/lost messages on reconnect, 100ms frame coalescing under bursts, async worker retries | Phase 3 |
| **Discord Domain** | Guilds, Channels, Bitfield RBAC, Invites | Multi-channel servers (`text`, `voice`, `stage`, `forum`), `BigInt` 53-bit permission masks & channel overrides | Phase 3 |
| **Live Media** | **WebRTC + Self-Hosted LiveKit SFU** | Mesh-free SFU audio/video calls, 1080p60 screen sharing, Simulcast, Go-Live Stage streaming | Phase 4 |
| **Frontend UI** | React 19 + Tailwind CSS v4 + Zustand | Discord 3-pane layout, message virtualization (10k+ msgs), LiveKit Stage UI, drag-drop uploads | Phase 5 |
| **Bonus Extensions** | Forum/Feed Channel (`ZSET` Fan-out) & Embeddable Widget SDK | Optional community feed channel + drop-in `<script>` / iframe widget for external websites | Phase 6 |

---

## Phase Roadmap & Progress

### Phase 1 — Core Hardening, Security & Service Layer (`[x] COMPLETED`)
> Log: [PHASE-01-CORE-HARDENING.md](./docs/phases/PHASE-01-CORE-HARDENING.md) | Feature Q&A: [FEATURE-01](./docs/features/FEATURE-01-CORE-SECURITY-AND-MODULAR-ARCHITECTURE.md)
- [x] Fix ESM env loading (`loadEnv.js`), lazy env readers, and non-blocking `WriteStream` logger
- [x] Fix fatal `Conversation` multikey unique index bug using deterministic `directKey` + partial unique index
- [x] Enforce strict JWT `type` verification (`access` / `verification` / `reset`) + `passwordChangedAt` invalidation
- [x] Harden Express 5 stack (`helmet`, unified CORS, `express-rate-limit` v8 IPv6-safe limiters, `req.validatedQuery`)
- [x] Extract service layer, verify Google OAuth tokens, fix IDOR/block checks, and repair Tailwind v4 + Socket typing/receiver bugs

### Phase 2 — Modular Monolith, Redis Backbone, Observability & Load Testing (`[x] COMPLETED`)
> Log: [PHASE-02-REDIS-OBSERVABILITY-AND-LOADTEST.md](./docs/phases/PHASE-02-REDIS-OBSERVABILITY-AND-LOADTEST.md) | Feature Q&A: [FEATURE-02](./docs/features/FEATURE-02-REDIS-SCALABILITY-OBSERVABILITY-AND-LOADTEST.md)
- [x] Rebrand to **PulseMesh** and refactor backend into `backend/src/` Modular Monolith (`config`, `infra`, `shared`, `gateway`, `modules`)
- [x] Docker Compose infrastructure (`redis:7-alpine`, optional `mongo:7`, `prometheus`, `grafana`)
- [x] Singleton Redis manager (`ioredis`) + graceful single-node memory fallback + `compression`
- [x] Distributed Presence (`90s` TTL Redis Sets + 30s frontend heartbeat) + **`O(K)` Scoped Presence** (kills $O(N^2)$ broadcast storms)
- [x] Socket.IO `@socket.io/redis-adapter` + Cache-Aside conversations/contacts + `rate-limit-redis` distributed stores
- [x] Observability: `perf_hooks` event-loop lag + rolling HTTP p50/p95/p99 + `/api/ready`, `/api/metrics`, Prometheus `/metrics`
- [x] Load Testing Suite (`load-tests/http-load-test.js`, `socket-load-test.js`, `k6-chat-suite.js`) + 5 Quick Guides + Feature Interview Q&As

### Phase 5 — Complete Enterprise Discord-Style React 19 Frontend (`[x] COMPLETED — 100%`)
> Logs: [PHASE-05A](./docs/phases/PHASE-05A-ENTERPRISE-FRONTEND.md) | [PHASE-05B](./docs/phases/PHASE-05B-FRONTEND-SOLID-REFACTOR-AND-DISCORD-WORKSPACE.md) | [PHASE-05C](./docs/phases/PHASE-05C-FRONTEND-COMPLETION-AND-POLISH.md)
> Feature Q&A: [FEATURE-03](./docs/features/FEATURE-03-ENTERPRISE-FRONTEND-SOLID-AND-RESILIENCE.md)
> Guides: [SOLID & Design Patterns](./docs/guides/06-SOLID-DESIGN-PATTERNS-AND-RESILIENCE.md) | [React 19 High-Performance Architecture](./docs/guides/07-REACT-19-HIGH-PERFORMANCE-ARCHITECTURE.md)
- [x] **Core Resilience & Patterns**: Client **Circuit Breaker** (`CLOSED`/`OPEN`/`HALF_OPEN`), `OfflineOutbox` FIFO queue, `eventBus` Mediator, `storageAdapter`, `auditLogger` (200-entry ring buffer), Strategy message registry (`messageRenderStrategy.js`), `ErrorBoundary`, `useNetworkStatus` banner
- [x] **Performance & SRP/DRY Refactor**: `@tanstack/react-virtual` message virtualization, `@tanstack/react-query` caching, `useShallow` selectors, `React.lazy` route/drawer splitting, `AuthCardLayout`/`PasswordField`/`UserAvatar` primitives, decomposed hooks (`useMessageComposer`, `useMessageActions`, `useFriendsQueries`)
- [x] **Complete Discord Workspace & Polish**: `WorkspaceRail`, unified `UserVoiceDock`, `Sidebar`, virtualized `MessageList` + compact density toggle, `MessageBubble`, `FriendsHub`, `ContactInfoDrawer` (with Block/Unblock), `NotificationsDrawer`, tabbed `ProfileModal`, `NewChatModal`, `CreateGuildModal` (Create Server / Invite Code), `GuildChannelSidebar` + `GuildChannelView` (member roster, search, emoji), interactive `LiveMediaStage` + `LiveStagePreviewModal` (`getUserMedia`/`getDisplayMedia`/`enumerateDevices`), `Ctrl+K` `CommandPalette`, `Ctrl+/` `KeyboardShortcutsModal`, `Ctrl+Shift+D` `DiagnosticsDrawer`, `NotFound` (`404`), and automated Node ESM unit tests (`npm test`)

### Phase 3 — Discord Domain, Zero-Drop Delta Sync, Hot-Room Backpressure & BullMQ (`[x] COMPLETED`)
> Log: [PHASE-03-DISCORD-RBAC-DELTASYNC-BACKPRESSURE-BULLMQ.md](./docs/phases/PHASE-03-DISCORD-RBAC-DELTASYNC-BACKPRESSURE-BULLMQ.md) | Feature Q&A: [FEATURE-04](./docs/features/FEATURE-04-ZERO-DROP-SYNC-BACKPRESSURE-RBAC-AND-BULLMQ.md)
> Guides: [Delta Sync & Backpressure](./docs/guides/09-DELTA-SYNC-IDEMPOTENCY-AND-BACKPRESSURE.md) | [Bitfield RBAC & BullMQ](./docs/guides/10-BITFIELD-RBAC-AND-BULLMQ-WORKERS.md)
- [x] **Zero-Drop Messaging Protocol**: `clientMessageId` Idempotency Keys (`infra/idempotency.js` + Mongo partial unique index) + atomic `seq` counters + `GET /sync?afterSeq=` delta recovery
- [x] **Hot-Room Backpressure Engine**: 100ms WebSocket frame coalescing (`RoomCoalescer` emitting `channel:message-batch`) + Event-Loop Load Shedding (`NORMAL`/`ELEVATED`/`CRITICAL`, dropping `ephemeral`/`low` before `critical`)
- [x] **Guilds & Channels Module**: `modules/guilds/` (Servers, Text/Forum/Voice/Stage channels, atomic invite codes, member rosters, hybrid frontend adapter wiring)
- [x] **Bitfield RBAC Engine**: Discord-style `BigInt` permission flags (`VIEW_CHANNEL`, `SEND_MESSAGES`, `SPEAK`, `STREAM`, `MANAGE_CHANNELS`, `ADMINISTRATOR`) with role unions + `@everyone`/role channel overrides
- [x] **BullMQ Async Workers**: Offload verification & password-reset emails via `bullmq` (plus non-blocking in-memory fallback) with exponential backoff retries & Dead-Letter Queue (DLQ)

### Phase 4 — Real-Time Voice, Video, Screen Share & Go-Live Stage (WebRTC + LiveKit SFU) (`[x] COMPLETED`)
> Log: [PHASE-04-WEBRTC-LIVEKIT-SFU-AND-LIVE-STAGE.md](./docs/phases/PHASE-04-WEBRTC-LIVEKIT-SFU-AND-LIVE-STAGE.md) | Feature Q&A: [FEATURE-05](./docs/features/FEATURE-05-WEBRTC-LIVEKIT-SFU-VOICE-VIDEO-AND-STAGE.md)
> Guide: [LiveKit SFU, Tokens, Webhooks & Simulcast](./docs/guides/11-LIVEKIT-SFU-TOKENS-WEBHOOKS-AND-SIMULCAST.md)
- [x] Self-hosted **LiveKit SFU** + embedded TURN/STUN config in [`docker-compose.yml`](./docker-compose.yml) & [`infra/livekit/livekit.yaml`](./infra/livekit/livekit.yaml) wired to PulseMesh Redis
- [x] `modules/media/`: RBAC-scoped LiveKit Room JWT minter (`canPublish`, `canSubscribe`, `canPublishSources`), Redis room rosters, and Stage Raise-Hand + Speaker Promotion workflows
- [x] Signed LiveKit Webhook endpoint (`/api/media/webhook` with raw SHA-256 verification) syncing live rosters & Prometheus `pulsemesh_media_*` metrics
- [x] Frontend `livekit-client` Simulcast adapter + Web Audio Active Speaker ring + 1080p60 Screen Share + Stage Raise-Hand & Promote UI

### Phase 6 — Social Forum/Feed Channel & Optional Embeddable Widget SDK (`[x] COMPLETED`)
> Log: [PHASE-06-FORUM-FEED-ZSET-AND-EMBEDDABLE-WIDGET-SDK.md](./docs/phases/PHASE-06-FORUM-FEED-ZSET-AND-EMBEDDABLE-WIDGET-SDK.md) | Feature Q&A: [FEATURE-06](./docs/features/FEATURE-06-SOCIAL-FORUM-ZSET-RANKING-AND-WIDGET-SDK.md)
> Guide: [Redis ZSET Ranking & Widget SDK](./docs/guides/12-REDIS-ZSET-FEED-RANKING-AND-POSTMESSAGE-WIDGET-SDK.md)
- [x] **Forum / Social Feed Channel**: `modules/forum/` (Post threads, comments, upvotes, pins + Redis `ZSET` Hybrid Ranking `hot`/`latest` + `ForumChannelView.jsx`)
- [x] **Embeddable Chat & Live Widget**: Isolated `/embed` route + universal `pulsemesh-widget.js` (`GET /api/widget/sdk.js`) + origin-verified `postMessage` SDK + guest-sandboxed Socket.IO rooms

### Phase 7 — Automated Integration Tests, Multi-Node Nginx Chaos Lab & CV Showcase (`[x] COMPLETED — 100%`)
> Log: [PHASE-07-MULTI-NODE-NGINX-CHAOS-LAB-AND-SHOWCASE.md](./docs/phases/PHASE-07-MULTI-NODE-NGINX-CHAOS-LAB-AND-SHOWCASE.md) | Feature Q&A: [FEATURE-07](./docs/features/FEATURE-07-MULTI-NODE-FAILOVER-CHAOS-ENGINEERING-AND-PRODUCTION-READINESS.md)
> Guide: [Nginx Sticky WebSockets & Chaos Engineering](./docs/guides/13-NGINX-STICKY-WEBSOCKETS-AND-CHAOS-ENGINEERING.md)
- [x] Nginx load balancer in front of 2+ PulseMesh Node instances (`api-1`, `api-2`) with sticky WebSockets (`ip_hash` + `Upgrade` + `proxy_next_upstream`) + [`backend/Dockerfile`](./backend/Dockerfile)
- [x] Automated multi-node failover + graceful drain (`503 DRAINING`) + Socket.IO reconnect verification suite ([`backend/scripts/verify-phase7.mjs`](./backend/scripts/verify-phase7.mjs), `16/16` suites passing)
- [x] Live **Chaos Benchmark** ([`load-tests/chaos-failover-test.js`](./load-tests/chaos-failover-test.js): `764` HTTP reqs / `0.00%` errors, `10/10` WS reconnects) + finalized [`README.md`](./README.md) & [`ARCHITECTURE.md`](./ARCHITECTURE.md)

---

## LinkedIn Technical Post Series Map

1. **Phase 1–2:** *"How `io.emit()` broke my WebSocket presence at scale — fixing the $O(N^2)$ storm with Redis Sets, TTL Heartbeats & Scoped Rooms."*
2. **Phase 2:** *"Building Production Observability in Express 5 without heavy agents: rolling p99 latency, Event-Loop Lag & Prometheus `/metrics`."*
3. **Phase 3:** *"Zero-Drop Chat Protocol: How Discord & Slack prevent duplicate/lost messages using Idempotency Keys & Sequence Delta Sync."*
4. **Phase 3:** *"Surviving a Live-Stream Hot Room: 100ms WebSocket Frame Batching & Event-Loop Load Shedding in Node.js."*
5. **Phase 4:** *"Why P2P WebRTC fails past 4 users — building Discord Voice, 1080p Screen Share & Go-Live Stage with a Self-Hosted LiveKit SFU."*
6. **Phase 7:** *"Chaos Testing our Modular Monolith: Killing a Node.js instance mid-k6 load test behind Nginx + Redis Pub/Sub."*
