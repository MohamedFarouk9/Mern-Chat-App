# AGENTS.md — PulseMesh Repository Constitution & Engineering Standards

Welcome to **PulseMesh**, an enterprise-grade, Discord-style real-time communication and live-streaming platform built as a **Modular Monolith** on Node.js 24, Express 5, Socket.IO 4, MongoDB, Redis 7, React 19, Prometheus/Grafana, and LiveKit WebRTC SFU.

This file is the **single source of truth** for AI coding agents and human engineers working in this repository. Follow every rule below without exception.

---

## 1. Product Vision & Modular Monolith Architecture

PulseMesh evolves beyond a basic MERN chat app into an **Enterprise Live Communication Platform**:
- **High-Load Real-Time Core**: Horizontally scalable Socket.IO gateway backed by `@socket.io/redis-adapter` Pub/Sub, `O(K)` Scoped Presence with 90s TTL heartbeats, Cache-Aside reads, and distributed Redis rate limiting.
- **Zero-Drop Reliability & Hot-Room Backpressure (Phase 3)**: Sequence-based Delta Sync (`afterSeq`), `clientMessageId` Idempotency Keys, 100ms Coalescing Frame Batching for live-stream chat bursts, and Event-Loop Load Shedding.
- **Discord Communities & RBAC (Phase 3)**: Guilds (Servers), Text/Voice/Stage/Forum Channels, Bitfield permission masks (`1n << n`), Invites, and BullMQ async job workers.
- **Voice, Video, Screen Sharing & Live Stage (Phase 4)**: Self-hosted **LiveKit WebRTC SFU** in Docker with Simulcast, active speaker detection, 1080p60 screen share, and Go-Live Stage streaming.
- **Observability & Chaos/Load Lab (Phase 2 & 7)**: Rolling HTTP p50/p95/p99 latency, Node `perf_hooks` event-loop lag, Prometheus `/metrics`, Grafana dashboards, k6 + Node WebSocket load harnesses, and Nginx multi-node failover testing.

### Backend Modular Monolith Structure (`backend/src/`)
```text
backend/
├── server.js                        # Compatibility shim -> ./src/server.js
└── src/
    ├── app.js                       # Express 5 app factory, security, observability endpoints
    ├── server.js                    # Boot sequence + graceful SIGINT/SIGTERM drain
    ├── config/                      # loadEnv.js, envConfig.js, constants.js
    ├── infra/                       # logger.js, mongo.js, redis.js, cache.js, metrics.js, email.js, upload.js
    ├── shared/                      # middleware/ (auth, cors, errorHandler, rateLimiter, validator) & utils/
    ├── gateway/                     # socketGateway.js, presenceService.js, socketHelper.js
    └── modules/                     # Isolated business domains (model + service + controller + routes)
        ├── auth/
        ├── users/
        ├── friends/
        ├── messaging/
        └── notifications/
```

**Dependency Rule**: `modules/*` may import from `shared/`, `infra/`, `config/`, and `gateway/` facades. `controllers` NEVER query Redis or multi-model pipelines directly when a `service` exists; `services` NEVER inspect `req` or `res`.

---

## 2. Mandatory Coding & Documentation Rules

### 2.1 SOLID Principles & Design Patterns (MANDATORY)
Every module across `backend/src/` and `frontend/src/` must respect SOLID and explicit design patterns:
- **SRP (Single Responsibility):** Thin controllers/presenters; business rules live in `*.service.js`, network calls live in `services/api/*`, resilience lives in `core/resilience/*`.
- **OCP (Open/Closed):** Use extensible registries/strategies (e.g. `messageRenderStrategy.js`) instead of sprawling `if/else` or `switch` blocks.
- **LSP (Liskov Substitution):** Storage/transport adapters (`redis.js` vs memory fallback, `presenceService.js`) must preserve identical contracts and return shapes.
- **ISP (Interface Segregation):** Split hooks and Zustand selectors (`useShallow`) so components subscribe only to the exact slices they render.
- **DIP (Dependency Inversion):** UI components depend on service abstractions (`services/api/*`) and core interfaces (`CircuitBreaker`, `auditLogger`), never raw `axios` or storage primitives.
- **Required Design Patterns:**
  - **Circuit Breaker (`CircuitBreaker.js`)** — `CLOSED -> OPEN -> HALF_OPEN` state machine protecting against retry storms on `5xx`/network outages (never trips on `4xx`).
  - **Strategy (`messageRenderStrategy.js`)** — pluggable message rendering descriptors.
  - **Repository / Adapter (`services/api/*`)** — decoupled typed API boundaries.
  - **Observer / Pub-Sub (`Socket.IO`, `CircuitBreaker.subscribe`, `auditLogger.subscribe`)** — reactive state propagation.
  - **Proxy (`rateLimiter.js`)** — seamless Redis store upgrade after boot.
  - **Optimistic Command (`chatStore.js`)** — instant UI feedback with `clientMessageId` reconciliation & retry.

