# Quick Guide 01: Redis Scaling, Pub/Sub & Distributed Presence

> **الخلاصة بالعربي:** الـ Redis هو العمود الفقري اللي بيخلّي **PulseMesh** يستحمل آلاف المستخدمين المتزامنين على أكتر من سيرفر Node.js في نفس الوقت: بنستخدمه في الربط بين السيرفرات (Pub/Sub)، حفظ حالة المتصلين لحظياً بـ TTL، تقليل الضغط على MongoDB عبر Cache-Aside، وتوحيد الـ Rate Limiting.

---

## 1. Why Single-Node In-Memory State Breaks at Scale

Storing `onlineUsers` in a local JavaScript `Map()` fails in production for three reasons:
1. **Multi-Node Blindness:** If User A is on Node Server 1 and User B is on Node Server 2, `io.to("user:B").emit(...)` on Server 1 reaches nobody without a shared Pub/Sub bus.
2. **MongoDB Read Hot-Spots:** Re-querying conversations and friend graphs on every reconnect or sidebar open saturates DB IOPS.
3. **Ghost Online Users:** If a process crashes (`SIGKILL`), `disconnect` handlers never run — users remain falsely "online" forever unless presence keys carry a TTL.

---

## 2. How Redis Powers PulseMesh

```mermaid
sequenceDiagram
    participant UA as User A (on Node 1)
    participant N1 as PulseMesh Node 1
    participant R as Redis 7 (Pub/Sub + State)
    participant N2 as PulseMesh Node 2
    participant UB as User B (on Node 2)

    UA->>N1: POST /api/message/send
    N1->>R: PUBLISH socket.io#/#user:B (@socket.io/redis-adapter)
    R->>N2: Deliver message frame to subscribed worker
    N2->>UB: WebSocket emit("message:receive")
```

### Exact Repo Wiring
1. **Redis Connection Manager ([`backend/src/infra/redis.js`](../../backend/src/infra/redis.js)):**
   - Uses `ioredis` (`lazyConnect`, `connectTimeout: 3000`, bounded startup retries) with graceful fallback to memory mode if Docker Redis isn't started locally.
   - Clones separate `pubClient` and `subClient` instances via `.duplicate()` because a Redis client in `SUBSCRIBE` mode cannot execute regular commands.
2. **Socket.IO Redis Adapter & Scoped Presence ([`backend/src/gateway/socketGateway.js`](../../backend/src/gateway/socketGateway.js)):**
   - Attaches `createAdapter(pubClient, subClient)` when Redis is ready.
   - **Scoped Presence (`O(K)` instead of `O(N^2)`):** Resolves only the user's friends + conversation partners (cached 60s in Redis), emits `users:online` with `filterOnlineUsers(audienceIds)`, and emits `user:status-changed` ONLY to `user:<contactId>` rooms.
3. **TTL Presence Tracking ([`backend/src/gateway/presenceService.js`](../../backend/src/gateway/presenceService.js)):**
   - `presence:sockets:<userId>` (Redis Set of active `socketId`s with **90s TTL**).
   - Frontend ([`SocketContext.jsx`](../../frontend/src/context/SocketContext.jsx)) emits `presence:heartbeat` every **30s** to refresh the TTL.
4. **Cache-Aside & Distributed Rate Limiting ([`cache.js`](../../backend/src/infra/cache.js), [`rateLimiter.js`](../../backend/src/shared/middleware/rateLimiter.js)):**
   - Sidebar conversations cached 30s (`cache:user:conversations:<id>`) and invalidated on send/edit/delete.
   - `rate-limit-redis` stores counters across all Node servers under `rl:general:`, `rl:auth:`, `rl:msg:` with `passOnStoreError: true`.

---

## 3. Quick Cheat Sheet

| Redis Structure | PulseMesh Key Pattern | Purpose |
| :--- | :--- | :--- |
| **Set + EXPIRE** | `presence:sockets:<userId>` (90s TTL) | Multi-tab/multi-device socket tracking; auto-expires on crash |
| **Set** | `presence:online` | Cluster-wide online user count gauge |
| **JSON String + EX** | `cache:user:conversations:<userId>` (30s) | Cache-Aside sidebar conversation list |
| **JSON String + EX** | `cache:user:contacts:<userId>` (60s) | Cache-Aside scoped presence audience |
| **Pub/Sub** | `socket.io#*` | Cross-node WebSocket event delivery |
| **Rate Counters** | `rl:general:*`, `rl:auth:*`, `rl:msg:*` | Shared rate-limit windows across cluster nodes |

---

## 4. Quick Interview Q&A

1. **Q: Why must `@socket.io/redis-adapter` use two separate Redis clients?**  
   *A:* Once a Redis connection executes `SUBSCRIBE`/`PSUBSCRIBE`, the RESP protocol restricts it to Pub/Sub commands only. Normal commands (`GET`, `SADD`, `PUBLISH`) fail on that socket, so a separate `pubClient` and `subClient` are mandatory.
2. **Q: Why pipeline `SCARD` in `filterOnlineUsers` instead of reading `SMEMBERS presence:online`?**  
   *A:* Reading the entire global `presence:online` set would transfer potentially 100k+ IDs on every connect and leak presence of non-contacts. Pipelining `SCARD` on just `audienceIds` is $O(K)$, leaks zero non-contact data, and respects TTL expiration on `presence:sockets:<userId>`.
