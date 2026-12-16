# Quick Guide 03: Communication Protocols & Live Media (REST, WebSockets, WebRTC/LiveKit SFU, gRPC & GraphQL)

> **الخلاصة بالعربي:** كـ Senior Engineer لازم تبقى عارف **إمتى تستخدم كل بروتوكول** بدل ما تحشر حاجة واحدة في كل مكان. في **PulseMesh** بنستخدم:
> - **REST (HTTP)** للـ Auth والـ CRUD والـ Sync الموثوق.
> - **WebSockets (Socket.IO)** للأحداث اللحظية (الرسائل، Typing، Presence).
> - **WebRTC + LiveKit SFU (UDP)** للصوت والفيديو ومشاركة الشاشة والبث المباشر.
> وهنا برضه هتلاقي مقارنة واضحة مع **gRPC** و **GraphQL** عشان تبقى فاهم إمتى نحتاجهم في الأنظمة الأكبر.

---

## 1. Protocol Comparison Matrix (Senior System Design)

| Protocol | Transport | Best Used For | Why NOT for Everything? |
| :--- | :--- | :--- | :--- |
| **REST (HTTP/JSON)** | TCP | Auth, CRUD, pagination, file uploads, cacheable reads | High overhead per message; no server push without polling |
| **WebSockets (Socket.IO)** | TCP (persistent) | Real-time chat events, typing, scoped presence, notifications | TCP head-of-line blocking causes jitter for live audio/video |
| **WebRTC + SFU (LiveKit)** | **UDP (SRTP)** | Voice channels, video calls, 1080p screen share, live streaming | Not meant for durable ordered text history or CRUD |
| **gRPC (Protobuf + HTTP/2)** | TCP/HTTP2 | High-throughput **internal service-to-service** RPC (e.g., Auth service ↔ Media worker) | Requires HTTP/2 + grpc-web proxy for browsers; overkill inside a Modular Monolith |
| **GraphQL** | HTTP / WS | Complex client-driven multi-entity queries across mobile/web with varying shapes | Adds N+1/DataLoader & query-cost complexity; REST + Socket.IO is faster & simpler to rate-limit/cache |

> **Why PulseMesh uses REST + Socket.IO + WebRTC/LiveKit:** Each protocol handles what it was physically designed for — no TCP head-of-line blocking on voice calls, and no fragile raw UDP reliability hacks for persisted text messages!

---

## 2. How WebRTC & LiveKit SFU Work (Phase 4 Architecture)

```mermaid
flowchart LR
    subgraph P2PMesh["P2P Mesh (Fails > 4 users)"]
        A((User A)) <--> B((User B))
        A <--> C((User C))
        B <--> C
    end

    subgraph LiveKitSFU["LiveKit SFU (Discord-Grade Scale)"]
        Host["Broadcaster / Speaker (1 Upload)"] -->|"1 Stream (Simulcast)"| SFU["LiveKit SFU (Docker + Redis)"]
        SFU -->|"RTP Forward"| V1["Viewer 1"]
        SFU -->|"RTP Forward"| V2["Viewer 2"]
        SFU -->|"Lower Layer (Adaptive)"| V3["Viewer 3 (Slow WiFi)"]
    end
```

### Key WebRTC Terms to KnowCold in Interviews
1. **SDP (Session Description Protocol):** Metadata negotiated before media flows (codecs like Opus/VP8/AV1, resolution, tracks).
2. **ICE / STUN / TURN:**
   - **STUN:** Discovers a client's public IP:port behind home NATs.
   - **TURN:** Relays encrypted SRTP media when strict corporate firewalls block direct UDP (~10–15% of users).
3. **Why SFU beats Mesh & MCU:**
   - **Mesh:** Every user uploads $N - 1$ video streams -> saturates home upload bandwidth above 4–5 participants.
   - **MCU:** Server decodes & re-encodes every video into 1 composite stream -> massive server CPU/GPU cost.
   - **SFU (LiveKit):** Each speaker uploads **1** stream (with Simulcast quality tiers), and LiveKit selectively forwards RTP packets to 100s of listeners/viewers with minimal CPU.

---

## 3. Where gRPC & GraphQL Fit If PulseMesh Scales 100x

- **When to introduce gRPC:** When we extract `modules/media` or an AI Moderation service out of our Modular Monolith into standalone microservices (e.g., Go/Rust worker ↔ Node gateway) needing strict Protobuf schemas and bi-directional streaming.
- **When to introduce GraphQL:** If we launch a public Developer API or complex mobile client that needs to aggregate Guilds + Channels + Member Roles + Recent Pins in one customizable query (backed by DataLoader to prevent N+1 queries).

---

## 4. Quick Interview Q&A

1. **Q: Why does WebRTC use UDP instead of TCP/WebSockets for voice & video?**  
   *A:* TCP guarantees ordered delivery, so a single dropped packet stalls all subsequent packets (head-of-line blocking), causing multi-second audio freezes. In live media, dropping a late frame and playing the next frame on time over UDP keeps latency under 150ms.
2. **Q: Why doesn't PulseMesh use gRPC between the React browser and Node backend today?**  
   *A:* Browsers cannot speak raw gRPC over HTTP/2 trailers without a `grpc-web` proxy (like Envoy), and our Modular Monolith keeps cross-domain calls as fast in-process function calls while exposing simple JSON REST + Socket.IO to browsers.
3. **Q: How does LiveKit authenticate a user from our Express backend?**  
   *A:* Our Express backend validates the user's JWT + Discord channel RBAC permissions, then uses `livekit-server-sdk` to mint a short-lived signed LiveKit Room JWT (`canPublish`, `canSubscribe`). The browser connects directly to LiveKit using that scoped token.
