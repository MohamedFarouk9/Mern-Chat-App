# Quick Guide 02: Load Testing, Grafana k6 & Latency Percentiles

> **الخلاصة بالعربي:** اختبار الضغط (Load Test) هو اللي بيثبت بالأرقام إن الأبليكيشن يستحمل الضغط العالي. الأهم مش "متوسط زمن الاستجابة"؛ الأهم هما **p95 و p99** (أبطأ 5% و 1% من الطلبات) مع مراقبة **Event-Loop Lag** في Node.js عشان تتأكد إن السيرفر مش بيتخنق.

---

## 1. Load vs Stress vs Soak Testing

| Type | Objective | PulseMesh Example |
| :--- | :--- | :--- |
| **Load Test** | Validate latency & error rate at expected peak traffic | 50 HTTP workers + 150 WebSocket users for 60s |
| **Stress Test** | Find exact saturation point & failure mode | Ramp k6 VUs `15 -> 50 -> 150 -> 500` until p99 breaches SLO |
| **Soak Test** | Catch memory leaks, unclosed sockets, pool exhaustion | Steady traffic for 1–4 hours watching `pulsemesh_memory_rss_bytes` |
| **Chaos Test** | Prove zero-downtime failover across multi-node cluster | Kill 1 Node server mid-k6 run and verify Redis + Nginx recovery |

---

## 2. Why Percentiles (`p50`, `p95`, `p99`) Beat Averages

If 99 requests finish in `2ms` and 1 request stalls for `3,000ms` (e.g., GC pause or blocking I/O), the **average is ~32ms** — hiding the fact that 1% of users waited 3 seconds!
- **p50 (Median):** Typical user experience.
- **p95:** Standard production SLO boundary (PulseMesh target: `< 200ms`).
- **p99:** Exposes tail latency spikes (DB locks, cold caches, synchronous disk writes).

---

## 3. Running the PulseMesh Load Testing Suite

### A. Pure Node HTTP Benchmarker ([`load-tests/http-load-test.js`](../../load-tests/http-load-test.js))
```powershell
cd d:\Mern-Chat-App\backend
$env:CONCURRENCY="50"; $env:DURATION_SEC="10"; $env:TARGET_PATH="/api/health"; npm run loadtest:http
```

### B. WebSocket Concurrency Harness ([`load-tests/socket-load-test.js`](../../load-tests/socket-load-test.js))
Mints `N` distinct authenticated JWTs, connects staggered WebSocket clients, and sends `presence:heartbeat` + `user:typing` bursts:
```powershell
cd d:\Mern-Chat-App\backend
$env:CLIENTS="100"; $env:DURATION_SEC="10"; $env:EVENTS_PER_CLIENT="5"; npm run loadtest:socket
```

### C. Grafana k6 Staged Script ([`load-tests/k6-chat-suite.js`](../../load-tests/k6-chat-suite.js))
Runs staged ramp-up (`15 -> 50 -> 150 VUs`) and fails CI if `p(95) >= 200ms` or `http_req_failed >= 1%`:
```powershell
docker run --rm -i grafana/k6 run - < load-tests/k6-chat-suite.js
```

---

## 4. Quick Interview Q&A

1. **Q: Why did PulseMesh need a custom `socket-load-test.js` alongside HTTP load tests?**  
   *A:* Standard HTTP benchmarks test stateless request/response throughput, whereas chat platforms hold long-lived stateful WebSocket connections in memory. Testing WebSocket handshakes, JWT auth middleware, room joins, and event-loop lag under hundreds of concurrent sockets requires a dedicated WS harness.
2. **Q: If throughput plateaus during a load test while CPU is only at 20%, what do you inspect?**  
   *A:* Node event-loop lag (`pulsemesh_event_loop_lag_ms`), MongoDB connection pool exhaustion (`maxPoolSize`), OS ephemeral port limits, or synchronous I/O.
