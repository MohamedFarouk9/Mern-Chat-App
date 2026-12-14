// Phase 3 Automated Verification Suite (PulseMesh Backend)
// Tests:
// 1. 64-bit Bitfield RBAC engine (`BigInt` flags, channel allow/deny overwrites, owner/ADMIN bypass)
// 2. Hot-Room Backpressure Engine (100ms frame coalescing saving N-1 broadcasts + priority load shedding)
// 3. Distributed Idempotency look-aside store (`clientMessageId` deduplication)
// 4. Async Job Queue + Exponential Backoff Retries + Dead-Letter Queue (DLQ)
// 5. Live Express 5 + Socket.IO ephemeral integration test (`/api/health`, `/metrics`, room batching)

import assert from "node:assert/strict";
import http from "node:http";
import { io as createSocketClient } from "socket.io-client";
import { SOCKET_EVENTS } from "../src/config/constants.js";
import { generateAccessToken } from "../src/shared/utils/tokenUtil.js";
import {
  ALL_PERMISSIONS,
  assertPermission,
  computeEffectivePermissions,
  describePermissions,
  hasPermission,
  parsePermissions,
  PERMISSIONS,
  ROLE_PRESETS,
  serializePermissions,
} from "../src/modules/guilds/permissions.js";
import {
  createRoomCoalescer,
  getBackpressureMetrics,
  LOAD_TIERS,
  roomCoalescer,
  shouldShedEvent,
} from "../src/gateway/backpressureEngine.js";
import {
  clearMemoryIdempotency,
  getIdempotentRecord,
  saveIdempotentRecord,
} from "../src/infra/idempotency.js";
import { JobQueueManager } from "../src/infra/queue.js";
import { createApp } from "../src/app.js";
import { initSocket } from "../src/gateway/socketGateway.js";

// Ensure deterministic secret & offline-safe test run
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "phase3-test-secret-key-minimum-32-chars!!";
process.env.REDIS_DISABLED = "true";

let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log("Running PulseMesh Phase 3 Backend Verification Suite...");

await test("Bitfield RBAC computes roles, channel allow/deny overwrites, and Admin/Owner bypass", () => {
  const guildRoles = [
    { key: "everyone", permissions: serializePermissions(ROLE_PRESETS.EVERYONE) },
    { key: "moderator", permissions: serializePermissions(ROLE_PRESETS.MODERATOR) },
    { key: "admin", permissions: serializePermissions(ROLE_PRESETS.ADMIN) },
  ];

  // Channel denies SEND_MESSAGES for @everyone, re-allows it for moderator
  const channelOverwrites = [
    {
      roleKey: "everyone",
      deny: serializePermissions(PERMISSIONS.SEND_MESSAGES),
      allow: "0",
    },
    {
      roleKey: "moderator",
      allow: serializePermissions(PERMISSIONS.SEND_MESSAGES),
      deny: "0",
    },
  ];

  const memberMask = computeEffectivePermissions({
    isOwner: false,
    memberRoleKeys: ["everyone"],
    guildRoles,
    channelOverwrites,
  });
  assert.equal(hasPermission(memberMask, PERMISSIONS.VIEW_CHANNEL), true);
  assert.equal(hasPermission(memberMask, PERMISSIONS.SEND_MESSAGES), false);
  assert.throws(
    () => assertPermission(memberMask, PERMISSIONS.SEND_MESSAGES, "SEND_MESSAGES"),
    /Missing required guild permission: SEND_MESSAGES/
  );

  const modMask = computeEffectivePermissions({
    isOwner: false,
    memberRoleKeys: ["everyone", "moderator"],
    guildRoles,
    channelOverwrites,
  });
  assert.equal(hasPermission(modMask, PERMISSIONS.SEND_MESSAGES), true);
  assert.equal(hasPermission(modMask, PERMISSIONS.MANAGE_CHANNELS), true);

  const ownerMask = computeEffectivePermissions({ isOwner: true });
  assert.equal(ownerMask, ALL_PERMISSIONS);
  assert.equal(parsePermissions(serializePermissions(ownerMask)), ownerMask);
  assert.equal(describePermissions(ownerMask).includes("ADMINISTRATOR"), true);
});

