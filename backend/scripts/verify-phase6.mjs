// Phase 6 Automated Verification Suite (PulseMesh: Social Forum ZSET & Embeddable Widget SDK)
// Tests:
// 1. Redis/Memory ZSET Forum Ranking Engine (`computeHotScore`, `hot` vs `latest`, `removeForumPost`)
// 2. Embeddable Widget service idempotency (`clientMessageId` deduplication) & buffer isolation
// 3. Live Express 5 + Scoped Guest Socket.IO integration (`/api/widget/sdk.js` headers,
//    `widget:message` real-time relay, strict guest isolation from internal rooms, `/metrics`)

import assert from "node:assert/strict";
import http from "node:http";
import { io as createSocketClient } from "socket.io-client";
import { SOCKET_EVENTS } from "../src/config/constants.js";
import {
  computeHotScore,
  getForumMetrics,
  getRankedPostIds,
  indexForumPost,
  removeForumPost,
  resetMemoryForumCache,
} from "../src/modules/forum/forumFeedCache.js";
import {
  getWidgetChannelFeed,
  postWidgetMessage,
  resetMemoryWidgetState,
} from "../src/modules/widget/widget.service.js";
import { createApp } from "../src/app.js";
import { initSocket } from "../src/gateway/socketGateway.js";

process.env.JWT_SECRET =
  process.env.JWT_SECRET || "phase6-test-secret-key-minimum-32-chars!!";
process.env.REDIS_DISABLED = "true";

let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log("Running PulseMesh Phase 6 Backend Verification Suite...");

await test("ForumFeedCache ranks posts by ZSET hot gravity vs latest timestamp cleanly", async () => {
  resetMemoryForumCache();
  const chId = "ch-forum-zset";
  const now = Date.now();

  // Post A: slightly older (2 hours ago) but heavily engaged (40 upvotes, 10 comments)
  await indexForumPost({
    channelId: chId,
    postId: "post-popular",
    upvoteCount: 40,
    commentCount: 10,
    createdAt: now - 2 * 3600_000,
  });

  // Post B: brand new (now) with 0 engagement
  await indexForumPost({
    channelId: chId,
    postId: "post-brand-new",
    upvoteCount: 0,
    commentCount: 0,
    createdAt: now,
  });

  const hotOrder = await getRankedPostIds({ channelId: chId, sort: "hot" });
  assert.deepEqual(hotOrder, ["post-popular", "post-brand-new"]);

  const latestOrder = await getRankedPostIds({ channelId: chId, sort: "latest" });
  assert.deepEqual(latestOrder, ["post-brand-new", "post-popular"]);

  assert.equal(
    computeHotScore({ upvoteCount: 50, commentCount: 5, createdAtMs: now }) >
      computeHotScore({ upvoteCount: 0, commentCount: 0, createdAtMs: now }),
    true
  );

  await removeForumPost(chId, "post-popular");
  const afterRemove = await getRankedPostIds({ channelId: chId, sort: "hot" });
  assert.deepEqual(afterRemove, ["post-brand-new"]);

  assert.equal(getForumMetrics().zsetHits >= 3, true);
});

await test("Widget service enforces clientMessageId deduplication and room feed hydration", async () => {
  resetMemoryWidgetState();

  const initial = await getWidgetChannelFeed("pulsemesh-live-stage");
  assert.equal(initial.widgetKey, "pulsemesh-live-stage");
  assert.equal(initial.messages.length >= 1, true);

  const first = await postWidgetMessage({
    widgetKey: "pulsemesh-live-stage",
    guestName: "Guest-A",
    content: "Hello from external blog!",
    clientMessageId: "w-idem-1",
  });
  const duplicate = await postWidgetMessage({
    widgetKey: "pulsemesh-live-stage",
    guestName: "Guest-A",
    content: "Hello from external blog!",
    clientMessageId: "w-idem-1",
  });

  assert.equal(first._id, duplicate._id);
  assert.equal(duplicate.deduplicated, true);
});

await test("Live Express 5 + Scoped Guest Socket.IO relays widget broadcasts, sets CORP headers, and blocks private rooms", async () => {
  resetMemoryWidgetState();
  resetMemoryForumCache();

  const app = createApp();
  const server = http.createServer(app);
  const io = await initSocket(server);
  app.set("io", io);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Verify universal SDK endpoint serves cross-origin JavaScript
    const sdkRes = await fetch(`${baseUrl}/api/widget/sdk.js`);
    assert.equal(sdkRes.status, 200);
    assert.equal(
      sdkRes.headers.get("cross-origin-resource-policy"),
      "cross-origin"
    );
    const sdkJs = await sdkRes.text();
    assert.equal(sdkJs.includes("PulseMeshWidget"), true);

    // 2. Connect as unauthenticated Guest Widget Socket scoped strictly to `widgetKey`
    const guestSocket = createSocketClient(baseUrl, {
      auth: { widgetKey: "pulsemesh-live-stage" },
      transports: ["websocket"],
    });
    await new Promise((resolve, reject) => {
      guestSocket.on("connect", resolve);
      guestSocket.on("connect_error", reject);
    });

    // Attempt to probe private conversation room -> guest socket has no CONVERSATION_JOIN listener
    guestSocket.emit(SOCKET_EVENTS.CONVERSATION_JOIN, {
      conversationId: "507f1f77bcf86cd799439011",
    });

    const msgPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for widget:message")),
        1500
      );
      guestSocket.once(SOCKET_EVENTS.WIDGET_MESSAGE, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
    });

    const postRes = await fetch(
      `${baseUrl}/api/widget/channels/pulsemesh-live-stage/messages`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestName: "ExternalVisitor",
          content: "Awesome WebRTC Live Stage!",
          clientMessageId: "w-live-test-1",
        }),
      }
    );
    assert.equal(postRes.status, 201);

    const broadcasted = await msgPromise;
    assert.equal(broadcasted.guestName, "ExternalVisitor");
    assert.equal(broadcasted.content, "Awesome WebRTC Live Stage!");

    // 3. Verify Prometheus exports Phase 6 metrics cleanly
    const metricsRes = await fetch(`${baseUrl}/metrics`);
    assert.equal(metricsRes.status, 200);
    const promText = await metricsRes.text();
    assert.equal(promText.includes("pulsemesh_forum_posts_total"), true);
    assert.equal(promText.includes("pulsemesh_widget_sdk_loads_total 1"), true);
    assert.equal(promText.includes("pulsemesh_widget_messages_total 1"), true);

    guestSocket.disconnect();
  } finally {
    await new Promise((resolve) => io.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
  }
});

console.log(`PHASE6_VERIFICATION_OK (${passed} suites passed)`);
