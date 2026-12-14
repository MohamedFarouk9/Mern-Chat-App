# Phase 3 Engineering Log — Discord Domain, Zero-Drop Delta Sync, Hot-Room Backpressure & BullMQ

- **Date:** 2026-12-14
- **Status:** `[x] COMPLETED` (kept cleanly unstaged in local working tree per user request for paced branching/pushing)
- **Feature Docs & Guides:**
  - [FEATURE-04-ZERO-DROP-SYNC-BACKPRESSURE-RBAC-AND-BULLMQ.md](../features/FEATURE-04-ZERO-DROP-SYNC-BACKPRESSURE-RBAC-AND-BULLMQ.md)
  - [09-DELTA-SYNC-IDEMPOTENCY-AND-BACKPRESSURE.md](../guides/09-DELTA-SYNC-IDEMPOTENCY-AND-BACKPRESSURE.md)
  - [10-BITFIELD-RBAC-AND-BULLMQ-WORKERS.md](../guides/10-BITFIELD-RBAC-AND-BULLMQ-WORKERS.md)

---

## 1. Objective
Upgrade PulseMesh from 1-on-1 DMs into a production Discord-style communication engine:
1. **Zero-Drop Messaging & Delta Sync:** `clientMessageId` Idempotency Keys (Redis look-aside + MongoDB partial unique index) and monotonic per-conversation / per-channel `seq` counters with `GET /sync?afterSeq=`.
2. **Hot-Room Backpressure Engine:** 100ms WebSocket frame coalescing (`RoomCoalescer`) for live broadcast rooms and `perf_hooks`-driven Event-Loop Load Shedding (`NORMAL` / `ELEVATED` / `CRITICAL`).
3. **Discord Guilds, Channels & 64-Bit Bitfield RBAC:** Isolated `backend/src/modules/guilds/` domain module with `BigInt` bitfield flags (`1n << n`), role unions, channel `allow`/`deny` overwrites, atomic invite joins, and hybrid frontend REST wiring.
4. **BullMQ Async Workers + Dead-Letter Queue (DLQ):** Decouple slow SMTP verification & reset emails from `POST /api/auth/*` HTTP threads using BullMQ + Redis (with a Liskov-substitutable in-memory exponential-backoff + DLQ fallback).

---

## 2. Files Added & Modified

### Infrastructure, Config & Dependencies
- [`backend/package.json`](../../backend/package.json) — Added `bullmq` dependency and wired `npm test` -> `node scripts/verify-phase3.mjs`.
- [`backend/src/config/constants.js`](../../backend/src/config/constants.js) — Added `API_ENDPOINTS.GUILDS` and Phase 3 `SOCKET_EVENTS` (`CHANNEL_JOIN`, `CHANNEL_LEAVE`, `CHANNEL_MESSAGE`, `CHANNEL_MESSAGE_BATCH`, `CHANNEL_TYPING`, `GUILD_CHANNEL_CREATED`, `GUILD_MEMBER_JOINED`).
- [`backend/src/infra/redis.js`](../../backend/src/infra/redis.js) — Added `createBullMqConnection()` (`maxRetriesPerRequest: null`) tracked cleanly for graceful `closeRedis()`.
- [`backend/src/infra/idempotency.js`](../../backend/src/infra/idempotency.js) **(NEW)** — Redis 10m TTL + bounded 5k memory `Map` idempotency store.
- [`backend/src/infra/queue.js`](../../backend/src/infra/queue.js) **(NEW)** — `JobQueueManager` supporting BullMQ + Dead-Letter Queue and non-blocking memory fallback (`EMAIL_VERIFICATION`, `EMAIL_PASSWORD_RESET`, `EMAIL_NOTIFICATION`).
- [`backend/src/infra/metrics.js`](../../backend/src/infra/metrics.js) — Exported `getCurrentEventLoopLagMs()` and extended `/metrics` Prometheus exposition with `pulsemesh_backpressure_*` and `pulsemesh_queue_*` gauges/counters.

