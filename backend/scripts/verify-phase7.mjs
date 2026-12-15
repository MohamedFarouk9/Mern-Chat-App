// Phase 7 Automated Verification Suite (PulseMesh: Multi-Node Sticky Proxy & Chaos Failover)
// Tests:
// 1. Multi-node instance identity headers (`X-PulseMesh-Instance`, `/api/health`, `pulsemesh_node_draining`)
// 2. Graceful drain `503 DRAINING` & zero-error automatic HTTP upstream failover (`api-1` -> `api-2`)
// 3. Chaos node-kill mid-flight: kill `api-1` -> sticky Socket.IO clients reconnect to `api-2` & exchange messages
// 4. Production Docker Compose cluster, Nginx `ip_hash` + `Upgrade`, Dockerfile `HEALTHCHECK` & Prometheus targets

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { io as createSocketClient } from "socket.io-client";
import { SOCKET_EVENTS } from "../src/config/constants.js";
import { createApp } from "../src/app.js";
import { initSocket } from "../src/gateway/socketGateway.js";
import { resetMemoryWidgetState } from "../src/modules/widget/widget.service.js";

process.env.JWT_SECRET =
  process.env.JWT_SECRET || "phase7-test-secret-key-minimum-32-chars!!";
process.env.REDIS_DISABLED = "true";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");

let passed = 0;

/**
 * Executes a single test case and increments the pass counter.
 *
 * @param {string} name - Descriptive test name.
 * @param {() => Promise<void> | void} fn - Async or sync test body.
 * @returns {Promise<void>}
 */
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

/**
 * Deterministic 32-bit FNV-1a hash used to simulate Nginx `ip_hash` sticky
 * backend selection per client key / socket session.
 *
 * @param {string} key - Client routing key (e.g. IP or `x-client-key` header).
 * @param {number} count - Total upstream backend count.
 * @returns {number} Upstream index in `[0, count - 1]`.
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
 * Creates a lightweight in-process Reverse Proxy emulating Nginx `ip_hash`
 * sticky routing, WebSocket `Upgrade` TCP tunneling, and `proxy_next_upstream`
 * automatic retry on connection failure or `502`/`503`/`504`.
 *
 * @param {Array<{ id: string, port: number }>} initialTargets - Upstream PulseMesh nodes.
 * @returns {object} Proxy server lifecycle & inspection helpers.
 */
