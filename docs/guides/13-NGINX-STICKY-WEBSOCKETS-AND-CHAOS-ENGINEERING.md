# Guide 13 — Nginx Sticky WebSockets, Graceful Draining & Chaos Engineering

> Quick revision guide for horizontal Socket.IO scaling behind Nginx, zero-downtime draining, and automated failover testing in PulseMesh.

---

## 1. Why Plain Round-Robin Breaks Socket.IO (The Handshake Problem)

When a client connects to Socket.IO (`transports: ["polling", "websocket"]`), it executes a **2-step handshake**:
1. `GET /socket.io/?EIO=4&transport=polling` → Node 1 generates an in-memory Engine.IO session ID (`sid=abc123`) and returns `{ sid, upgrades: ["websocket"] }`.
2. `GET /socket.io/?EIO=4&transport=websocket&sid=abc123` (or `POST` polling packet) → If Round-Robin sends step 2 to Node 2, **Node 2 rejects the request with `400 Bad Request ("Session ID unknown")`** because `sid=abc123` only exists in Node 1's RAM.

```mermaid
sequenceDiagram
    autonumber
    participant Client as Browser / Load Client
    participant Nginx as Nginx (ip_hash + Upgrade)
    participant API1 as api-1 (Socket.IO + Redis Adapter)
    participant API2 as api-2 (Socket.IO + Redis Adapter)
    participant Redis as Redis 7 Pub/Sub

    Client->>Nginx: 1. HTTP Polling Handshake (/socket.io/)
    Nginx->>API1: Sticky ip_hash -> api-1
    API1-->>Client: sid=abc123
    Client->>Nginx: 2. WebSocket Upgrade (sid=abc123)
    Nginx->>API1: Same ip_hash -> api-1 (Upgrade 101)
    Note over API1,Redis: Messages across nodes route via Redis Pub/Sub
    API1<-->Redis: Publish / Subscribe Room Events
    API2<-->Redis: Publish / Subscribe Room Events

    Note over API1: CHAOS: docker kill api-1 (or SIGTERM Drain 503)
    Client--xNginx: TCP/WS connection drops
    Client->>Nginx: Reconnect + Delta Sync (?afterSeq=)
    Nginx->>API2: proxy_next_upstream / healthy peer -> api-2
    API2-->>Client: 101 Switching Protocols + Zero-Drop Catchup
```

---

## 2. How PulseMesh Solves Multi-Node Failover

| Layer | Mechanism | File | Why It Matters |
| :--- | :--- | :--- | :--- |
| **Edge Proxy** | `ip_hash;` + `proxy_set_header Upgrade` | [`infra/nginx/nginx.conf`](../../infra/nginx/nginx.conf) | Pins polling `sid` and WS upgrade to one node while buffering off prevents frame latency. |
| **Zero-Error Retry** | `proxy_next_upstream error timeout http_502 http_503 http_504` | [`infra/nginx/nginx.conf`](../../infra/nginx/nginx.conf) | Retries idempotent/HTTP calls transparently on `api-2` if `api-1` crashes or drains. |
| **Node Identity** | `X-PulseMesh-Instance` response header | [`backend/src/app.js`](../../backend/src/app.js) | Instant proof of which backend node served every request during load & chaos tests. |
| **Graceful Drain** | `setServerDraining(true)` -> `/api/ready` returns `503 DRAINING` | [`backend/src/server.js`](../../backend/src/server.js) | Stops new traffic on `SIGTERM`/`SIGINT` before `io.close()` tears down sockets. |
| **Metrics Gauge** | `pulsemesh_node_draining 0 \| 1` | [`backend/src/infra/metrics.js`](../../backend/src/infra/metrics.js) | Alerts Prometheus/Grafana when any node enters drain state. |

---

## 3. Cheat Sheet: Useful Commands

```powershell
# Start full multi-node Docker cluster (Redis + api-1 + api-2 + Nginx :8080)
docker compose --profile cluster up -d --build

# Check sticky node identity header across Nginx edge
curl.exe -i http://localhost:8080/api/health

# Run self-contained local Chaos Failover Benchmark (boots api-1, api-2, sticky proxy & kills api-1 mid-flight)
cd backend; npm run loadtest:chaos

# Kill api-1 in Docker mid-load-test
docker kill pulsemesh-api-1
```

---

## 4. Quick Interview Checklist

1. **Q:** Why use `@socket.io/redis-adapter` if Nginx already uses `ip_hash`?
   **A:** `ip_hash` only guarantees Client A stays on `api-1` and Client B stays on `api-2` — they can still be connected to *different* backend processes. Redis Pub/Sub bridges room broadcasts (`io.to(room).emit(...)`) between `api-1` and `api-2`.
2. **Q:** Why expose `/api/health` separately from `/api/ready`?
   **A:** `/api/health` is a fast process liveness probe (`200 OK`), while `/api/ready` checks MongoDB connectivity and `isServerDraining()` — returning `503 DRAINING` on `SIGTERM` so load balancers drain traffic before containers exit.
3. **Q:** What happens to unread messages when a client disconnects during a node crash?
   **A:** Socket.IO automatically reconnects to the surviving node (`api-2`) and triggers PulseMesh's `afterSeq` Delta Sync (`GET /api/message/.../sync?afterSeq=`), fetching only missed messages cleanly without duplicates (`clientMessageId`).