await test("RoomCoalescer batches burst frames inside 100ms window and protects critical messages", async () => {
  const emitted = [];
  const coalescer = createRoomCoalescer({
    windowMs: 60,
    maxBatchSize: 50,
    emitter: (roomKey, eventName, payload) =>
      emitted.push({ roomKey, eventName, payload }),
  });

  // Burst 25 messages into channel:hot-stage inside < 60ms
  for (let i = 1; i <= 25; i += 1) {
    coalescer.enqueue({
      roomKey: "channel:hot-stage",
      item: { seq: i, content: `Burst #${i}` },
    });
  }

  await new Promise((r) => setTimeout(r, 95));
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].eventName, SOCKET_EVENTS.CHANNEL_MESSAGE_BATCH);
  assert.equal(emitted[0].payload.batchSize, 25);
  assert.equal(emitted[0].payload.items.length, 25);

  // Single message emits backward-compatible single event
  coalescer.enqueue({
    roomKey: "channel:quiet-room",
    item: { seq: 1, content: "Single hello" },
  });
  await new Promise((r) => setTimeout(r, 95));
  assert.equal(emitted.length, 2);
  assert.equal(emitted[1].eventName, SOCKET_EVENTS.CHANNEL_MESSAGE);

  // Priority load shedding under synthetic event-loop lag
  assert.equal(shouldShedEvent("critical", 150), false);
  assert.equal(shouldShedEvent("ephemeral", 10), false);
  assert.equal(shouldShedEvent("ephemeral", 45), true);
  assert.equal(shouldShedEvent("low", 45), false);
  assert.equal(shouldShedEvent("low", 95), true);

  const metrics = getBackpressureMetrics();
  assert.equal(metrics.eventsSaved >= 24, true);
  assert.equal(metrics.loadTier in LOAD_TIERS, true);
});

await test("Idempotency store caches and retrieves records by clientMessageId", async () => {
  clearMemoryIdempotency();
  const miss = await getIdempotentRecord("dm", "user-1", "req-uuid-123");
  assert.equal(miss, null);

  await saveIdempotentRecord("dm", "user-1", "req-uuid-123", {
    _id: "msg-999",
    seq: 7,
    content: "Zero-drop test",
  });

  const hit = await getIdempotentRecord("dm", "user-1", "req-uuid-123");
  assert.equal(hit?._id, "msg-999");
  assert.equal(hit?.seq, 7);
  clearMemoryIdempotency();
});

await test("JobQueueManager executes async jobs, retries transient failures, and routes exhaustion to DLQ", async () => {
  const queue = new JobQueueManager({ defaultAttempts: 3, backoffMs: 15 });

  let flakyTries = 0;
  queue.registerHandler("job:flaky", async (data) => {
    flakyTries += 1;
    if (flakyTries < 2) {
      throw new Error("Transient SMTP timeout");
    }
    return { deliveredTo: data.email };
  });

  queue.registerHandler("job:always-fail", async () => {
    throw new Error("Permanent bounce 550");
  });

  await queue.enqueue("job:flaky", { email: "dev@pulsemesh.io" }, {
    waitForMemoryCompletion: true,
  });
  await queue.enqueue("job:always-fail", { email: "bad@pulsemesh.io" }, {
    waitForMemoryCompletion: true,
  });

  const stats = queue.getMetrics();
  assert.equal(stats.driver, "memory");
  assert.equal(stats.enqueued, 2);
  assert.equal(stats.completed, 1);
  assert.equal(stats.retried >= 3, true);
  assert.equal(stats.failed, 1);
  assert.equal(stats.dlqSize, 1);
  assert.equal(queue.getDeadLetterJobs()[0].jobName, "job:always-fail");
});

await test("Live Express 5 + Socket.IO server exposes Phase 3 Prometheus metrics and delivers coalesced room batches", async () => {
  const app = createApp();
  const server = http.createServer(app);
  const io = await initSocket(server);
  app.set("io", io);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const token = generateAccessToken("507f1f77bcf86cd799439011", "phase3@pulsemesh.io");
    const socket = createSocketClient(baseUrl, {
      auth: { token },
      transports: ["websocket"],
    });

    await new Promise((resolve, reject) => {
      socket.on("connect", resolve);
      socket.on("connect_error", reject);
    });

    const roomChannelId = "507f1f77bcf86cd799439099";
    socket.emit(SOCKET_EVENTS.CHANNEL_JOIN, { channelId: roomChannelId });
    await new Promise((r) => setTimeout(r, 30));

    const batchPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for coalesced batch")),
        1500
      );
      socket.once(SOCKET_EVENTS.CHANNEL_MESSAGE_BATCH, (payload) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });

    for (let i = 1; i <= 5; i += 1) {
      roomCoalescer.enqueue({
        roomKey: `channel:${roomChannelId}`,
        item: { seq: i, content: `Live batched msg ${i}` },
      });
    }

    const batchPayload = await batchPromise;
    assert.equal(batchPayload.batchSize, 5);
    assert.equal(batchPayload.items.length, 5);

    const metricsRes = await fetch(`${baseUrl}/metrics`);
    assert.equal(metricsRes.status, 200);
    const promText = await metricsRes.text();
    assert.equal(promText.includes("pulsemesh_backpressure_load_tier"), true);
    assert.equal(promText.includes("pulsemesh_queue_jobs_total"), true);

    socket.disconnect();
  } finally {
    roomCoalescer.flushAll();
    await new Promise((resolve) => io.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
  }
});

console.log(`PHASE3_VERIFICATION_OK (${passed} suites passed)`);
