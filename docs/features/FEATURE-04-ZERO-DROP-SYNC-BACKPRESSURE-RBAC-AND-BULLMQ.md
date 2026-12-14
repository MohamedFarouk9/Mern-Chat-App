# Feature 04: Zero-Drop Delta Sync, Hot-Room Backpressure, Bitfield RBAC & BullMQ Workers

> **Public Overview:** Engineered PulseMesh's Discord-grade backend core (Phase 3): **Idempotent Zero-Drop Messaging** (`clientMessageId` + atomic `seq` + `GET /sync?afterSeq=`), a **100ms Hot-Room Backpressure Engine** (`RoomCoalescer` + `perf_hooks` event-loop load shedding), a **64-bit `BigInt` Bitfield RBAC** engine with channel overrides, and **BullMQ Asynchronous Workers** with Dead-Letter Queues (DLQ).

---

## 1. System Architecture Diagram

```mermaid
flowchart LR
    Client["Client Retry (clientMessageId)"] -->|"POST /messages"| Idem["Idempotency Store (Redis 10m + Mongo Partial Unique)"]
    Idem -->|"New Msg"| Seq["Atomic $inc seq Counter (Conversation / Channel)"]
    Seq --> Coalescer["RoomCoalescer (100ms / 50-msg Frame Batcher)"]
    Lag["perf_hooks Event-Loop Lag"] -->|"Tier: NORMAL / ELEVATED / CRITICAL"| Shed["Priority Load Shedder (Drops ephemeral typing, NEVER msgs)"]
    Coalescer -->|"1 msg -> channel:message / N msgs -> channel:message-batch"| Socket["Socket.IO + Redis Pub/Sub"]
    Shed --> Socket
    Auth["Auth Service (Register / Reset)"] -->|"enqueueJob()"| Queue["BullMQ Queue (Exponential Backoff)"]
    Queue -->|"3 Failures"| DLQ["Dead-Letter Queue (DLQ)"]
```

---

## 2. SOLID Principles & Design Patterns Applied (What, Why & Benefit)

| Principle / Pattern | Where Applied | Why We Used It | Engineering Benefit |
| :--- | :--- | :--- | :--- |
| **Idempotent Receiver & Monotonic Sequencer** | [`idempotency.js`](../../backend/src/infra/idempotency.js), [`message.service.js`](../../backend/src/modules/messaging/message.service.js), [`guild.service.js`](../../backend/src/modules/guilds/guild.service.js) | Mobile/Wi-Fi retries can resend the exact same `POST` multiple times, and Socket.IO disconnects skip live frames | Guarantees **exactly-once logical persistence** (`clientMessageId`) and gap-free reconnect recovery (`GET /sync?afterSeq=`) |
| **Micro-Batching / Coalescing Buffer** | [`backpressureEngine.js`](../../backend/src/gateway/backpressureEngine.js) (`RoomCoalescer`) | Broadcasting 100 individual JSON WebSocket frames per second to 1,000 viewers creates $100{,}000$ syscalls/sec | Collapses N rapid room messages into 1 batched `channel:message-batch` frame per 100ms while emitting single messages cleanly at low traffic |
| **Priority Load Shedding Strategy** | [`backpressureEngine.js`](../../backend/src/gateway/backpressureEngine.js) (`shouldShedEvent`) | Under CPU saturation, trying to emit everything causes cascading latency across core chat | Reads `perf_hooks` p95 event-loop lag in $O(1)$ and sheds `ephemeral` typing at $\ge 40\text{ms}$ and `low` events at $\ge 80\text{ms}$ while never dropping core chat |
| **Strategy / Liskov Substitution (`JobQueueManager`)** | [`queue.js`](../../backend/src/infra/queue.js) | Local dev without Docker Redis still needs reliable async job execution & retry/DLQ semantics | BullMQ Redis driver and non-blocking Memory driver expose identical `enqueue()`, `getMetrics()`, and `getDeadLetterJobs()` contracts |
| **Bitfield RBAC Mask Evaluator** | [`permissions.js`](../../backend/src/modules/guilds/permissions.js) | Guilds + multiple roles + per-channel overrides would otherwise require complex slow SQL/Mongo joins | Evaluates `BigInt` (`1n << n`) role unions and `@everyone`/role `allow`/`deny` channel masks in nanoseconds |
| **Hybrid Repository Adapter (DIP/LSP)** | [`workspaceAdapter.js`](../../frontend/src/services/api/workspaceAdapter.js) | Enables seamless transition from frontend demo guilds to persisted MongoDB `/api/guilds` routes | Authenticated guilds persist to MongoDB while seeded showcase rooms stay responsive offline |