### 2.2 Resilience, Auditability & Diagnostics
- All critical client & server flows (`AUTH`, `MESSAGING`, `SOCIAL`, `RESILIENCE`, `SOCKET`) emit structured audit events into bounded ring-buffer storage (`auditLogger.js` on client, structured `logger.js` + `/api/metrics` on server).
- Frontend wraps the app in an `ErrorBoundary`, `QueryClientProvider` (`@tanstack/react-query`), `CircuitBreakerBanner`, and exposes a live **Diagnostics & Audit Drawer** (`Ctrl+Shift+D`).

### 2.3 React 19 High-Performance Standards
- Virtualize long message lists (`@tanstack/react-virtual`) with dynamic row measurement.
- Separate server state (`@tanstack/react-query`) from client UI/socket state (`zustand` + `useShallow`).
- Memoize high-frequency list items (`React.memo`) and code-split routes/drawers (`React.lazy` + `Suspense`).

### 2.4 JSDoc Type Hints & Explanatory Comments (MANDATORY)
Every exported function, class, middleware, service helper, React hook/component, and load-test runner **MUST** include:
1. A concise explanation of **what** it does and **why** (concurrency, atomicity, non-blocking I/O, or protocol safety).
2. Full JSDoc `@param {Type}` and `@returns {Promise<Type> | Type}` annotations.

**Example Template:**
```js
/**
 * Registers a user's WebSocket connection in distributed presence storage.
 * Uses a Redis Set with a 90-second TTL so abrupt node crashes self-heal
 * without leaving stale "online" ghost users.
 *
 * @param {string} userId - Authenticated MongoDB user ID.
 * @param {string} socketId - Unique Socket.IO connection ID.
 * @returns {Promise<{ isFirstConnection: boolean, socketCount: number }>} Connection state summary.
 */
export const registerConnection = async (userId, socketId) => { ... };
```

### 2.5 Non-Blocking & High-Load Rules
- **No `*Sync` calls on hot paths**: Never use `fs.*Sync` or synchronous crypto inside HTTP handlers or Socket listeners.
- **Lean queries & indexes**: Read-only queries use `.lean()` and field projections. Every query pattern must have a matching compound index.
- **Graceful fallback**: Redis-backed features (cache, presence, rate limiting, Socket adapter) must degrade cleanly to in-memory equivalents when `REDIS_DISABLED=true` or Redis is offline locally, reporting mode clearly in `GET /api/ready`.

### 2.6 Platform-Specific Guardrails
1. **Express 5 `req.query` is read-only**: Validation middleware MUST write sanitized query parameters to `req.validatedQuery`; controllers MUST read `req.validatedQuery || req.query`.
2. **`express-rate-limit` v8 IPv6 safety**: Never write `keyGenerator: (req) => req.ip`. Omit `keyGenerator` for IP limiters or use `ipKeyGenerator(req.ip)`.
3. **MongoDB Standalone vs Replica Set**: Multi-document transactions (`session.startTransaction()`) MUST gracefully catch code `20` / `IllegalOperation` and fall back to atomic `$addToSet` / `$inc` updates.
4. **Environment Loading in ESM**: `src/server.js` must import `./config/loadEnv.js` as line 1. Utilities (`tokenUtil.js`, `redis.js`, `email.js`, `upload.js`) read `process.env` lazily at call time.
5. **Windows PowerShell 5.1**: Commands must use `;` (never `&&` or `||`). Local server probes must start, test, and stop the process in the same command.

---

## 3. Mandatory Phase, Feature & Learning Guide Workflow

Whenever completing a phase or major feature from `ROADMAP.md`:
1. **Update `ROADMAP.md`**: Mark completed items `[x]` and update the phase status.
2. **Write a Phase Engineering Log (`docs/phases/PHASE-XX-<SLUG>.md`)**: Document files changed, architectural decisions, commands run, and **actual measured benchmark/test outputs**.
3. **Write a Public Feature Revision & Staff-Engineer Interview Q&A Doc (`docs/features/FEATURE-XX-<SLUG>.md`)**:
   - Clear feature summary, Mermaid diagrams, and exact file/symbol map so any engineer or recruiter can inspect it.
   - **SOLID Principles & Design Patterns Applied (What, Why & Benefit)** section mapping every pattern used to concrete engineering benefits.
   - **10–15 deep Recruiter & Staff-Engineer Interview Q&As** covering design tradeoffs, failure modes, and scaling limits.
   - Ready-to-use **LinkedIn Post Outline** highlighting the engineering challenge and measured impact.
4. **Write Quick Revision Technology Guides (`docs/guides/XX-<TOPIC>.md`)**: For every new technology or protocol introduced (Redis, Load Testing/k6, WebRTC/LiveKit/gRPC/GraphQL, Modular Monolith, Prometheus/Grafana, BullMQ, Bitfield RBAC), write a concise guide with Mermaid diagrams, repo wiring, cheat sheet, and interview Q&A.
5. **Verify Before Reporting**:
   - `node --check` across all backend and load-test `.js` files
   - Live smoke + HTTP/WebSocket load benchmark verification
   - `frontend/` `npm run build` passing cleanly.
