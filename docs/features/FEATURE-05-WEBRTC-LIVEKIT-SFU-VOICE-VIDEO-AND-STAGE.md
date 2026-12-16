# Feature 05: Real-Time Voice, Video, 1080p60 Screen Share & Go-Live Stage (WebRTC + LiveKit SFU)

> **Public Overview:** Engineered Discord-grade live voice, video, 1080p60 screen sharing, and moderated Go-Live Stage broadcasts powered by a **self-hosted LiveKit WebRTC SFU** clustered over **Redis**, **RBAC Bitfield-scoped JWT grants**, cryptographic **SHA-256 Webhook synchronization**, **Simulcast layers**, and dynamic on-demand `livekit-client` code-splitting.

---

## 1. LiveKit SFU Signaling & Media Flow

```mermaid
sequenceDiagram
    participant U as React Client (livekit-client)
    participant API as Express Gateway (/api/media)
    participant RBAC as Guild Bitfield RBAC + RoomState
    participant LK as Self-Hosted LiveKit SFU (Docker)
    participant IO as Socket.IO + Redis Adapter

    U->>API: POST /api/media/token { scope: "channel", channelId }
    API->>RBAC: Evaluate SPEAK / STREAM / Promoted Stage Speaker
    RBAC-->>API: speaker (canPublish=true) OR audience (canPublish=false)
    API-->>U: HS256 Room JWT + ws://127.0.0.1:7880
    U->>LK: WebRTC ICE/DTLS Connect (Simulcast + 1080p60 Screen Share)
    LK->>API: POST /api/media/webhook (Authorization JWT + SHA-256 rawBody)
    API->>IO: Broadcast media:roster-updated & sync Channel.participants
    IO-->>U: Real-time participant tiles + Stage Raised Hands + Screen badges
```

---

## 2. SOLID Principles & Design Patterns Applied (What, Why & Benefit)

| Principle / Pattern | Where Applied | Why We Used It | Engineering Benefit |
| :--- | :--- | :--- | :--- |
| **Capability Token Security (Least Privilege)** | [`livekitAuth.js`](../../backend/src/modules/media/livekitAuth.js) + [`media.service.js`](../../backend/src/modules/media/media.service.js) | Never trust UI buttons alone to stop audience viewers from unmuting in a Stage room | SFU enforces `canPublish: false` and `canPublishSources: ["microphone"]` cryptographically inside the JWT |
| **Adapter + Liskov Substitution** | [`livekitClientAdapter.js`](../../frontend/src/core/media/livekitClientAdapter.js) & [`mediaRoomState.js`](../../backend/src/modules/media/mediaRoomState.js) | Local machines without LiveKit Docker shouldn't crash UI previews, and Redis shouldn't be mandatory for single-node tests | Identical room state & media UI work seamlessly against Docker LiveKit + Redis OR in-memory local preview fallback |
| **Cryptographic Webhook Integrity** | [`livekitAuth.js`](../../backend/src/modules/media/livekitAuth.js) (`verifyLiveKitWebhook`) + [`app.js`](../../backend/src/app.js) (`req.rawBody`) | Abrupt browser tab closes skip REST `POST /leave`; webhooks are exposed endpoints that attackers could spoof | Verifies both HS256 JWT issuer and constant-time SHA-256 of exact raw bytes before mutating room rosters |
| **Dynamic Code Splitting** | [`livekitClientAdapter.js`](../../frontend/src/core/media/livekitClientAdapter.js) (`await import('livekit-client')`) | `livekit-client` is ~571 kB raw (~150 kB gzip) due to full WebRTC SDP/Simulcast state machines | Users chatting in DMs pay **0 bytes** for WebRTC until actually entering a Voice, Video, or Stage call |

---

## 3. Deep Recruiter & Staff-Engineer Interview Q&A (15 Questions)

1. **Q: Why choose a Selective Forwarding Unit (LiveKit SFU) instead of Mesh P2P WebRTC or an MCU?**  
   *A:* In Mesh P2P, every participant encodes and uploads $N-1$ copies ($O(N^2)$ bandwidth), failing past 4–5 users. In an MCU, the server decodes, composites, and re-encodes every video feed (massive CPU cost). An **SFU** lets each publisher upload **1 stream** (or 1 Simulcast stack) while the SFU forwards UDP packets to 100s of subscribers without expensive server transcoding.

2. **Q: How does Simulcast work in LiveKit for mixed client bandwidths?**  
   *A:* The publisher sends multiple spatial/bitrate encodings (e.g., 180p, 360p, 720p). With `adaptiveStream: true` and `dynacast: true`, LiveKit monitors each viewer's tile size and packet loss and forwards only the lowest sufficient layer — pausing high-bitrate layers entirely if nobody is subscribing to them.

3. **Q: Why must Express capture `req.rawBody` before `JSON.parse()` for LiveKit webhook verification?**  
   *A:* LiveKit signs a SHA-256 hash of the **exact UTF-8 HTTP request bytes** inside the webhook JWT's `sha256` claim. Re-serializing `JSON.stringify(req.body)` can alter whitespace or key formatting and break valid signatures! Also LiveKit sends `Content-Type: application/webhook+json`, so `express.json({ type: ["application/json", "application/webhook+json"] })` is mandatory.

