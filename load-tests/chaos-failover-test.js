// PulseMesh Phase 7 Chaos Failover Benchmark Harness
// Validates sustained HTTP throughput and WebSocket reconnection resilience while killing
// an active API node mid-load-test behind a sticky reverse proxy.
//
// Usage:
//   node ../load-tests/chaos-failover-test.js
//   node ../load-tests/chaos-failover-test.js --mode=docker --target=http://localhost:8080

import http from "node:http";
import net from "node:net";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";

const requireFromBackend = createRequire(new URL("../backend/package.json", import.meta.url));
const { io: createSocketClient } = requireFromBackend("socket.io-client");

const { createApp } = await import("../backend/src/app.js");
const { initSocket } = await import("../backend/src/gateway/socketGateway.js");

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [k, v] = arg.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  })
);

const MODE = args.mode || "local";
const TARGET_URL = args.target || "http://localhost:8080";
const DURATION_MS = Number(args.durationMs || 3200);
const CHAOS_AT_MS = Number(args.chaosAtMs || 1200);
const HTTP_CONCURRENCY = Number(args.concurrency || 16);
const WS_CLIENTS = Number(args.wsClients || 10);

/**
 * Computes FNV-1a sticky index matching Nginx `ip_hash` routing behavior.
 *
 * @param {string} key - Client routing key.
 * @param {number} count - Healthy backend count.
 * @returns {number} Selected upstream index.
 */
function pickStickyIndex(key, count) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % count;
}

/**
 * Computes an interpolated percentile over a sorted array of latency numbers.
 *
 * @param {number[]} sorted - Ascending array of millisecond values.
 * @param {number} p - Percentile in `[0, 100]`.
 * @returns {number} Rounded percentile value.
 */
function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

/**
 * Creates a self-contained in-process cluster (`api-1`, `api-2`, sticky proxy)
 * for repeatable local chaos engineering benchmarks without requiring external daemons.
 *
 * @returns {Promise<object>} Local cluster control handle.
 */
async function startLocalChaosCluster() {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "chaos-benchmark-secret-min-32-chars!!";
  process.env.REDIS_DISABLED = "true";

  const nodes = [];
  for (const instanceId of ["api-1", "api-2"]) {
    let draining = false;
    const app = createApp({
      instanceId: () => instanceId,
      isDraining: () => draining,
    });
    const server = http.createServer(app);
    const io = await initSocket(server);
    app.set("io", io);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = /** @type {import("net").AddressInfo} */ (server.address()).port;
    nodes.push({
      id: instanceId,
      port,
      server,
      io,
      active: true,
      setDraining: (v) => {
        draining = Boolean(v);
      },
      async kill() {
        draining = true;
        this.active = false;
        this.io.disconnectSockets(true);
        await new Promise((resolve) => this.io.close(() => resolve()));
        this.server.closeAllConnections?.();
        await new Promise((resolve) => this.server.close(() => resolve()));
      },
    });
  }

  const activeTunnels = new Set();

  const orderedCandidates = (req) => {
    const key = String(req.headers["x-client-key"] || req.socket?.remoteAddress || "default");
    const healthy = nodes.filter((n) => n.active);
    if (!healthy.length) return [];
    const start = pickStickyIndex(key, healthy.length);
    return healthy.map((_, offset) => healthy[(start + offset) % healthy.length]);
  };

  const forward = (req, res, body, candidates, idx) => {
    if (idx >= candidates.length) {
      res.writeHead(502);
      res.end("Bad Gateway");
      return;
    }
    const target = candidates[idx];
    const upReq = http.request(
      {
        hostname: "127.0.0.1",
        port: target.port,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (upRes) => {
        if ([502, 503, 504].includes(upRes.statusCode || 0) && idx + 1 < candidates.length) {
          upRes.resume();
          forward(req, res, body, candidates, idx + 1);
          return;
        }
        res.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(res);
      }
    );
    upReq.on("error", () => forward(req, res, body, candidates, idx + 1));
    if (body.length) upReq.write(body);
    upReq.end();
  };

  const proxy = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => forward(req, res, Buffer.concat(chunks), orderedCandidates(req), 0));
  });

  proxy.on("upgrade", (req, clientSocket, head) => {
    const candidates = orderedCandidates(req);
    const connectAt = (idx) => {
      if (idx >= candidates.length) {
        clientSocket.destroy();
        return;
      }
      const target = candidates[idx];
      const upSocket = net.connect(target.port, "127.0.0.1", () => {
        const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
        for (let i = 0; i < req.rawHeaders.length; i += 2) {
          lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
        }
        upSocket.write(`${lines.join("\r\n")}\r\n\r\n`);
        if (head?.length) upSocket.write(head);

        const rec = { targetId: target.id, clientSocket, upSocket };
        activeTunnels.add(rec);
        const drop = () => {
          activeTunnels.delete(rec);
          clientSocket.destroy();
          upSocket.destroy();
        };
        clientSocket.once("close", drop);
        upSocket.once("close", drop);
        upSocket.once("error", drop);
        clientSocket.once("error", drop);
        upSocket.pipe(clientSocket);
        clientSocket.pipe(upSocket);
      });
      upSocket.once("error", () => {
        upSocket.destroy();
        connectAt(idx + 1);
      });
    };
    connectAt(0);
  });

  await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const proxyPort = /** @type {import("net").AddressInfo} */ (proxy.address()).port;

  return {
    baseUrl: `http://127.0.0.1:${proxyPort}`,
    async triggerChaosKill() {
      const node1 = nodes[0];
      node1.active = false;
      for (const tunnel of Array.from(activeTunnels)) {
        if (tunnel.targetId === "api-1") {
          activeTunnels.delete(tunnel);
          tunnel.upSocket.destroy();
          tunnel.clientSocket.destroy();
        }
      }
      await node1.kill();
    },
    async teardown() {
      for (const tunnel of Array.from(activeTunnels)) {
        tunnel.upSocket.destroy();
        tunnel.clientSocket.destroy();
      }
      proxy.closeAllConnections?.();
      await new Promise((resolve) => proxy.close(() => resolve()));
      await Promise.allSettled(nodes.map((n) => n.kill()));
    },
  };
}

