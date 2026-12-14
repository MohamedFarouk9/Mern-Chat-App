// Phase 4 Automated Verification Suite (PulseMesh Backend: LiveKit WebRTC SFU)
// Tests:
// 1. LiveKit HS256 JWT minting (Speaker vs Stage Audience canPublish: false vs Screen Share grants)
// 2. LiveKit Webhook HS256 + SHA-256 verification (valid accepted, tampered body rejected 401)
// 3. Distributed Media Room Roster + Stage Raise-Hand + Speaker Promotion state transitions
// 4. Live Express 5 + Socket.IO webhook integration (`application/webhook+json` -> Socket.IO broadcast & `/metrics`)

import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import jwt from "jsonwebtoken";
import { io as createSocketClient } from "socket.io-client";
import { SOCKET_EVENTS } from "../src/config/constants.js";
import { generateAccessToken } from "../src/shared/utils/tokenUtil.js";
import {
  getLiveKitConfig,
  mintLiveKitRoomToken,
  verifyLiveKitWebhook,
} from "../src/modules/media/livekitAuth.js";
import {
  getMediaMetrics,
  getRoomSnapshot,
  isPromotedSpeaker,
  joinRoomParticipant,
  leaveRoomParticipant,
  promoteStageSpeaker,
  resetMemoryMediaState,
  setHandRaised,
} from "../src/modules/media/mediaRoomState.js";
import { createApp } from "../src/app.js";
import { initSocket } from "../src/gateway/socketGateway.js";

process.env.JWT_SECRET =
  process.env.JWT_SECRET || "phase4-test-secret-key-minimum-32-chars!!";
process.env.REDIS_DISABLED = "true";

let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

/** Helper to sign a realistic LiveKit webhook HTTP request (`Authorization` + JSON body). */
function signWebhookPayload(payloadObj) {
  const rawJson = JSON.stringify(payloadObj);
  const { apiKey, apiSecret } = getLiveKitConfig();
  const sha256 = crypto.createHash("sha256").update(rawJson, "utf8").digest("base64");
  const authToken = jwt.sign({ sha256 }, apiSecret, {
    algorithm: "HS256",
    issuer: apiKey,
    expiresIn: 300,
  });
  return { rawJson, authHeader: `Bearer ${authToken}` };
}

console.log("Running PulseMesh Phase 4 Backend Verification Suite...");

await test("LiveKit token minter encodes RBAC Speaker vs Stage Audience grants cleanly", () => {
  const { apiSecret } = getLiveKitConfig();

  const speaker = mintLiveKitRoomToken({
    identity: "user-speaker-1",
    name: "Mohamed Host",
    roomName: "guild:g1:channel:stage1",
    canPublish: true,
    canPublishSources: ["microphone", "camera", "screen_share", "screen_share_audio"],
  });
  const decodedSpeaker = jwt.verify(speaker.token, apiSecret);
  assert.equal(decodedSpeaker.video.roomJoin, true);
  assert.equal(decodedSpeaker.video.canPublish, true);
  assert.equal(decodedSpeaker.video.canPublishSources.includes("screen_share"), true);

  const audience = mintLiveKitRoomToken({
    identity: "user-viewer-2",
    name: "Stage Viewer",
    roomName: "guild:g1:channel:stage1",
    canPublish: false,
    canSubscribe: true,
  });
  const decodedAudience = jwt.verify(audience.token, apiSecret);
  assert.equal(decodedAudience.video.canPublish, false);
  assert.equal(decodedAudience.video.canSubscribe, true);
});

await test("LiveKit webhook verifier validates raw SHA-256 digest and rejects tampered bodies", () => {
  const eventPayload = {
    event: "participant_joined",
    room: { name: "guild:g1:channel:voice1" },
    participant: { identity: "u-1", name: "Alex" },
  };
  const { rawJson, authHeader } = signWebhookPayload(eventPayload);

  const verified = verifyLiveKitWebhook({ authHeader, rawBody: rawJson });
  assert.equal(verified.event, "participant_joined");
  assert.equal(verified.participant.identity, "u-1");

  const tamperedBody = rawJson.replace("Alex", "Mallory");
  assert.throws(
    () => verifyLiveKitWebhook({ authHeader, rawBody: tamperedBody }),
    /SHA-256 body integrity/
  );
});

