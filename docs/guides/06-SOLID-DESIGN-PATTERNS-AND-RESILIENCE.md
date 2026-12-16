# Quick Guide 06: SOLID Principles, Design Patterns, Circuit Breaker & Audit Trails

> **الخلاصة بالعربي:** الفرق بين الكود العادي وكود الـ **Senior Engineer** هو إن الكود سهل يتطور ويتصان من غير ما يتكسر، وبيحمي نفسه وقت الأعطال. هنا جمعنالك كل مبادئ **SOLID** والـ **Design Patterns** اللي طبقناها عملياً في **PulseMesh** (في الـ Backend والـ Frontend)، بما فيهم الـ **Circuit Breaker** والـ **Audit Trail** و **Diagnostics Debugger**.

---

## 1. How SOLID Principles Are Applied in PulseMesh

| Principle | Meaning | Concrete Implementation in PulseMesh | Benefit |
| :--- | :--- | :--- | :--- |
| **S — Single Responsibility** | Each module has one clear reason to change | Controllers only adapt HTTP (`message.controller.js`); `services/api/*` handle REST; `CircuitBreaker.js` handles failure isolation; `MessageBubble.jsx` only renders a single message | Changes to Axios headers, retry rules, or message rules never touch UI layout |
| **O — Open/Closed** | Open for extension, closed for modification | `messageRenderStrategy.js` maps `messageType` (`text`, `image`, `file`, `deleted`) via `registerMessageStrategy()` | Adding Phase 4 LiveKit call cards requires registering 1 strategy — zero edits to `MessageBubble` |
| **L — Liskov Substitution** | Implementations can swap without breaking callers | `presenceService.js` & `cache.js` seamlessly swap Redis ↔ Memory fallback with identical return types | Local dev and production multi-node clusters run the exact same gateway code |
| **I — Interface Segregation** | Consumers shouldn't depend on slices/APIs they don't use | `uiStore` vs `chatStore`, plus `useShallow` selectors in `ConversationItem` and `ChatHeader` | Typing indicator updates don't re-render unrelated sidebar items |
| **D — Dependency Inversion** | High-level UI depends on abstractions, not concrete transport | Pages & components import `services/api/messagingApi.js` & `socialApi.js`, never raw `axios` | Swapping REST for GraphQL or mock test doubles takes 1 file edit |

---

## 2. Design Patterns Catalog (Used in Production Code)

### A. Circuit Breaker Pattern (`frontend/src/core/resilience/CircuitBreaker.js`)
```mermaid
stateDiagram-v2
    [*] --> CLOSED
    CLOSED --> OPEN: "5 consecutive 5xx or network errors"
    OPEN --> HALF_OPEN: "15s cooldown elapsed"
    HALF_OPEN --> CLOSED: "Probe request succeeds (2xx-4xx)"
    HALF_OPEN --> OPEN: "Probe fails -> re-open 15s"
```
- **Why it matters:** When a backend node degrades under load, thousands of clients blindly retrying requests create a **Retry Storm (Thundering Herd)** that prevents recovery. The Circuit Breaker short-circuits requests locally with `CircuitOpenError` and surfaces `CircuitBreakerBanner`.
- **Senior Nuance:** `4xx` errors (wrong password, 400 validation) call `recordSuccess()`, NOT `recordFailure()`, because a `4xx` proves the backend is alive and responding!

### B. Full Pattern Map

| Pattern | Location | What It Solves |
| :--- | :--- | :--- |
| **Circuit Breaker** | `frontend/src/core/resilience/CircuitBreaker.js` | Stops cascading retry storms on `5xx`/network outages |
| **Strategy** | `frontend/src/core/patterns/messageRenderStrategy.js` | Eliminates `switch/if-else` chains per message type |
| **Repository / Adapter** | `frontend/src/services/api/*.js` | Decouples UI state from HTTP endpoints & payload shapes |
| **Observer / Pub-Sub** | `Socket.IO`, `CircuitBreaker.subscribe`, `auditLogger.subscribe` | Reactive updates across components without prop drilling |
| **Optimistic Command** | `chatStore.js` + `useMessageComposer.js` (`clientMessageId`) | Instant 0ms perceived send latency + failed-message Retry/Discard |
| **Offline Outbox Queue** | `frontend/src/core/resilience/OfflineOutbox.js` | Buffers unsent messages in FIFO order during offline/OPEN outages & auto-flushes on recovery |
| **Mediator (EventBus)** | `frontend/src/core/events/eventBus.js` | Replaces brittle `window.dispatchEvent` coupling across Axios, Auth, and Composer |
| **Storage & Workspace Adapters (LSP/DIP)** | `storageAdapter.js`, `workspaceAdapter.js` | Decouples `localStorage` and local/Phase-3 Guild APIs behind swappable contracts |
| **Container / Presenter + Hooks (SRP)** | `useFriendsQueries.js`, `useMessageComposer.js`, `useMessageActions.js` | Keeps React UI components slim (<180 lines) and testable |
| **Proxy** | `backend/src/shared/middleware/rateLimiter.js` | Routes bind at import time and hot-swap to `RedisStore` after boot |
| **Singleton** | `redis.js`, `mongo.js`, `logger.js`, `apiCircuitBreaker` | Prevents connection-pool exhaustion and memory leaks |
| **Factory** | `tokenUtil.js`, `createApp()` (`app.js`) | Isolates object assembly for testing & token type enforcement |

---

## 3. Structured Audit Trail & Live Debugger (`Ctrl+Shift+D`)
- [`auditLogger.js`](../../frontend/src/core/audit/auditLogger.js) records `{ id, timestamp, category, action, status, actorId, targetId, meta }` into a **200-entry bounded ring buffer** ($O(1)$ memory).
- [`DiagnosticsDrawer.jsx`](../../frontend/src/components/diagnostics/DiagnosticsDrawer.jsx) lets engineers inspect live Circuit Breaker state, Socket transport/heartbeats, `/api/ready`, `/api/metrics`, and export filtered Audit JSON directly from the UI!

---

## 4. Quick Interview Q&A

1. **Q: Why must a Circuit Breaker NOT trip on HTTP `400` or `401` errors?**  
   *A:* `4xx` responses indicate client input or auth issues, proving the server is healthy and reachable. Tripping the breaker on `401` would lock out all other healthy API calls for 15 seconds.
2. **Q: How does a bounded ring buffer protect `auditLogger.js` during long sessions?**  
   *A:* Capping stored records at `200` prevents unbounded heap growth during multi-hour soak sessions while keeping recent debugging history available for JSON export.
3. **Q: How does `useShallow` enforce the Interface Segregation Principle (ISP) in React + Zustand?**  
   *A:* Instead of subscribing to the entire store object (causing every row to re-render when `typingUsers` changes), each component selects only the tiny primitive/boolean fields it needs.
