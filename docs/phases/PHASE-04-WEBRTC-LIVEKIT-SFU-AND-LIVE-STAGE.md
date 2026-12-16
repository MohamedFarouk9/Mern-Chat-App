# Phase 4 Engineering Log — Real-Time Voice, Video, 1080p60 Screen Share & Go-Live Stage (LiveKit WebRTC SFU)

- **Date:** 2026-12-14
- **Status:** `[x] COMPLETED` (kept cleanly uncommitted in working tree as requested)
- **Feature Docs & Guide:**
  - [FEATURE-05-WEBRTC-LIVEKIT-SFU-VOICE-VIDEO-AND-STAGE.md](../features/FEATURE-05-WEBRTC-LIVEKIT-SFU-VOICE-VIDEO-AND-STAGE.md)
  - [11-LIVEKIT-SFU-TOKENS-WEBHOOKS-AND-SIMULCAST.md](../guides/11-LIVEKIT-SFU-TOKENS-WEBHOOKS-AND-SIMULCAST.md)

---

## 1. Objective
Connect PulseMesh's frontend Voice/Video/Stage surfaces to a real, self-hosted **LiveKit WebRTC SFU** backend:
1. Provision LiveKit Server + embedded TURN/STUN + Redis room clustering in Docker Compose (`--profile media`).
2. Build `backend/src/modules/media/` to enforce Bitfield RBAC (`SPEAK`, `STREAM`, `MANAGE_CHANNELS`), Stage speaker vs audience capabilities (`canPublish`, `canPublishSources`), Stage Raise-Hand queues, and Speaker Promotion.
3. Implement cryptographic **LiveKit Webhook Verification** (HS256 JWT + constant-time SHA-256 of exact raw HTTP request bytes).
4. Wire `livekit-client` in `frontend/` using lazy code-splitting, Simulcast video, 1080p60 screen-share constraints, Web Audio Active Speaker detection, and seamless fallback when Docker LiveKit is offline locally.

---

## 2. Files Added & Modified

### Docker Infrastructure, Env & Constants
- [`infra/livekit/livekit.yaml`](../../infra/livekit/livekit.yaml) **(NEW)** — Self-hosted LiveKit config wired to `redis:6379`, embedded UDP TURN on `3478`, ICE port range `50000-50060`, and webhook target `http://host.docker.internal:5000/api/media/webhook`.
- [`docker-compose.yml`](../../docker-compose.yml) — Added `livekit` service under `profiles: ["media"]`.
- [`backend/.env.example`](../../backend/.env.example) & [`backend/src/config/envConfig.js`](../../backend/src/config/envConfig.js) — Added `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (`>= 32` chars check).
- [`backend/src/config/constants.js`](../../backend/src/config/constants.js) — Added `API_ENDPOINTS.MEDIA` and `MEDIA_*` Socket.IO events.

### Backend Media Module, Express Raw Webhook & Metrics
- [`backend/src/modules/media/livekitAuth.js`](../../backend/src/modules/media/livekitAuth.js) **(NEW)** — `mintLiveKitRoomToken()` and constant-time SHA-256 `verifyLiveKitWebhook()`.
- [`backend/src/modules/media/mediaRoomState.js`](../../backend/src/modules/media/mediaRoomState.js) **(NEW)** — Redis Hashes/Sets (`2h` TTL) + memory fallback managing participants, raised hands, promoted speakers, and live SFU metrics.
- [`backend/src/modules/media/media.service.js`](../../backend/src/modules/media/media.service.js), [`media.controller.js`](../../backend/src/modules/media/media.controller.js), [`media.routes.js`](../../backend/src/modules/media/media.routes.js) **(NEW)** — `POST /api/media/token`, `GET /api/media/rooms/:roomName`, `POST /api/media/rooms/:channelId/hand`, `POST /api/media/rooms/:channelId/promote`, `POST /api/media/leave`, `POST /api/media/webhook`.
- [`backend/src/shared/utils/validators.js`](../../backend/src/shared/utils/validators.js) & [`validator.js`](../../backend/src/shared/middleware/validator.js) — Added Joi schemas for media token, hand raise, speaker promotion, and room leave.
- [`backend/src/app.js`](../../backend/src/app.js), [`backend/src/infra/metrics.js`](../../backend/src/infra/metrics.js), [`backend/src/gateway/socketGateway.js`](../../backend/src/gateway/socketGateway.js) — Added `application/webhook+json` parsing + `req.rawBody` capture, `/api/media` mount, `pulsemesh_media_*` Prometheus metrics, and `media:active-speaker` / `media:call-invite` Socket.IO relays.

### Frontend LiveKit SFU Adapter & UI Wiring
- [`frontend/package.json`](../../frontend/package.json) — Installed `livekit-client`.
- [`frontend/src/services/api/mediaApi.js`](../../frontend/src/services/api/mediaApi.js) **(NEW)** & [`frontend/src/core/media/livekitClientAdapter.js`](../../frontend/src/core/media/livekitClientAdapter.js) **(NEW)** — Lazy-imported `livekit-client` Simulcast adapter + `SCREEN_SHARE_1080P60_CONSTRAINTS` + `createAudioLevelMonitor()`.
- [`frontend/src/components/live/LiveMediaStage.jsx`](../../frontend/src/components/live/LiveMediaStage.jsx) & [`LiveStagePreviewModal.jsx`](../../frontend/src/components/live/LiveStagePreviewModal.jsx) — Added SFU token handshake, `LiveKit SFU` status badge, Active Speaker ring, `1920x1080@60fps` screen-share requests, Stage **Raise Hand**, and Moderator **Promote to Speaker** controls.

### Automated Verification
- [`backend/scripts/verify-phase4.mjs`](../../backend/scripts/verify-phase4.mjs) **(NEW)** & [`backend/scripts/run-tests.mjs`](../../backend/scripts/run-tests.mjs) **(NEW)** — Sequential Phase 3 + Phase 4 test runner wired into `backend/package.json` `npm test`.

---

## 3. Exact Measured Verification Outputs

| Check | Command | Exact Result |
| :--- | :--- | :--- |
| **JS/MJS Syntax Check** | `Get-ChildItem backend/src,backend/scripts,load-tests` -> `node --check` | `SYNTAX_CHECK_OK` |
| **Backend Suites (Phase 3 + 4)** | `cd backend; npm test` | **`PHASE3_VERIFICATION_OK (5 suites passed)`** + **`PHASE4_VERIFICATION_OK (4 suites passed)`** |
| **Frontend Core Unit Tests** | `cd frontend; npm test` | **`PHASE5C_CORE_UNIT_TESTS_OK (7 suites passed)`** |
| **Frontend Production Build** | `cd frontend; npm run build` (`vite v8.0.8`) | **`2243 modules transformed`**, **`built in 1.09s`**, `livekit-client.esm` dynamically split into on-demand chunk (`150.48 kB` gzip) |
