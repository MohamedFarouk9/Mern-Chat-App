/**
 * PulseMesh WebSocket Concurrency Load Tester
 * Resolves dependencies from `backend/package.json` via `createRequire` so it works
 * regardless of the caller's working directory. Mints N distinct authenticated JWTs,
 * connects staggered WebSocket clients, emits heartbeat/typing bursts, and reports
 * handshake latency percentiles and sustained event throughput.
 */

import path from "path";
import { createRequire } from "module";
import { performance } from "perf_hooks";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const requireFromBackend = createRequire(
  new URL("../backend/package.json", import.meta.url)
);

const dotenv = requireFromBackend("dotenv");
const jwt = requireFromBackend("jsonwebtoken");
const { io } = requireFromBackend("socket.io-client");

dotenv.config({ path: path.resolve(__dirname, "../backend/.env") });

/**
 * Computes a nearest-rank percentile from ascending sorted numbers.
 *
 * @param {number[]} sorted - Ascending latency numbers.
 * @param {number} p - Target percentile [0..100].
 * @returns {number}
 */
function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Number(sorted[idx].toFixed(2));
}

/**
 * Sleeps for `ms` milliseconds using a non-blocking timer.
 *
 * @param {number} ms - Delay duration.
 * @returns {Promise<void>}
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Mints a synthetic access JWT for virtual load-test user `index`.
 *
 * @param {number} index - Virtual client index.
 * @param {string} secret - JWT signing secret matching backend JWT_SECRET.
 * @returns {string} Signed access JWT.
 */
function mintVirtualUserToken(index, secret) {
  const hexSuffix = index.toString(16).padStart(8, "0");
  const syntheticUserId = `6500000000000000${hexSuffix}`;
  return jwt.sign(
    {
      userId: syntheticUserId,
      email: `loaduser${index}@pulsemesh.test`,
      type: "access",
    },
    secret,
    {
      expiresIn: "1h",
      issuer: "pulsemesh",
      audience: "web",
    }
  );
}

/**
 * Runs the Socket.IO concurrency load benchmark configured via:
 * SOCKET_URL, CLIENTS, DURATION_SEC, EVENTS_PER_CLIENT, JWT_SECRET.
 *
 * @returns {Promise<void>}
 */
export async function runSocketLoadTest() {
  const socketUrl = process.env.SOCKET_URL || "http://127.0.0.1:5000";
  const clientCount = Math.max(1, parseInt(process.env.CLIENTS || "100", 10));
  const durationSec = Math.max(1, parseInt(process.env.DURATION_SEC || "10", 10));
  const eventsPerClient = Math.max(
    1,
    parseInt(process.env.EVENTS_PER_CLIENT || "5", 10)
  );
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    throw new Error(
      "JWT_SECRET is required to mint Socket.IO auth tokens (set env or backend/.env)"
    );
  }

  console.log(`\n⚡ Starting PulseMesh Socket.IO Load Test`);
  console.log(`   Target       : ${socketUrl}`);
  console.log(`   Clients      : ${clientCount}`);
  console.log(`   Hold Window  : ${durationSec}s`);
  console.log(`   Events/Client: ${eventsPerClient}\n`);

  /** @type {number[]} */
  const handshakeLatencies = [];
  /** @type {import("socket.io-client").Socket[]} */
  const sockets = [];
  let connectedCount = 0;
  let peakConnected = 0;
  let connectErrors = 0;
  let totalEventsEmitted = 0;

  const batchSize = 25;
  const connectStartAll = performance.now();

  for (let offset = 0; offset < clientCount; offset += batchSize) {
    const batchEnd = Math.min(clientCount, offset + batchSize);
    const batchPromises = [];

    for (let i = offset; i < batchEnd; i += 1) {
      batchPromises.push(
        new Promise((resolve) => {
          const token = mintVirtualUserToken(i, jwtSecret);
          const startedAt = performance.now();

          const socket = io(socketUrl, {
            auth: { token },
            transports: ["websocket"],
            reconnection: false,
            timeout: 8000,
          });

          let settled = false;
          const finish = () => {
            if (!settled) {
              settled = true;
              resolve();
            }
          };

          socket.on("connect", () => {
            handshakeLatencies.push(performance.now() - startedAt);
            connectedCount += 1;
            if (connectedCount > peakConnected) {
              peakConnected = connectedCount;
            }
            sockets.push(socket);
            finish();
          });

          socket.on("connect_error", () => {
            connectErrors += 1;
            socket.close();
            finish();
          });

          setTimeout(finish, 8500);
        })
      );
    }

    await Promise.all(batchPromises);
    await sleep(40);
  }

  // Emit presence:heartbeat and user:typing bursts across connected virtual sockets
  const burstStart = performance.now();
  const intervalMs = Math.max(100, Math.floor((durationSec * 1000) / eventsPerClient));

  for (let round = 0; round < eventsPerClient; round += 1) {
    for (let idx = 0; idx < sockets.length; idx += 1) {
      const sock = sockets[idx];
      if (!sock.connected) continue;

      sock.emit("presence:heartbeat");
      sock.emit("user:typing", {
        conversationId: "650000000000000000000001",
        receiverId: `6500000000000000${((idx + 1) % clientCount).toString(16).padStart(8, "0")}`,
      });
      totalEventsEmitted += 2;
    }
    await sleep(intervalMs);
  }

  const totalRunSec = (performance.now() - connectStartAll) / 1000;
  const burstSec = Math.max(0.001, (performance.now() - burstStart) / 1000);

  // Cleanly disconnect all virtual sockets
  sockets.forEach((s) => s.disconnect());

  const sorted = [...handshakeLatencies].sort((a, b) => a - b);
  const avgHandshake =
    sorted.length > 0
      ? Number((sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(2))
      : 0;
  const errorRatePct = Number(((connectErrors / clientCount) * 100).toFixed(2));

  const summary = {
    socketUrl,
    requestedClients: clientCount,
    peakConnected,
    connectErrors,
    errorRatePct,
    totalEventsEmitted,
    eventsPerSec: Number((totalEventsEmitted / burstSec).toFixed(2)),
    totalDurationSec: Number(totalRunSec.toFixed(2)),
    handshakeLatencyMs: {
      min: sorted[0] ? Number(sorted[0].toFixed(2)) : 0,
      avg: avgHandshake,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      max: sorted.length > 0 ? Number(sorted[sorted.length - 1].toFixed(2)) : 0,
    },
  };

  console.log("📊 Socket.IO Load Test Results:");
  console.log(JSON.stringify(summary, null, 2));

  if (errorRatePct > 5) {
    console.error(`❌ Socket error rate ${errorRatePct}% exceeded 5% SLO threshold`);
    process.exitCode = 1;
  }
}

runSocketLoadTest();