---

## 3. Deep Recruiter & Staff-Engineer Interview Q&A (15 Questions)

1. **Q: How do you prevent duplicate messages when a mobile client times out on `POST /send` and retries 50ms later?**  
   *A:* Every client request carries a UUID `clientMessageId`. The server first checks a fast Redis look-aside key (`idem:dm:<senderId>:<clientMessageId>`), falls back to a MongoDB lookup backed by a **partial unique index** on `{ senderId: 1, clientMessageId: 1 }`, and handles `E11000` duplicate-key races by returning the already-persisted document with `deduplicated: true`.

2. **Q: Why use a *partial* unique index on `clientMessageId` instead of a normal unique index?**  
   *A:* Legacy messages or API test calls without `clientMessageId` have `undefined`/`null`. A standard unique index in MongoDB would only allow ONE document without a `clientMessageId` per user! Adding `partialFilterExpression: { clientMessageId: { $type: "string" } }` enforces uniqueness strictly when a string ID exists.

3. **Q: Why can't you rely only on `createdAt` timestamps for reconnect Delta Sync (`GET /sync`)?**  
   *A:* Wall-clock timestamps suffer from sub-millisecond ties and multi-node clock skew (`NTP` drift). Atomic `$inc` `seq` integers per conversation/channel (`1, 2, 3...`) provide a strict total ordering with zero tie ambiguity or clock sensitivity.

4. **Q: Explain how your 100ms Hot-Room `RoomCoalescer` optimizes WebSocket throughput without adding latency when a chat is quiet.**  
   *A:* When traffic is high, `RoomCoalescer` buffers messages in a 100ms sliding timer (or flushes early at `maxBatchSize = 50`) and emits one `channel:message-batch` event. If only 1 message arrived during the 100ms window, it emits the normal single `channel:message` event, adding almost zero protocol overhead.

5. **Q: Why flush `RoomCoalescer` early at `maxBatchSize = 50` instead of always waiting the full 100ms?**  
   *A:* An unbounded 100ms buffer in an extreme viral room (e.g., 5,000 msgs/sec) could accumulate huge JSON frames that trigger V8 GC pauses or exceed Socket.IO's `maxHttpBufferSize`. Capping at 50 frames keeps memory and WebSocket frame sizes strictly bounded.

6. **Q: How does Event-Loop Load Shedding avoid making the Node.js event loop even slower while monitoring lag?**  
   *A:* Node's `perf_hooks.monitorEventLoopDelay({ resolution: 20 })` runs natively in C++/libuv outside JS callbacks, so reading `eventLoopHistogram.percentile(95)` inside `shouldShedEvent()` is an instantaneous $O(1)$ read with negligible overhead.

7. **Q: Why shed `ephemeral` events (typing indicators) first and never `critical` chat messages?**  
   *A:* Typing dots are stale within seconds anyway; dropping them at $\ge 40\text{ms}$ lag immediately frees JSON serialization and TCP socket buffers so real user messages still deliver under heavy spike load.

