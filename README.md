# PulseMesh — Enterprise Real-Time Communication & Live Streaming Platform

[![Node.js 24](https://img.shields.io/badge/Node.js-24_LTS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express 5](https://img.shields.io/badge/Express-5.2-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![Socket.IO 4](https://img.shields.io/badge/Socket.IO-4.8_Redis_Adapter-010101?style=for-the-badge&logo=socketdotio)](https://socket.io/)
[![LiveKit SFU](https://img.shields.io/badge/WebRTC-LiveKit_SFU-7C3AED?style=for-the-badge)](https://livekit.io/)
[![React 19](https://img.shields.io/badge/React-19_Tailwind_v4-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Prometheus & Grafana](https://img.shields.io/badge/Observability-Prometheus_Grafana-E6522C?style=for-the-badge&logo=prometheus&logoColor=white)](https://prometheus.io/)

> **PulseMesh** is an enterprise-grade, Discord-style real-time communication and live-streaming platform engineered on a **Modular Monolith** architecture for **zero-drop messaging, sub-second failover, hot-room backpressure, self-hosted WebRTC SFU voice/video/screen-share, and full Prometheus observability**.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients & Chaos Lab"]
        Web["React 19 App\n(Virtualization + CircuitBreaker + LiveKit)"]
        Embed["External Site Widget\n(pulsemesh-widget.js -> /embed)"]
        Chaos["k6 / Node HTTP & WS / Chaos Harness"]
    end

    subgraph Edge["Edge & Observability"]
        Nginx["Nginx Sticky Proxy (:8080)\nip_hash + WS Upgrade + proxy_next_upstream"]
        Prom["Prometheus (:9090) -> Grafana (:3001)"]
    end

    subgraph Cluster["Stateless Modular Monolith Cluster"]
        API1["api-1 (Express 5 + Socket.IO)\nX-PulseMesh-Instance: api-1"]
        API2["api-2 (Express 5 + Socket.IO)\nX-PulseMesh-Instance: api-2"]
        Bull["BullMQ Workers & DLQ"]
    end

    subgraph State["Distributed State, Persistence & Media SFU"]
        Redis[("Redis 7\nPub/Sub Adapter | 90s Presence | Cache\nDistributed Rate Limit | ZSET Feeds")]
        Mongo[("MongoDB 7\nUsers, Guilds, Channels, Messages, ForumPosts")]
        LiveKit["Self-Hosted LiveKit SFU\nSimulcast + 1080p60 Screen Share + TURN"]
    end

    Web & Embed & Chaos --> Nginx
    Nginx --> API1 & API2
    Web -.->|"WebRTC SRTP Media"| LiveKit
    Prom --> API1 & API2
    API1 & API2 <--> Redis & Mongo
    API1 & API2 --> LiveKit
    Bull <--> Redis
```

> Deep technical design reference: [`ARCHITECTURE.md`](./ARCHITECTURE.md)

---

## Measured Engineering Highlights

| Benchmark / Verification | Observed Result | Source |
| :--- | :--- | :--- |
| **Chaos Node-Kill Failover (`chaos-failover-test.js`)** | **764 HTTP requests (`0.00%` errors)**, **`236.5 req/s`**, **`10/10 (100%)` Socket.IO auto-reconnect** (`p95 = 645.29ms`) after killing `api-1` mid-flight | [`docs/phases/PHASE-07`](./docs/phases/PHASE-07-MULTI-NODE-NGINX-CHAOS-LAB-AND-SHOWCASE.md) |
| **Zero-Drop Backend Verification Suite (`npm test`)** | **16 / 16 suites passing** across Phases 3, 4, 6 & 7 (Bitfield RBAC, 100ms Coalescing, BullMQ DLQ, LiveKit JWT & SHA-256 Webhooks, Redis `ZSET` Feed, Widget Sandbox, Multi-Node Failover) | [`backend/scripts/run-tests.mjs`](./backend/scripts/run-tests.mjs) |
| **Frontend Core Unit Tests (`npm test`)** | **9 / 9 suites passing** (Circuit Breaker `CLOSED->OPEN->HALF_OPEN`, FIFO OfflineOutbox, EventBus Mediator, Ring-Buffer AuditLogger, OCP Render Registry, Forum ZSET, Origin-Verified `postMessage`) | [`frontend/scripts/verify-core.mjs`](./frontend/scripts/verify-core.mjs) |

---

## Core Engineering Capabilities

- **Zero-Drop Messaging & Delta Sync (Phase 3):** Client-generated `clientMessageId` idempotency keys + MongoDB partial unique index + atomic `seq` counters (`GET /sync?afterSeq=`) eliminate duplicate or lost messages on reconnect.
- **Hot-Room Backpressure & Load Shedding (Phase 3):** 100ms frame coalescing (`RoomCoalescer` emitting `channel:message-batch`) and `perf_hooks` event-loop lag tiers (`NORMAL`/`ELEVATED`/`CRITICAL`) protect the Node event loop under live-stream chat bursts.
- **Discord Guilds & 64-Bit `BigInt` RBAC (Phase 3):** Multi-channel servers (`text`, `voice`, `stage`, `forum`), invite codes, bitfield permission masks (`1n << n`), channel allow/deny overwrites, and BullMQ async job workers with Dead-Letter Queue (DLQ).
- **WebRTC Voice, Video, 1080p60 Screen Share & Go-Live Stage (Phase 4):** Self-hosted LiveKit SFU with Simulcast, RBAC-scoped Room JWTs, signed SHA-256 `/api/media/webhook` syncing, Raise Hand & Stage Speaker promotion.
- **Enterprise React 19 Frontend (Phase 5):** SOLID architecture featuring `@tanstack/react-virtual` (10k+ messages), `@tanstack/react-query`, Zustand `useShallow` slices, Client `CircuitBreaker`, `OfflineOutbox`, `Ctrl+K` Command Palette, and `Ctrl+Shift+D` Diagnostics Drawer.
- **Social Forum (`ZSET`) & Universal Widget SDK (Phase 6):** Logarithmic gravity `hot` vs `latest` Redis `ZSET` thread ranking + drop-in `<script src=".../api/widget/sdk.js">` embedding isolated `/embed` widgets via an origin-verified `postMessage` bridge and guest-sandboxed Socket.IO rooms.
- **Multi-Node Sticky Cluster & Chaos Lab (Phase 7):** Docker Compose `cluster` profile (`api-1`, `api-2`, Nginx `ip_hash` + `proxy_next_upstream`), graceful `503 DRAINING` shutdown, and automated mid-flight node-kill chaos benchmarks.

---

## Quick Start

### 1. Local Development (Single Node + Memory Fallback)
```powershell
cd backend; npm install
cd ../frontend; npm install
```
Start backend (`http://localhost:5000`) and frontend (`http://localhost:5173`):
```powershell
cd backend; npm run dev
cd frontend; npm run dev
```

### 2. Full Multi-Node Nginx + Redis + Prometheus + LiveKit Stack (Docker)
```powershell
# Multi-node API cluster behind sticky Nginx (:8080) + Redis (:6379)
docker compose --profile cluster up -d --build

# Optional: Prometheus (:9090) & Grafana (:3001)
docker compose --profile monitoring up -d

# Optional: Self-Hosted LiveKit SFU (:7880 / UDP :3478)
docker compose --profile media up -d
```

### 3. Run Verification & Chaos Suites
```powershell
# Backend automated verification (16/16 suites across Phases 3, 4, 6 & 7)
cd backend; npm test

# Self-contained Chaos Failover Benchmark (kills api-1 mid-flight under HTTP + WS load)
cd backend; npm run loadtest:chaos

# Frontend Core Unit Tests + Production Build
cd frontend; npm test; npm run build
```

---

## Engineering Wiki, Study Guides & Interview Q&A Library

> **New to the codebase?** Start with the [**Complete Codebase Study Plan & File-by-File Explorer**](./docs/CODEBASE-STUDY-PLAN.md) — maps every source, infra, and test file into 7 vertical feature tracks with execution traces and verification commands.

| Quick Technology Guides | Feature Revision & Interview Q&A Docs |
| :--- | :--- |
| [01 — Redis Scaling, TTL Presence & Pub/Sub](./docs/guides/01-REDIS-SCALING-AND-PUBSUB.md) | [Feature 01 — Core Security & Modular Monolith](./docs/features/FEATURE-01-CORE-SECURITY-AND-MODULAR-ARCHITECTURE.md) |
| [02 — Load Testing & k6 Benchmarks](./docs/guides/02-LOAD-TESTING-AND-BENCHMARKS.md) | [Feature 02 — Redis $O(K)$ Presence & Observability](./docs/features/FEATURE-02-REDIS-SCALABILITY-OBSERVABILITY-AND-LOADTEST.md) |
| [03 — WebRTC, LiveKit & Realtime Protocols](./docs/guides/03-WEBRTC-LIVEKIT-AND-PROTOCOLS-GUIDE.md) | [Feature 03 — Enterprise React 19 & SOLID Patterns](./docs/features/FEATURE-03-ENTERPRISE-FRONTEND-SOLID-AND-RESILIENCE.md) |
| [04 — Modular Monolith Architecture](./docs/guides/04-MODULAR-MONOLITH-ARCHITECTURE.md) | [Feature 04 — Delta Sync, Backpressure, RBAC & BullMQ](./docs/features/FEATURE-04-ZERO-DROP-SYNC-BACKPRESSURE-RBAC-AND-BULLMQ.md) |
| [05 — Prometheus & Grafana Observability](./docs/guides/05-PROMETHEUS-GRAFANA-OBSERVABILITY.md) | [Feature 05 — WebRTC LiveKit SFU & Live Stage](./docs/features/FEATURE-05-WEBRTC-LIVEKIT-SFU-VOICE-VIDEO-AND-STAGE.md) |
| [06 — SOLID Design Patterns & Resilience](./docs/guides/06-SOLID-DESIGN-PATTERNS-AND-RESILIENCE.md) | [Feature 06 — Social Forum ZSET & Widget SDK](./docs/features/FEATURE-06-SOCIAL-FORUM-ZSET-RANKING-AND-WIDGET-SDK.md) |
| [07 — React 19 High-Performance Architecture](./docs/guides/07-REACT-19-HIGH-PERFORMANCE-ARCHITECTURE.md) | [Feature 07 — Multi-Node Failover & Chaos Engineering](./docs/features/FEATURE-07-MULTI-NODE-FAILOVER-CHAOS-ENGINEERING-AND-PRODUCTION-READINESS.md) |
| [08 — Git Stacked Branches & Paced Releases](./docs/guides/08-GIT-STACKED-BRANCHES-AND-PACED-RELEASES.md) | |
| [09 — Delta Sync, Idempotency & Backpressure](./docs/guides/09-DELTA-SYNC-IDEMPOTENCY-AND-BACKPRESSURE.md) | |
| [10 — Bitfield RBAC & BullMQ Workers](./docs/guides/10-BITFIELD-RBAC-AND-BULLMQ-WORKERS.md) | |
| [11 — LiveKit SFU Tokens, Webhooks & Simulcast](./docs/guides/11-LIVEKIT-SFU-TOKENS-WEBHOOKS-AND-SIMULCAST.md) | |
| [12 — Redis ZSET Ranking & Widget `postMessage` SDK](./docs/guides/12-REDIS-ZSET-FEED-RANKING-AND-POSTMESSAGE-WIDGET-SDK.md) | |
| [13 — Nginx Sticky WebSockets & Chaos Engineering](./docs/guides/13-NGINX-STICKY-WEBSOCKETS-AND-CHAOS-ENGINEERING.md) | |

> Master Roadmap & Phase Logs: [`ROADMAP.md`](./ROADMAP.md)
