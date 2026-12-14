# Guide 11: LiveKit SFU, RBAC Room JWTs, Webhooks & Simulcast

> **5-Minute Revision Guide** covering how PulseMesh pairs RBAC Bitfields with self-hosted **LiveKit WebRTC SFU** (`livekit.yaml` + Redis + TURN), HS256 capability JWTs, raw-body SHA-256 webhooks, and dynamic `livekit-client` bundling.

---

## 1. End-to-End SFU Token & Webhook Architecture

```mermaid
flowchart TB
    Perm["64-Bit Guild Permissions (SPEAK / STREAM / MANAGE_CHANNELS)"] --> Token["mintLiveKitRoomToken() HS256 JWT"]
    Token --> Client["React livekit-client (Simulcast + 1080p60 Screen Share)"]
    Client <-->|"UDP / ICE / TURN 3478"| LiveKit["LiveKit SFU (Docker profile: media)"]
    LiveKit -->|"POST /api/media/webhook (SHA-256 rawBody)"| Express["Express 5 Media Controller"]
    Express --> Redis["mediaRoomState (Redis 2h TTL + Memory Fallback)"]
    Express --> Socket["Socket.IO media:roster-updated"]
```

---

## 2. Repo Wiring & Endpoints Cheat Sheet

| File / Endpoint | Role |
| :--- | :--- |
| [`infra/livekit/livekit.yaml`](../../infra/livekit/livekit.yaml) | LiveKit ports (`7880`, `7881`, `3478` TURN, `50000-50060/udp`), Redis link, webhook URL |
| [`docker-compose.yml`](../../docker-compose.yml) | Run LiveKit locally: `docker compose --profile media up -d` |
| `POST /api/media/token` | Validates guild membership / RBAC & issues HS256 room JWT + `livekitUrl` |
| `POST /api/media/rooms/:channelId/hand` | Toggles Stage viewer Raise Hand queue (`media:stage-hand-raised`) |
| `POST /api/media/rooms/:channelId/promote` | Moderator (`MANAGE_CHANNELS`) promotes audience viewer to Stage Speaker |
| `POST /api/media/webhook` | Verifies LiveKit `application/webhook+json` JWT + SHA-256 of `req.rawBody` & updates rosters |
| `/metrics` (`pulsemesh_media_*`) | Tracks `active_rooms`, `active_participants`, `tokens_minted_total`, and `webhooks_total` |

---

## 3. Quick Interview Q&A
1. **Q: Why does `livekit-client` use dynamic `await import('livekit-client')`?**  
   *A:* It keeps the 150 KB gzipped WebRTC/Simulcast bundle out of initial DM chat loads, loading it strictly when entering a call or Live Stage.
2. **Q: Why must Express capture `req.rawBody` for `/api/media/webhook`?**  
   *A:* LiveKit's webhook JWT signs the SHA-256 hash of exact HTTP body bytes; parsing and re-stringifying JSON breaks signature verification.
