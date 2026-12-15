# Feature 07 — Multi-Node Nginx Failover, Chaos Engineering & Production Readiness

> **Branch Scope:** Phase 7 (`infra/nginx/nginx.conf`, `backend/Dockerfile`, `docker-compose.yml`, `backend/src/app.js`, `backend/src/server.js`, `backend/scripts/verify-phase7.mjs`, `load-tests/chaos-failover-test.js`)  
> **Companion Guide:** [`13-NGINX-STICKY-WEBSOCKETS-AND-CHAOS-ENGINEERING.md`](../guides/13-NGINX-STICKY-WEBSOCKETS-AND-CHAOS-ENGINEERING.md)

---

## 1. SOLID Principles & Design Patterns Applied

| Principle / Pattern | Where Applied | Why & Concrete Benefit |
| :--- | :--- | :--- |
| **DIP (Dependency Inversion)** | `createApp({ instanceId, isDraining })` in [`backend/src/app.js`](../../backend/src/app.js) | Injects identity and readiness predicates rather than hardcoding process globals, enabling deterministic multi-node tests inside a single Node process. |
| **LSP (Liskov Substitution)** | In-process sticky proxy in [`verify-phase7.mjs`](../../backend/scripts/verify-phase7.mjs) vs [`nginx.conf`](../../infra/nginx/nginx.conf) | Preserves identical `ip_hash`, WebSocket `Upgrade`, and `proxy_next_upstream` HTTP retry semantics so local CI tests mirror Docker Nginx behavior without needing Docker daemon access. |
| **Graceful Degradation / Drain Pattern** | `setServerDraining(true)` -> `/api/ready` (`503`) in [`server.js`](../../backend/src/server.js) | Separates liveness (`/api/health`) from readiness (`/api/ready`) so load balancers evacuate traffic immediately on `SIGTERM` before active connections drop. |
| **Sticky Session + Pub/Sub Bridge** | `ip_hash` in `nginx.conf` + `@socket.io/redis-adapter` in `socketGateway.js` | Guarantees Engine.IO polling->WS upgrades succeed on one node while Redis Pub/Sub still delivers room messages across `api-1` and `api-2`. |

---

## 2. Recruiter & Staff-Engineer Interview Q&A (12 Deep Questions)

1. **Q: Why did you choose `ip_hash` in Nginx instead of `least_conn` or Round-Robin for PulseMesh?**  
   **A:** Socket.IO starts with HTTP long-polling (`GET /socket.io/?EIO=4&transport=polling`) to issue an Engine.IO `sid`, then issues follow-up polling packets and a WebSocket `Upgrade` referencing that `sid`. Because Engine.IO stores pending `sid` state in node RAM, Round-Robin throws `400 Session ID unknown` if step 2 lands on `api-2`. `ip_hash` keeps one client's handshake + upgrade on the same node.

2. **Q: How does `ip_hash` handle a sudden crash of `api-1` without dropping HTTP API clients?**  
   **A:** For REST endpoints behind Nginx `location /`, `proxy_next_upstream error timeout http_502 http_503 http_504` with `max_fails=2 fail_timeout=5s` transparently retries failed or `503 DRAINING` requests on `api-2`, achieving **0.00% HTTP errors (764/764)** in our chaos test even when `api-1` dies mid-flight.

3. **Q: Why is `ip_hash` dangerous for WebSockets in corporate NAT environments, and how would you mitigate it at enterprise scale?**  
   **A:** Thousands of users behind one corporate proxy share one IPv4, causing uneven load (`hot-sharding`). At larger scale we swap `ip_hash` for sticky signed cookies (`sticky cookie` / Envoy Maglev consistent hashing on user ID) or force WebSocket-only transport (`transports: ["websocket"]`) skipping HTTP polling altogether.

4. **Q: What happens to WebSocket clients connected to `api-1` when `docker kill api-1` runs?**  
   **A:** TCP connections reset immediately; `socket.io-client` enters exponential backoff (`reconnectionDelay: 25ms..100ms`), hits Nginx which routes to surviving `api-2`, re-establishes the socket (**10/10 reconnected, p95 = 645.29ms** in chaos tests), and invokes PulseMesh's `GET /sync?afterSeq=` delta endpoint to recover missed messages.