4. **Q: Why compare webhook SHA-256 digests with `crypto.timingSafeEqual` instead of `===`?**  
   *A:* Standard string comparison (`===`) short-circuits on the first mismatched byte, which theoretically leaks timing side-channel information. `timingSafeEqual` compares equal-length buffers in constant time.

5. **Q: How do Stage Channels enforce moderated Audience -> Speaker promotion?**  
   *A:* Regular members in a `stage` channel receive `canPublish: false` (`role: "audience"`). Clicking Raise Hand calls `POST /api/media/rooms/:channelId/hand`. A moderator with `MANAGE_CHANNELS` calls `POST /promote`, adding the user to `media:room:<room>:speakers` and emitting `media:stage-speaker-promoted` so the client refreshes its LiveKit token with `canPublish: true`.

6. **Q: What prevents a caller with `SPEAK` but NOT `STREAM` permission from broadcasting their screen anyway?**  
   *A:* `issueMediaToken` sets `canPublishSources: ["microphone"]` when `hasPermission(mask, PERMISSIONS.STREAM)` is false, so LiveKit's SFU server rejects `camera` and `screen_share` SDP offers even from a modified browser client.

7. **Q: Why does a Voice/Stage system still need STUN and TURN servers (`port 3478`) even when using an SFU?**  
   *A:* Corporate firewalls and symmetric NATs often block direct UDP traffic between browsers and the SFU media ports (`50000-50060`). **STUN** discovers public reflexive IP/port pairs, while **TURN** relays encrypted RTP packets over UDP/TCP port 3478 as a last resort so calls connect reliably everywhere.

8. **Q: Why bound Docker LiveKit's UDP port range (`50000-50060`) locally?**  
   *A:* Opening thousands of individual port mappings (`50000-60000`) in Docker Desktop on Windows consumes huge host memory and slows container startup. A 61-port range easily supports multi-user demos without crashing Docker networking.

9. **Q: Why use `mongoose.connection.readyState === 1` before fire-and-forget Mongo updates in webhooks/disconnect handlers?**  
   *A:* Mongoose buffers queries for 10 seconds when disconnected! Guarding best-effort `Channel.findByIdAndUpdate()` calls ensures webhook/test handlers resolve immediately in <20ms even if MongoDB is intentionally offline during isolated smoke tests.

10. **Q: How did you implement Active Speaker detection efficiently without server round-trips?**  
    *A:* Two layers complement each other: Web Audio's native `AnalyserNode` computes local RMS volume locally at 140ms intervals (cleaned up on unmount via `AudioContext.close()`), while LiveKit's `RoomEvent.ActiveSpeakersChanged` delivers aggregated multi-speaker activity from the SFU audio-level RTP headers.

11. **Q: Why did `verify-phase4.mjs` dynamically test both `application/webhook+json` signature acceptance AND body tampering rejection?**  
    *A:* Testing only happy paths misses subtle bugs like middleware stripping `rawBody` or missing custom `Content-Type` headers. Sending both a signed request and a 1-word tampered body proves end-to-end cryptographic verification.

12. **Q: Why share `pulsemesh-redis` with LiveKit in `infra/livekit/livekit.yaml`?**  
    *A:* Multi-node LiveKit deployments use Redis Pub/Sub to coordinate room routing across multiple SFU servers, reusing the exact Redis backbone already managed by PulseMesh.

13. **Q: How does `livekitClientAdapter.js` avoid slowing down users who never enter Voice/Video calls?**  
    *A:* By calling `await import('livekit-client')` dynamically inside `connectToLiveKitRoom()`, Rollup/Vite splits the 150 KB gzipped LiveKit bundle into an on-demand chunk fetched strictly when a user joins a call.

14. **Q: How do you handle abrupt client tab closes where the user never clicks "Leave Stage"?**  
    *A:* LiveKit detects ICE/DTLS heartbeat timeout and sends `participant_left` (and `room_finished` once empty) to `/api/media/webhook`, clearing stale participants from Redis (`media:room:*`), MongoDB (`Channel.participants`), and connected UI sidebars automatically.

15. **Q: Why encode `1920x1080@60fps` inside `SCREEN_SHARE_1080P60_CONSTRAINTS` AND pass `screenShareEncoding: VideoPresets.h1080.encoding`?**  
    *A:* `getDisplayMedia` constraints control capture fidelity from the OS compositor, while `screenShareEncoding` instructs LiveKit's WebRTC encoder/SFU to prioritize crisp text sharpness and higher bitrate ceilings suited for code & dashboard sharing.

---

## 4. LinkedIn Post Outline
- **Hook:** *"P2P WebRTC collapses past 4 users. Here is how I built Discord Voice, 1080p60 Screen Share & Moderated Live Stages on Self-Hosted LiveKit SFU."*
- **Core Takeaways:**
  1. SFU + Simulcast topology (`1` upload -> `N` adaptive viewers).
  2. RBAC Bitfield -> LiveKit capability JWT (`canPublishSources`, Stage audience vs promoted speaker).
  3. Cryptographic LiveKit SHA-256 webhooks with raw HTTP byte verification.
  4. On-demand lazy `livekit-client` bundling (`1.09s` Vite 8 build).
