# Quick Guide 05: Production Observability (Prometheus, Grafana & Event-Loop Lag)

> **الخلاصة بالعربي:** لو عملت Load Test من غير Observability فأنت شغال وأنت مغمض. في **PulseMesh** عملنا مراقبة حقيقية باستخدام **Node `perf_hooks`** (عشان نقيس تأخير الـ Event Loop و الـ p95/p99 latency)، وفتحنا Endpoint قياسي لـ **Prometheus** (`/metrics`) عشان **Grafana** ترسم كل المؤشرات لايف!

---

## 1. How Observability Works in PulseMesh

```mermaid
flowchart LR
    Requests["HTTP & WebSocket Traffic"] --> MW["metricsMiddleware + socketGateway counters"]
    MW --> Ring["1,000-Sample Rolling Ring Buffer (p50/p95/p99)"]
    MW --> ELD["perf_hooks.monitorEventLoopDelay()"]
    Ring & ELD --> Ep["GET /metrics (Prometheus 0.0.4) & GET /api/metrics (JSON)"]
    Ep -->|"Scraped every 5s"| Prom["Prometheus TSDB (Docker :9090)"]
    Prom --> Graf["Grafana Dashboards (Docker :3001)"]
```

---

## 2. Exposed Endpoints & Metrics

1. **`GET /api/health` (Liveness Probe):** Fast `200 OK` confirming the Node process is alive and responding.
2. **`GET /api/ready` (Readiness Probe):** Checks MongoDB connection state (`200` if connected, `503` if down) and reports Redis mode (`"redis"` vs `"memory-fallback"`) + Socket.IO adapter mode. Load balancers (Nginx/K8s) stop routing traffic if `/api/ready` returns `503`.
3. **`GET /api/metrics` & `GET /metrics`:**
   - `pulsemesh_http_requests_total` (Counter)
   - `pulsemesh_http_responses_total{status_class="2xx|4xx|5xx"}` (Counter)
   - `pulsemesh_http_in_flight` (Gauge)
   - `pulsemesh_http_request_duration_ms{quantile="0.5|0.95|0.99"}` (Gauge)
   - `pulsemesh_event_loop_lag_ms{quantile="0.5|0.95|0.99"}` (Gauge — catches blocking sync code!)
   - `pulsemesh_active_sockets` & `pulsemesh_online_users` (Gauges)
   - `pulsemesh_memory_rss_bytes` & `pulsemesh_dependency_up` (Gauges)

### Starting Prometheus & Grafana via Docker
```powershell
docker compose --profile monitoring up -d
# Prometheus UI: http://localhost:9090
# Grafana UI   : http://localhost:3001 (admin / pulsemesh)
```

---

## 3. Quick Interview Q&A

1. **Q: What is the difference between `/api/health` (liveness) and `/api/ready` (readiness)?**  
   *A:* Liveness checks if the process itself is deadlocked/alive (restart container on failure). Readiness checks if downstream dependencies like MongoDB are connected (remove pod from load balancer pool without restarting it unnecessarily).
2. **Q: Why use a bounded ring buffer (`MAX_LATENCY_SAMPLES = 1000`) for rolling latency percentiles?**  
   *A:* Storing every request latency in an unbounded array causes a memory leak under load tests. A fixed-size ring buffer guarantees $O(1)$ memory while computing accurate recent p50/p95/p99 percentiles.
3. **Q: Why monitor `eventLoopLagMs` specifically in Node.js?**  
   *A:* Node.js executes JS on a single event-loop thread. Even if overall CPU looks low on a multi-core machine, 1 blocking operation (`fs.appendFileSync` or regex backtracking) stalls every concurrent user; `monitorEventLoopDelay` surfaces this immediately.