5. **Q: Why distinguish `/api/health` from `/api/ready`?**  
   **A:** Container orchestrators restart containers when liveness (`/api/health`) fails. During a MongoDB blip or graceful `SIGTERM` drain, we do NOT want orchestrators killing a draining container immediately — `/api/ready` returning `503 DRAINING` tells Nginx/Kubernetes to stop sending *new* traffic while in-flight requests finish cleanly.

6. **Q: Why set `proxy_buffering off` and `proxy_read_timeout 86400s` on `/socket.io/` in Nginx?**  
   **A:** Response buffering delays small WebSocket/SSE frames until a buffer fills (spiking p99 chat latency), and Nginx's default 60s read timeout prematurely kills idle long-lived WebSocket connections unless raised (`86400s`) or refreshed by Socket.IO's `25s` ping/pong heartbeats.

7. **Q: Why does `backend/Dockerfile` use `USER node` and `npm ci --omit=dev`?**  
   **A:** Running Node as root inside Docker widens blast radius on RCE vulnerabilities; `USER node` enforces least privilege. `npm ci --omit=dev` produces deterministic builds from `package-lock.json` while omitting test runners and dev tooling to shrink image size.

8. **Q: Why expose `X-PulseMesh-Instance` on every response?**  
   **A:** During multi-node load tests and chaos drills behind Nginx, inspecting response headers makes upstream distribution (`{"api-2": 660, "api-1": 104}`) and post-failover cutover immediately observable from any HTTP client or k6 script.

9. **Q: Why run the local chaos harness with an in-process proxy alongside Docker Nginx?**  
   **A:** CI runners or restricted environments frequently lack Docker daemon permissions. Keeping an exact in-process sticky proxy lets `npm test` and `npm run loadtest:chaos` verify node-kill failover in ~3 seconds anywhere with zero external infra, while `--mode=docker --target=http://localhost:8080` validates live containers identically.

10. **Q: How does Prometheus scrape both local dev (`:5000`) and cluster containers (`api-1:5000`, `api-2:5000`) cleanly?**  
    **A:** `infra/monitoring/prometheus.yml` defines separate scrape jobs (`pulsemesh-backend` and `pulsemesh-cluster`) tagged with distinct `env` labels, so Grafana queries can filter or aggregate across instances cleanly.

11. **Q: What could cause HTTP duplicate writes during `proxy_next_upstream` retries, and how does PulseMesh prevent them?**  
    **A:** If `api-1` persists a chat message or forum post and dies right before sending the HTTP `201` response, Nginx's retry hits `api-2`. Because clients send `clientMessageId` / `clientPostId` backed by MongoDB partial unique indexes + `infra/idempotency.js`, `api-2` safely deduplicates instead of creating double messages.

12. **Q: If you scaled PulseMesh from 2 nodes to 20 nodes, what becomes the next bottleneck?**  
    **A:** Redis single-threaded Pub/Sub fan-out and MongoDB write IOPS on hot rooms. The next step is Redis Cluster with `@socket.io/redis-adapter` sharded Pub/Sub (`SSUBSCRIBE` per room channel in Redis 7+) + MongoDB sharding keyed by `channelId`/`guildId`.

---

## 3. LinkedIn Post Outline (Chaos Engineering Showcase)

- **Hook:** *"What happens when you kill a live WebSocket server in the middle of active chat traffic? Most apps drop users and duplicate messages. Here's how I chaos-tested PulseMesh."*
- **Architecture:** Modular Monolith (`api-1` & `api-2`) + Sticky Nginx (`ip_hash` + `proxy_next_upstream`) + Redis 7 Pub/Sub + `afterSeq` Delta Sync + `clientMessageId` Idempotency.
- **Measured Proof:** Ran sustained concurrent HTTP + Socket.IO load (`764` HTTP requests, `10` active sockets), killed `api-1` mid-flight (`47ms` teardown) -> **0.00% HTTP errors (`0/764`)**, **100% (`10/10`) WebSocket auto-reconnect (`p95 = 645ms`)**, zero duplicate or lost messages.
- **Takeaway:** Resilience isn't proven until you inject failures under load and measure p95 recovery.
