# Guide 09: Zero-Drop Delta Sync, Idempotency & Hot-Room Backpressure

> **5-Minute Revision Guide** explaining how PulseMesh guarantees zero lost/duplicated messages across disconnects (`clientMessageId` + `seq` + `/sync`) and protects Node.js during live-stream chat spikes (`RoomCoalescer` + Load Shedding).

---

## 1. Zero-Drop Protocol Flow

```mermaid
sequenceDiagram
    participant C as Client (React)
    participant I as Redis/Mongo Idempotency
    participant DB as MongoDB (seq counter)

    C->>I: POST /send { clientMessageId: "uuid-1" }
    I->>DB: $inc metadata.lastSeq (+1 -> seq=42)
    DB-->>C: 201 Created { seq: 42 }
    Note over C,I: Network drops right before ACK -> Client retries "uuid-1"
    C->>I: POST /send { clientMessageId: "uuid-1" }
    I-->>C: 201 OK { seq: 42, deduplicated: true } (No duplicate DB row!)
    Note over C,DB: Socket reconnects later with lastSeenSeq=40
    C->>DB: GET /sync?afterSeq=40
    DB-->>C: [{ seq: 41 }, { seq: 42 }]
```

---

## 2. Repo Wiring
- **Idempotency Look-Aside:** [`backend/src/infra/idempotency.js`](../../backend/src/infra/idempotency.js) (`idem:<scope>:<senderId>:<clientMessageId>`, 10m TTL Redis + bounded memory fallback).
- **Partial Unique Indexes:** [`message.model.js`](../../backend/src/modules/messaging/message.model.js) (`unique_dm_client_message_id`) & [`channelMessage.model.js`](../../backend/src/modules/guilds/channelMessage.model.js) (`unique_channel_client_message_id`).
- **Delta Sync Endpoints:** `GET /api/message/conversation/:conversationId/sync?afterSeq=` & `GET /api/guilds/channels/:channelId/sync?afterSeq=`.
- **Hot-Room Coalescer & Load Shedder:** [`backend/src/gateway/backpressureEngine.js`](../../backend/src/gateway/backpressureEngine.js).

---

## 3. Load-Shedding Tier Matrix

| Event-Loop Lag (p95) | Tier | Core Messages (`critical`) | Reactions / Receipts (`low`) | Typing Dots (`ephemeral`) |
| :--- | :--- | :--- | :--- | :--- |
| `< 40 ms` | `NORMAL` | Delivered | Delivered | Delivered |
| `40 ms – 79 ms` | `ELEVATED` | Delivered | Delivered | **Shed** |
| `>= 80 ms` | `CRITICAL` | Delivered | **Shed** | **Shed** |

---

## 4. Quick Interview Q&A
1. **Q: Why both Redis idempotency cache AND a MongoDB partial unique index?**  
   *A:* Redis makes common quick retries $O(1)$ without hitting MongoDB; MongoDB's partial unique index guarantees strict correctness even during Redis restarts or exact-millisecond parallel races.
2. **Q: What event name do clients receive when `RoomCoalescer` batches a burst?**  
   *A:* Single messages inside a 100ms window emit normal `channel:message`; $> 1$ messages flush together as `channel:message-batch` (`{ roomKey, batchSize, items }`), saving `batchSize - 1` Socket.IO broadcasts per window.