### Gateway Backpressure & Server Lifecycle
- [`backend/src/gateway/backpressureEngine.js`](../../backend/src/gateway/backpressureEngine.js) **(NEW)** — `RoomCoalescer` (100ms window, 50-frame cap) and priority `shouldShedEvent()` (`critical` never shed).
- [`backend/src/gateway/socketGateway.js`](../../backend/src/gateway/socketGateway.js) — Bound `roomCoalescer`, added `channel:join`/`channel:leave`/`channel:typing` handlers, and applied `shouldShedEvent("ephemeral")` to typing indicators.
- [`backend/src/app.js`](../../backend/src/app.js) — Mounted `/api/guilds` and surfaced `queues` + `backpressure` telemetry in `/api/ready`, `/api/metrics`, and `/metrics`.
- [`backend/src/server.js`](../../backend/src/server.js) — Added `await initQueues()` at startup and `flushAllCoalescers()` + `await closeQueues()` in graceful drain.

### Domain Modules (Zero-Drop DM Sync, Async Auth Emails, Guilds & RBAC)
- [`backend/src/modules/messaging/conversation.model.js`](../../backend/src/modules/messaging/conversation.model.js), [`message.model.js`](../../backend/src/modules/messaging/message.model.js), [`message.service.js`](../../backend/src/modules/messaging/message.service.js), [`message.controller.js`](../../backend/src/modules/messaging/message.controller.js), [`message.routes.js`](../../backend/src/modules/messaging/message.routes.js) — Added `seq`, `clientMessageId`, partial unique index, monotonic `$inc` sequence allocation, and `GET /api/message/conversation/:conversationId/sync`.
- [`backend/src/shared/utils/validators.js`](../../backend/src/shared/utils/validators.js) & [`validator.js`](../../backend/src/shared/middleware/validator.js) — Added Joi schemas for DM sync, `clientMessageId`, guild creation, invite joins, channel creation, and channel messages.
- [`backend/src/modules/auth/auth.service.js`](../../backend/src/modules/auth/auth.service.js) — Offloaded verification and password-reset emails to `enqueueJob(...)`.
- [`backend/src/modules/guilds/permissions.js`](../../backend/src/modules/guilds/permissions.js), [`guild.model.js`](../../backend/src/modules/guilds/guild.model.js), [`channel.model.js`](../../backend/src/modules/guilds/channel.model.js), [`channelMessage.model.js`](../../backend/src/modules/guilds/channelMessage.model.js), [`guild.service.js`](../../backend/src/modules/guilds/guild.service.js), [`guild.controller.js`](../../backend/src/modules/guilds/guild.controller.js), [`guild.routes.js`](../../backend/src/modules/guilds/guild.routes.js) **(NEW)** — Complete Discord Guilds, Channels, Bitfield RBAC, Invites, and Delta Sync domain module.

### Frontend & Verification Harness
- [`frontend/src/hooks/useMessageComposer.js`](../../frontend/src/hooks/useMessageComposer.js) — Attaches `clientMessageId` on every DM HTTP request.
- [`frontend/src/services/api/workspaceAdapter.js`](../../frontend/src/services/api/workspaceAdapter.js) — Added `createHybridWorkspaceAdapter()` calling `/api/guilds` for authenticated sessions with clean demo/offline fallback.
- [`backend/scripts/verify-phase3.mjs`](../../backend/scripts/verify-phase3.mjs) **(NEW)** — Automated 5-suite integration & unit verification script.
- [`scripts/release-next-feature.ps1`](../../scripts/release-next-feature.ps1) — Added optional `-RefreshTimestamp` switch for paced release alignment.

---

## 3. Exact Measured Verification Results

| Check | Command | Measured Result |
| :--- | :--- | :--- |
| **Syntax Check** | `Get-ChildItem backend/src,backend/scripts,load-tests` -> `node --check` | `SYNTAX_CHECK_OK` (0 errors) |
| **Backend Phase 3 Suite** | `cd backend; npm test` (`verify-phase3.mjs`) | **`PHASE3_VERIFICATION_OK (5 suites passed)`** (Bitfield RBAC, 25-msg RoomCoalescer batching + Load Shedding, Idempotency cache hit, Queue + DLQ retry, Live Express 5 + Socket.IO batched room delivery + `/metrics`) |
| **Frontend Core Unit Tests** | `cd frontend; npm test` (`verify-core.mjs`) | **`PHASE5C_CORE_UNIT_TESTS_OK (7 suites passed)`** |
| **Frontend Production Build** | `cd frontend; npm run build` (`vite v8.0.8`) | **`2240 modules transformed`**, **`built in 1.09s`**, 0 errors/warnings |