8. **Q: Why does Discord (and PulseMesh) represent RBAC permissions using `BigInt` bitfields serialized as decimal strings?**  
   *A:* JavaScript `Number` loses precision past $2^{53} - 1$ (`MAX_SAFE_INTEGER`), and future permission expansion easily exceeds 31 bits (`<< 30`). Using ES `BigInt` (`1n << n`) stored as base-10 strings inside MongoDB/JSON avoids overflow bugs while keeping permission checks (`(mask & flag) === flag`) instantaneous.

9. **Q: Walk through the evaluation order between `@everyone` and role-specific channel `allow`/`deny` overwrites.**  
   *A:* First union base guild roles (`baseMask |= role.permissions`). Second, if the user is the Owner or holds `ADMINISTRATOR`, return `ALL_PERMISSIONS`. Third, apply `@everyone`'s channel `deny` (`&= ~deny`) and `allow` (`|= allow`). Finally, union role-specific channel `allow`/`deny` across the member's roles so an explicit role `allow` cleanly overrides an `@everyone` `deny`.

10. **Q: What race condition did you prevent in `joinGuildByInvite()`?**  
    *A:* Checking membership in JS and then calling `.push()` + `.save()` lets two concurrent requests from the same user join twice and inflate `memberCount`. Using `Guild.findOneAndUpdate({ _id, "members.userId": { $ne: userId } }, { $push: ..., $inc: { memberCount: 1 } })` makes membership + count atomically idempotent.

11. **Q: Why offload email sending in `auth.service.js` to BullMQ instead of `await sendVerificationEmail()` inline?**  
    *A:* SMTP handshakes take 300ms–3s and fail sporadically on external provider blips. Queuing pushes the HTTP response down to a few milliseconds while BullMQ handles 3 retries with exponential backoff (`500ms`, `1000ms`, `2000ms`) independently.

12. **Q: Why does BullMQ require `maxRetriesPerRequest: null` on its `ioredis` connection?**  
    *A:* BullMQ workers use blocking Redis list/stream commands (`BZPOPMIN`, `XREAD`) that stay open indefinitely waiting for new jobs. Standard `ioredis` defaults throw `MaxRetriesPerRequestError` during brief reconnects unless `maxRetriesPerRequest` is explicitly `null`.

13. **Q: What happens when a background job fails all 3 retry attempts in `JobQueueManager`?**  
    *A:* Rather than silently disappearing, the job + failure reason + attempt count + timestamp are copied into a **Dead-Letter Queue (DLQ)** (`pulsemesh-dlq` in Redis + bounded inspectable history exposed cleanly via `dlqSize` in Prometheus `/metrics`).

14. **Q: Why separate `channelMessages` into its own collection (`ChannelMessage`) instead of embedding messages inside the `Channel` document?**  
    *A:* MongoDB caps every document at **16 MB**. Embedding messages inside `Channel` breaks busy channels after a few thousand messages and forces rewriting giant arrays on every send. Storing rows in `ChannelMessage` indexed by `{ channelId: 1, seq: 1 }` scales cleanly.

15. **Q: How does `createHybridWorkspaceAdapter()` let the frontend showcase Discord UI immediately while staying compatible with live backend guilds?**  
    *A:* Using the Adapter + Dependency Inversion principles, seeded demo workspaces (`guild-eng`, `guild-live`) remain accessible for instant exploration while any created/joined MongoDB ObjectId guilds route transparently to `/api/guilds/*` whenever a valid JWT exists.

---

## 4. LinkedIn Post Outline
- **Hook:** *"Zero-drop messaging, 100ms WebSocket frame batching, and 64-bit Discord permissions — here is what went into engineering PulseMesh Phase 3."*
- **Core Highlights:**
  1. Exactly-once `clientMessageId` + atomic `seq` counters (`GET /sync?afterSeq=`).
  2. `RoomCoalescer` 100ms hot-room batching + `perf_hooks` event-loop load shedding.
  3. `BigInt` Bitfield RBAC with per-channel allow/deny overrides.
  4. BullMQ exponential retries + Dead-Letter Queue (DLQ) + Prometheus telemetry.