await test("MediaRoomState manages participants, Stage Raise Hand, and Speaker Promotion", async () => {
  resetMemoryMediaState();
  const room = "guild:g1:channel:stage-main";

  await joinRoomParticipant(room, {
    userId: "u-viewer",
    name: "Sara",
    handle: "sara_eng",
    role: "audience",
  });
  const hands = await setHandRaised(room, "u-viewer", true);
  assert.deepEqual(hands, ["u-viewer"]);

  const promoted = await promoteStageSpeaker(room, "u-viewer", true);
  assert.equal(promoted.promotedSpeakers.includes("u-viewer"), true);
  assert.equal(await isPromotedSpeaker(room, "u-viewer"), true);

  const snapAfterPromote = await getRoomSnapshot(room);
  assert.equal(snapAfterPromote.raisedHands.length, 0);
  assert.equal(snapAfterPromote.participants[0].role, "speaker");

  await leaveRoomParticipant(room, "u-viewer");
  const snapAfterLeave = await getRoomSnapshot(room);
  assert.equal(snapAfterLeave.participants.length, 0);
});

await test("Live Express 5 + Socket.IO server processes signed LiveKit webhooks and exports Prometheus media metrics", async () => {
  resetMemoryMediaState();
  const app = createApp();
  const server = http.createServer(app);
  const io = await initSocket(server);
  app.set("io", io);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const channelId = "507f1f77bcf86cd799439088";
    const roomName = `guild:507f1f77bcf86cd799439077:channel:${channelId}`;
    const token = generateAccessToken("507f1f77bcf86cd799439011", "phase4@pulsemesh.io");

    const socket = createSocketClient(baseUrl, {
      auth: { token },
      transports: ["websocket"],
    });
    await new Promise((resolve, reject) => {
      socket.on("connect", resolve);
      socket.on("connect_error", reject);
    });

    socket.emit(SOCKET_EVENTS.CHANNEL_JOIN, { channelId });
    await new Promise((r) => setTimeout(r, 30));

    const rosterPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for media:roster-updated")),
        1500
      );
      socket.once(SOCKET_EVENTS.MEDIA_ROSTER_UPDATED, (snap) => {
        clearTimeout(timer);
        resolve(snap);
      });
    });

    const hookPayload = {
      event: "participant_joined",
      room: { name: roomName },
      participant: {
        identity: "507f1f77bcf86cd799439022",
        name: "Omar SRE",
        metadata: JSON.stringify({ username: "omar_sre", role: "speaker" }),
      },
    };
    const { rawJson, authHeader } = signWebhookPayload(hookPayload);

    const hookRes = await fetch(`${baseUrl}/api/media/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/webhook+json",
        Authorization: authHeader,
      },
      body: rawJson,
    });
    assert.equal(hookRes.status, 200);

    const roster = await rosterPromise;
    assert.equal(roster.roomName, roomName);
    assert.equal(roster.participants[0].name, "Omar SRE");

    const metricsRes = await fetch(`${baseUrl}/metrics`);
    assert.equal(metricsRes.status, 200);
    const promText = await metricsRes.text();
    assert.equal(promText.includes("pulsemesh_media_active_rooms 1"), true);
    assert.equal(promText.includes("pulsemesh_media_webhooks_total 1"), true);

    const summary = await getMediaMetrics();
    assert.equal(summary.webhooksProcessed, 1);

    socket.disconnect();
  } finally {
    await new Promise((resolve) => io.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
  }
});

console.log(`PHASE4_VERIFICATION_OK (${passed} suites passed)`);