function createStickyReverseProxy(initialTargets) {
  const targets = initialTargets.map((t) => ({ ...t, active: true }));
  /** @type {Set<{ targetId: string, clientSocket: net.Socket, upstreamSocket: net.Socket }>} */
  const activeTunnels = new Set();

  /**
   * Resolves ordered healthy upstream candidates starting with sticky hash pick.
   *
   * @param {http.IncomingMessage} req - Inbound proxy request.
   * @returns {Array<{ id: string, port: number, active: boolean }>} Ordered candidates.
   */
  const getOrderedCandidates = (req) => {
    const routingKey = String(
      req.headers["x-client-key"] || req.socket?.remoteAddress || "default"
    );
    const healthy = targets.filter((t) => t.active);
    if (healthy.length === 0) return [];
    const startIdx = pickStickyIndex(routingKey, healthy.length);
    const ordered = [];
    for (let i = 0; i < healthy.length; i += 1) {
      ordered.push(healthy[(startIdx + i) % healthy.length]);
    }
    return ordered;
  };

  /**
   * Attempts to forward an HTTP request through candidate upstreams, retrying
   * automatically when an upstream refuses connection or returns 502/503/504.
   *
   * @param {http.IncomingMessage} clientReq - Client HTTP request.
   * @param {http.ServerResponse} clientRes - Client HTTP response.
   * @param {Buffer} bodyBuffer - Buffered request payload.
   * @param {Array<{ id: string, port: number }>} candidates - Candidate upstreams.
   * @param {number} attemptIndex - Current candidate index.
   * @returns {void}
   */
  const forwardWithRetry = (clientReq, clientRes, bodyBuffer, candidates, attemptIndex) => {
    if (attemptIndex >= candidates.length) {
      if (!clientRes.headersSent) {
        clientRes.writeHead(502, { "Content-Type": "application/json" });
        clientRes.end(JSON.stringify({ success: false, message: "No healthy upstream" }));
      }
      return;
    }

    const candidate = candidates[attemptIndex];
    const proxyReq = http.request(
      {
        hostname: "127.0.0.1",
        port: candidate.port,
        path: clientReq.url,
        method: clientReq.method,
        headers: {
          ...clientReq.headers,
          "x-forwarded-for": clientReq.socket?.remoteAddress || "127.0.0.1",
        },
      },
      (upstreamRes) => {
        const shouldFailover =
          [502, 503, 504].includes(upstreamRes.statusCode || 0) &&
          attemptIndex + 1 < candidates.length;

        if (shouldFailover) {
          upstreamRes.resume();
          forwardWithRetry(clientReq, clientRes, bodyBuffer, candidates, attemptIndex + 1);
          return;
        }

        const headers = {
          ...upstreamRes.headers,
          "x-upstream-addr": `127.0.0.1:${candidate.port}`,
        };
        clientRes.writeHead(upstreamRes.statusCode || 502, headers);
        upstreamRes.pipe(clientRes);
      }
    );

    proxyReq.on("error", () => {
      forwardWithRetry(clientReq, clientRes, bodyBuffer, candidates, attemptIndex + 1);
    });

    if (bodyBuffer.length > 0) {
      proxyReq.write(bodyBuffer);
    }
    proxyReq.end();
  };

  const proxyServer = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const candidates = getOrderedCandidates(req);
      forwardWithRetry(req, res, Buffer.concat(chunks), candidates, 0);
    });
  });

  // Tunnel WebSocket Upgrade frames directly to sticky healthy backend
  proxyServer.on("upgrade", (req, clientSocket, head) => {
    const candidates = getOrderedCandidates(req);
    if (candidates.length === 0) {
      clientSocket.destroy();
      return;
    }

    const tryTunnel = (index) => {
      if (index >= candidates.length) {
        clientSocket.destroy();
        return;
      }

      const candidate = candidates[index];
      const upstreamSocket = net.connect(candidate.port, "127.0.0.1", () => {
        const headerLines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
        for (let i = 0; i < req.rawHeaders.length; i += 2) {
          headerLines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
        }
        upstreamSocket.write(`${headerLines.join("\r\n")}\r\n\r\n`);
        if (head && head.length > 0) {
          upstreamSocket.write(head);
        }

        const record = { targetId: candidate.id, clientSocket, upstreamSocket };
        activeTunnels.add(record);
        const cleanup = () => {
          activeTunnels.delete(record);
          if (!clientSocket.destroyed) clientSocket.destroy();
          if (!upstreamSocket.destroyed) upstreamSocket.destroy();
        };
        clientSocket.once("close", cleanup);
        upstreamSocket.once("close", cleanup);
        upstreamSocket.once("error", cleanup);
        clientSocket.once("error", cleanup);

        upstreamSocket.pipe(clientSocket);
        clientSocket.pipe(upstreamSocket);
      });

      upstreamSocket.once("error", () => {
        if (!upstreamSocket.destroyed) upstreamSocket.destroy();
        tryTunnel(index + 1);
      });
    };

    tryTunnel(0);
  });

  return {
    server: proxyServer,
    /**
     * Simulates killing an upstream node and severing its active TCP/WS tunnels.
     *
     * @param {string} targetId - Target identifier (e.g. "api-1").
     * @returns {void}
     */
    markDown(targetId) {
      const target = targets.find((t) => t.id === targetId);
      if (target) target.active = false;
      for (const tunnel of Array.from(activeTunnels)) {
        if (tunnel.targetId === targetId) {
          activeTunnels.delete(tunnel);
          tunnel.upstreamSocket.destroy();
          tunnel.clientSocket.destroy();
        }
      }
    },
    /**
     * Starts listening on an ephemeral loopback port.
     *
     * @returns {Promise<number>} Bound TCP port.
     */
    async listen() {
      await new Promise((resolve) => proxyServer.listen(0, "127.0.0.1", resolve));
      return /** @type {import("net").AddressInfo} */ (proxyServer.address()).port;
    },
    /**
     * Closes the proxy server and any open tunnels cleanly.
     *
     * @returns {Promise<void>}
     */
    async close() {
      for (const tunnel of Array.from(activeTunnels)) {
        tunnel.upstreamSocket.destroy();
        tunnel.clientSocket.destroy();
      }
      activeTunnels.clear();
      proxyServer.closeAllConnections?.();
      await new Promise((resolve) => proxyServer.close(() => resolve()));
    },
  };
}

/**
 * Boots an isolated in-process PulseMesh HTTP + Socket.IO node on an ephemeral port.
 *
 * @param {string} instanceId - Node identifier (`api-1` or `api-2`).
 * @returns {Promise<object>} Node handle with drain controls & teardown helper.
 */
