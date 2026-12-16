# Guide 10: 64-Bit Bitfield RBAC & BullMQ Async Workers + DLQ

> **5-Minute Revision Guide** for PulseMesh's Discord-style bitwise permission engine (`BigInt`) and reliable background job workers (`BullMQ` + exponential backoff + Dead-Letter Queue).

---

## 1. Bitfield RBAC Evaluation Diagram

```mermaid
flowchart TD
    O{"Is Owner or ADMINISTRATOR?"}
    O -->|"Yes"| ALL["Return ALL_PERMISSIONS"]
    O -->|"No"| R["Union base roles: baseMask |= role.permissions"]
    R --> E["Apply @everyone channel overwrite: & ~deny, | allow"]
    E --> S["Union member role channel overwrites: & ~roleDeny, | roleAllow"]
    S --> CHK["Check flag: (mask & flag) === flag"]
```

---

## 2. Bitmask Cheat Sheet (`backend/src/modules/guilds/permissions.js`)

| Bit Shift | Permission Flag | Decimal Value | Meaning |
| :--- | :--- | :--- | :--- |
| `1n << 0n` | `VIEW_CHANNEL` | `1` | Can see channel & read history/sync |
| `1n << 1n` | `SEND_MESSAGES` | `2` | Can post messages in channel |
| `1n << 5n` | `SPEAK` | `32` | Can transmit audio in Voice/Stage |
| `1n << 6n` | `STREAM` | `64` | Can publish screen-share / video |
| `1n << 7n` | `MANAGE_MESSAGES` | `128` | Can delete/pin any member's message |
| `1n << 8n` | `MANAGE_CHANNELS` | `256` | Can create/edit guild channels |
| `1n << 30n` | `ADMINISTRATOR` | `1073741824` | Implicitly bypasses all channel denies |

---

## 3. BullMQ + Dead-Letter Queue (DLQ) Wiring
- **Redis Connection:** `createBullMqConnection()` in [`redis.js`](../../backend/src/infra/redis.js) uses `maxRetriesPerRequest: null` (required by BullMQ blocking workers).
- **Queue Manager:** [`backend/src/infra/queue.js`](../../backend/src/infra/queue.js) implements `JobQueueManager` with `attempts: 3`, exponential backoff (`500ms -> 1000ms -> 2000ms`), and automatic mirroring to `pulsemesh-dlq` after exhaustion.
- **Metrics Exposure:** `pulsemesh_queue_jobs_total{status="enqueued|completed|failed"}` and `pulsemesh_queue_dlq_size` on `/metrics`.

---

## 4. Quick Interview Q&A
1. **Q: Why store `BigInt` bitmasks as strings in MongoDB instead of JavaScript numbers?**  
   *A:* JS `Number` only has 53 safe integer bits; decimal strings preserve full 64-bit+ precision cleanly across MongoDB and JSON without truncation.
2. **Q: Why monitor `pulsemesh_queue_dlq_size` in Prometheus?**  
   *A:* A growing DLQ alerts SREs that an upstream dependency (like SMTP or webhook receiver) is broken beyond transient retries and failed payloads are preserved for replay rather than lost.