/**
 * Executes the live Chaos Failover benchmark and prints structured metrics.
 *
 * @returns {Promise<void>}
 */
async function runChaosBenchmark() {
  const cluster = MODE === "local" ? await startLocalChaosCluster() : null;
  const baseUrl = cluster ? cluster.baseUrl : TARGET_URL;

  console.log(`\n🔥 PulseMesh Chaos Failover Benchmark (${MODE} mode -> ${baseUrl})`);
  console.log(
    `   HTTP concurrency=${HTTP_CONCURRENCY}, WS clients=${WS_CLIENTS}, chaosKillAt=${CHAOS_AT_MS}ms, duration=${DURATION_MS}ms`
  );

  // Pick a client key that hashes strictly to node 0 (`api-1`) so sockets experience the crash
  let primaryKey = "ws-chaos-0";
  for (let i = 0; i < 40; i += 1) {
    if (pickStickyIndex(`ws-chaos-${i}`, 2) === 0) {
      primaryKey = `ws-chaos-${i}`;
      break;
    }
  }

  const sockets = [];
  const reconnectLatenciesMs = [];
  let reconnectedCount = 0;

  try {
    // 1. Connect WS clients pinned to api-1 before chaos
    for (let i = 0; i < WS_CLIENTS; i += 1) {
      const sock = createSocketClient(baseUrl, {
        auth: { widgetKey: "pulsemesh-chaos-load" },
        transports: ["polling", "websocket"],
        reconnectionDelay: 25,
        reconnectionDelayMax: 100,
        extraHeaders: { "x-client-key": primaryKey },
      });
      sockets.push(sock);
    }

    await Promise.all(
      sockets.map(
        (s) =>
          new Promise((res, rej) => {
            s.once("connect", res);
            s.once("connect_error", rej);
          })
      )
    );

    const metrics = {
      preKillOk: 0,
      postKillOk: 0,
      httpErrors: 0,
      latenciesMs: [],
      instanceCounts: {},
    };

    const startTime = performance.now();
    const endTime = startTime + DURATION_MS;
    let chaosTriggered = false;
    let chaosKilledAt = 0;

    // Schedule node kill mid-flight
    const chaosTimer = setTimeout(async () => {
      chaosTriggered = true;
      const killStart = performance.now();
      for (const sock of sockets) {
        sock.once("disconnect", () => {
          const disconnectAt = performance.now();
          sock.once("connect", () => {
            reconnectedCount += 1;
            reconnectLatenciesMs.push(performance.now() - disconnectAt);
          });
        });
      }

      if (cluster) {
        await cluster.triggerChaosKill();
      } else {
        console.log("   [docker mode] Execute `docker kill pulsemesh-api-1` manually to test live kill");
      }
      chaosKilledAt = performance.now() - killStart;
    }, CHAOS_AT_MS);

    // 2. Drive continuous HTTP requests across pre-kill, mid-kill, and post-kill windows
    const worker = async (workerId) => {
      while (performance.now() < endTime) {
        const reqStart = performance.now();
        try {
          const res = await fetch(`${baseUrl}/api/health`, {
            headers: { "x-client-key": `http-worker-${workerId}` },
          });
          const elapsed = performance.now() - reqStart;
          metrics.latenciesMs.push(elapsed);
          const inst = res.headers.get("x-pulsemesh-instance") || "unknown";
          metrics.instanceCounts[inst] = (metrics.instanceCounts[inst] || 0) + 1;

          if (res.ok) {
            if (chaosTriggered) metrics.postKillOk += 1;
            else metrics.preKillOk += 1;
          } else {
            metrics.httpErrors += 1;
          }
        } catch {
          metrics.httpErrors += 1;
        }
      }
    };

    await Promise.all(Array.from({ length: HTTP_CONCURRENCY }, (_, i) => worker(i)));
    clearTimeout(chaosTimer);

    // Give any trailing WS reconnects up to 500ms if duration ended right after kill
    const waitStart = performance.now();
    while (reconnectedCount < WS_CLIENTS && performance.now() - waitStart < 1500) {
      await new Promise((r) => setTimeout(r, 50));
    }

    const totalOk = metrics.preKillOk + metrics.postKillOk;
    const totalRequests = totalOk + metrics.httpErrors;
    const actualSeconds = (performance.now() - startTime) / 1000;
    const sortedLat = [...metrics.latenciesMs].sort((a, b) => a - b);
    const sortedReconnect = [...reconnectLatenciesMs].sort((a, b) => a - b);

    console.log("\n=== PulseMesh Chaos Failover Report ===");
    console.log(`Total HTTP Requests    : ${totalRequests}`);
    console.log(`Pre-Kill / Post-Kill   : ${metrics.preKillOk} ok / ${metrics.postKillOk} ok`);
    console.log(`HTTP Errors (5xx/drop) : ${metrics.httpErrors} (${((metrics.httpErrors / Math.max(1, totalRequests)) * 100).toFixed(2)}%)`);
    console.log(`Sustained Throughput   : ${(totalOk / actualSeconds).toFixed(1)} req/s`);
    console.log(`HTTP Latency p50/p95/p99: ${percentile(sortedLat, 50)}ms / ${percentile(sortedLat, 95)}ms / ${percentile(sortedLat, 99)}ms`);
    console.log(`Node Kill Teardown     : ${chaosKilledAt.toFixed(1)}ms`);
    console.log(`WS Reconnect Success   : ${reconnectedCount}/${WS_CLIENTS} (${((reconnectedCount / WS_CLIENTS) * 100).toFixed(0)}%)`);
    console.log(`WS Reconnect p50 / p95 : ${percentile(sortedReconnect, 50)}ms / ${percentile(sortedReconnect, 95)}ms`);
    console.log(`Instance Distribution  : ${JSON.stringify(metrics.instanceCounts)}`);
    console.log("=======================================\n");

    if (metrics.httpErrors > 0 || (MODE === "local" && reconnectedCount < WS_CLIENTS)) {
      process.exitCode = 1;
    }
  } finally {
    sockets.forEach((s) => s.disconnect());
    if (cluster) {
      await cluster.teardown();
    }
  }
}

await runChaosBenchmark();