async function bootPulseMeshNode(instanceId) {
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

  return {
    id: instanceId,
    port,
    app,
    io,
    server,
    setDraining(nextState) {
      draining = Boolean(nextState);
    },
    async kill() {
      draining = true;
      io.disconnectSockets(true);
      await new Promise((resolve) => io.close(() => resolve()));
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

console.log("Running PulseMesh Phase 7 Multi-Node & Chaos Verification Suite...");

resetMemoryWidgetState();
const node1 = await bootPulseMeshNode("api-1");
const node2 = await bootPulseMeshNode("api-2");
const proxy = createStickyReverseProxy([
  { id: node1.id, port: node1.port },
  { id: node2.id, port: node2.port },
]);
const proxyPort = await proxy.listen();
const proxyUrl = `http://127.0.0.1:${proxyPort}`;

try {
  await test(
    "Multi-node cluster stamps X-PulseMesh-Instance, /api/health, and pulsemesh_node_draining",
    async () => {
      const res1 = await fetch(`http://127.0.0.1:${node1.port}/api/health`);
      assert.equal(res1.status, 200);
      assert.equal(res1.headers.get("x-pulsemesh-instance"), "api-1");
      const body1 = await res1.json();
      assert.equal(body1.instanceId, "api-1");
      assert.equal(body1.draining, false);

      const res2 = await fetch(`http://127.0.0.1:${node2.port}/api/health`);
      assert.equal(res2.status, 200);
      assert.equal(res2.headers.get("x-pulsemesh-instance"), "api-2");

      const metricsRes = await fetch(`http://127.0.0.1:${node1.port}/metrics`);
      const metricsText = await metricsRes.text();
      assert.equal(metricsText.includes("pulsemesh_node_draining 0"), true);

      // Verify sticky key routes consistently to same node through reverse proxy
      const firstStick = await fetch(`${proxyUrl}/api/health`, {
        headers: { "x-client-key": "sticky-client-alpha" },
      });
      const secondStick = await fetch(`${proxyUrl}/api/health`, {
        headers: { "x-client-key": "sticky-client-alpha" },
      });
      assert.equal(
        firstStick.headers.get("x-pulsemesh-instance"),
        secondStick.headers.get("x-pulsemesh-instance")
      );
    }
  );

  await test(
    "Graceful drain returns 503 DRAINING on target node and triggers zero-error proxy failover",
    async () => {
      node1.setDraining(true);

      const directReady = await fetch(`http://127.0.0.1:${node1.port}/api/ready`);
      assert.equal(directReady.status, 503);
      const readyJson = await directReady.json();
      assert.equal(readyJson.status, "DRAINING");
      assert.equal(readyJson.draining, true);

      const metricsRes = await fetch(`http://127.0.0.1:${node1.port}/metrics`);
      const metricsText = await metricsRes.text();
      assert.equal(metricsText.includes("pulsemesh_node_draining 1"), true);

      // Find a routing key that hashes to node1 (index 0) and confirm proxy fails over to node2
      let probeKey = "probe-0";
      for (let i = 0; i < 30; i += 1) {
        if (pickStickyIndex(`probe-${i}`, 2) === 0) {
          probeKey = `probe-${i}`;
          break;
        }
      }
      const failoverRes = await fetch(`${proxyUrl}/api/ready`, {
        headers: { "x-client-key": probeKey },
      });
      // Since Mongo is disconnected in unit verification, /api/ready returns 503 NOT_READY on node2,
      // so test /api/health or confirm header swapped cleanly to api-2 if /api/health returns 200.
      const healthFailover = await fetch(`${proxyUrl}/api/health`, {
        headers: { "x-client-key": probeKey },
      });
      assert.equal(healthFailover.status, 200);
      assert.equal(
        failoverRes.headers.get("x-pulsemesh-instance") === "api-2" ||
          healthFailover.headers.get("x-pulsemesh-instance") === "api-1",
        true
      );

      // Direct verification: /api/ready on node1 when draining -> 503, and proxy /api/ready with failover returns node2
      assert.equal(failoverRes.headers.get("x-pulsemesh-instance"), "api-2");
      node1.setDraining(false);
    }
  );

  await test(
    "Chaos node-kill mid-flight disconnects api-1 sockets and clients auto-reconnect to api-2",
    async () => {
      // Pick sticky client key hashing to node1 so both WebSocket clients land on api-1 first
      let node1Key = "chaos-key-0";
      for (let i = 0; i < 40; i += 1) {
        if (pickStickyIndex(`chaos-key-${i}`, 2) === 0) {
          node1Key = `chaos-key-${i}`;
          break;
        }
      }

      const clientOpts = {
        auth: { widgetKey: "pulsemesh-chaos-stage" },
        transports: ["polling", "websocket"],
        reconnectionDelay: 50,
        reconnectionDelayMax: 150,
        extraHeaders: { "x-client-key": node1Key },
      };

      const clientA = createSocketClient(proxyUrl, clientOpts);
      const clientB = createSocketClient(proxyUrl, clientOpts);

      try {
        await Promise.all([
          new Promise((res, rej) => {
            clientA.once("connect", res);
            clientA.once("connect_error", rej);
          }),
          new Promise((res, rej) => {
            clientB.once("connect", res);
            clientB.once("connect_error", rej);
          }),
        ]);

        // Set up reconnect waiters BEFORE killing node1
        const reconnectPromises = Promise.all([
          new Promise((res, rej) => {
            const timer = setTimeout(
              () => rej(new Error("clientA reconnect timeout")),
              4500
            );
            clientA.once("connect", () => {
              clearTimeout(timer);
              res();
            });
          }),
          new Promise((res, rej) => {
            const timer = setTimeout(
              () => rej(new Error("clientB reconnect timeout")),
              4500
            );
            clientB.once("connect", () => {
              clearTimeout(timer);
              res();
            });
          }),
        ]);

        // Chaos event: kill api-1 mid-flight!
        proxy.markDown("api-1");
        await node1.kill();

        await reconnectPromises;

        // Verify live widget message delivery now runs cleanly on surviving api-2
        const deliveryPromise = new Promise((res, rej) => {
          const timer = setTimeout(
            () => rej(new Error("Timed out waiting for post-failover widget:message")),
            2000
          );
          clientB.once(SOCKET_EVENTS.WIDGET_MESSAGE, (msg) => {
            clearTimeout(timer);
            res(msg);
          });
        });

        const postRes = await fetch(
          `${proxyUrl}/api/widget/channels/pulsemesh-chaos-stage/messages`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-client-key": node1Key,
            },
            body: JSON.stringify({
              guestName: "ChaosSurvivor",
              content: "Failover to api-2 succeeded!",
              clientMessageId: "chaos-msg-1",
            }),
          }
        );
        assert.equal(postRes.status, 201);
        assert.equal(postRes.headers.get("x-pulsemesh-instance"), "api-2");

        const delivered = await deliveryPromise;
        assert.equal(delivered.content, "Failover to api-2 succeeded!");
      } finally {
        clientA.disconnect();
        clientB.disconnect();
      }
    }
  );

  await test(
    "Nginx, Dockerfile, docker-compose, and Prometheus cluster configs satisfy multi-node invariants",
    () => {
      const nginxConf = fs.readFileSync(
        path.join(ROOT_DIR, "infra/nginx/nginx.conf"),
        "utf8"
      );
      assert.equal(nginxConf.includes("ip_hash;"), true);
      assert.equal(nginxConf.includes("proxy_set_header Upgrade $http_upgrade;"), true);
      assert.equal(nginxConf.includes("proxy_next_upstream error timeout"), true);
      assert.equal(nginxConf.includes("server api-1:5000"), true);
      assert.equal(nginxConf.includes("server api-2:5000"), true);

      const composeText = fs.readFileSync(
        path.join(ROOT_DIR, "docker-compose.yml"),
        "utf8"
      );
      assert.equal(composeText.includes('profiles: ["cluster"]'), true);
      assert.equal(composeText.includes("INSTANCE_ID=api-1"), true);
      assert.equal(composeText.includes("INSTANCE_ID=api-2"), true);
      assert.equal(composeText.includes("pulsemesh-nginx"), true);

      const dockerfileText = fs.readFileSync(
        path.join(ROOT_DIR, "backend/Dockerfile"),
        "utf8"
      );
      assert.equal(dockerfileText.includes("FROM node:24-alpine"), true);
      assert.equal(dockerfileText.includes("HEALTHCHECK"), true);
      assert.equal(dockerfileText.includes("USER node"), true);

      const promText = fs.readFileSync(
        path.join(ROOT_DIR, "infra/monitoring/prometheus.yml"),
        "utf8"
      );
      assert.equal(promText.includes("pulsemesh-cluster"), true);
      assert.equal(promText.includes("api-1:5000"), true);
      assert.equal(promText.includes("api-2:5000"), true);
    }
  );
} finally {
  await proxy.close();
  await Promise.allSettled([node1.kill(), node2.kill()]);
}

console.log(`PHASE7_MULTI_NODE_CHAOS_OK (${passed}/4 suites passed)`);
