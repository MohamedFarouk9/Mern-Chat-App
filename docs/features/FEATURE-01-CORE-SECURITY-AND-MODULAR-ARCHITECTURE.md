# Feature 01: Core Security, Non-Blocking Architecture & Modular Monolith

> **Public Overview:** Hardened the PulseMesh backend from a flat MERN prototype into an enterprise **Modular Monolith** with strict JWT type isolation, Express 5 validation safety, non-blocking logging, atomic conversation indexing, and real-time multi-tab synchronization.

---

## 1. Architecture & Data Flow

```mermaid
flowchart LR
    Client["React 19 / Mobile Client"] -->|"HTTPS + Bearer Access JWT"| Edge["Helmet + CORS + Compression + RateLimiter"]
    Edge --> Router["modules/*/routes (Joi Validator -> req.validatedQuery)"]
    Router --> Ctrl["Thin Controller"]
    Ctrl --> Svc["Domain Service (auth.service / message.service)"]
    Svc --> DB[("MongoDB Pool + Partial Unique Indexes")]
    Svc --> GW["socketGateway (user:<id> Multi-Tab Rooms)"]
```

### Code Map
- **Environment & Boot:** [`loadEnv.js`](../../backend/src/config/loadEnv.js), [`envConfig.js`](../../backend/src/config/envConfig.js), [`server.js`](../../backend/src/server.js)
- **Non-Blocking Logger:** [`logger.js`](../../backend/src/infra/logger.js)
- **Security & Validation:** [`tokenUtil.js`](../../backend/src/shared/utils/tokenUtil.js), [`authMiddleware.js`](../../backend/src/shared/middleware/authMiddleware.js), [`validator.js`](../../backend/src/shared/middleware/validator.js), [`rateLimiter.js`](../../backend/src/shared/middleware/rateLimiter.js)
- **Data Integrity:** [`conversation.model.js`](../../backend/src/modules/messaging/conversation.model.js), [`message.model.js`](../../backend/src/modules/messaging/message.model.js), [`user.model.js`](../../backend/src/modules/users/user.model.js)
- **Domain Services:** [`auth.service.js`](../../backend/src/modules/auth/auth.service.js), [`message.service.js`](../../backend/src/modules/messaging/message.service.js)

---

## 2. Deep Recruiter & Staff-Engineer Interview Q&A (12 Questions)

1. **Q: Why did a `unique: true` index on `Conversation.participants` (an array) break multi-conversation chat in MongoDB, and how did you fix it?**  
   *A:* In MongoDB, indexing an array creates a **multikey index** with one index entry per element. Putting `unique: true` on `participants` enforces uniqueness per individual `userId` element — meaning a user can appear in at most *one* conversation across the entire collection (`E11000` on their second chat!). We fixed this by computing a deterministic sorted string `directKey = [id1, id2].sort().join(":")` and creating a **partial unique index** (`{ directKey: 1 }, { unique: true, partialFilterExpression: { directKey: { $type: "string" } } }`), paired with an atomic `findOneAndUpdate(..., { upsert: true })`.

2. **Q: Why did `dotenv.config()` fail silently in ESM when placed inside `server.js`?**  
   *A:* Under ES Modules (`"type": "module"`), static `import` statements are hoisted and evaluated *before* any imperative body code like `dotenv.config()` executes. Any imported utility reading `process.env.JWT_SECRET` at top-level receives `undefined`. We solved this in two ways: placing `dotenv.config()` in `src/config/loadEnv.js` imported on line 1, AND making all secrets/SDK clients (`getJwtSecret()`, Nodemailer, Cloudinary) read `process.env` lazily at call time.

3. **Q: What changed in Express 5 around `req.query`, and how did you handle request validation safely?**  
   *A:* In Express 5, `req.query` became a read-only getter property on `IncomingMessage`, so `req.query = sanitizedValue` throws `TypeError: Cannot set property query`. Our `validateRequest` middleware preserves `req.body` replacement for JSON payloads while storing sanitized/coerced query params on `req.validatedQuery`, and controllers read `req.validatedQuery || req.query`.

4. **Q: What is a JWT "Token Confusion" attack and how does PulseMesh prevent it?**  
   *A:* If access, email-verification, and password-reset JWTs share the same signing secret without enforcing purpose claims, an attacker with an access token (or stolen verification link) could submit it to `/api/auth/reset-password`. Every PulseMesh JWT carries an explicit `type` claim (`"access" | "verification" | "reset"`), `verifyToken(token, expectedType)` rejects mismatches, and `User.passwordChangedAt` invalidates any reset token issued before the last password change.

5. **Q: Why was `fs.appendFileSync` in the logger a critical scalability hazard?**  
   *A:* Synchronous filesystem calls block the single Node.js event-loop thread on every log line — stalling thousands of concurrent WebSocket heartbeats and HTTP requests while waiting for disk I/O. We replaced it with a singleton `fs.createWriteStream(..., { flags: "a" })` buffered asynchronously with an `error` listener and `closeLogger()` drain hook on shutdown.

6. **Q: How did you prevent `express-rate-limit` v8 crashes and IPv6 bypass vulnerabilities?**  
   *A:* `express-rate-limit` v8 throws a `ValidationError` on custom `keyGenerator: (req) => req.ip` because raw IPv6 addresses allow attackers to rotate `/64` suffix bits to bypass limits. For IP-based limiters (`authLimiter`, `generalLimiter`) we use the built-in IPv6-safe default, and for `messageLimiter` we key by `user:${req.user.userId}` with `ipKeyGenerator(req.ip)` fallback.

7. **Q: How did you resolve an IDOR vulnerability on message reactions?**  
   *A:* Previously `POST /api/message/:messageId/reaction` fetched a message by ID without verifying membership, letting any authenticated user mutate reactions in private conversations. `toggleMessageReaction` now verifies `senderId` or `receiverId` matches the caller before mutating reactions.

8. **Q: How do you protect user search from ReDoS (Regular Expression Denial of Service)?**  
   *A:* Passing raw user input into MongoDB `$regex` allows catastrophic backtracking payloads (e.g. `(a+)+$`). We sanitize search queries with `escapeRegex()` to escape all regex metacharacters before building the query and enforce a strict `limit` cap (`<= 50`).

9. **Q: Why does MongoDB multi-document transaction code fail on Windows local dev environments, and how do you handle it?**  
   *A:* MongoDB requires a Replica Set (or sharded cluster) for multi-document transactions; standalone local instances throw error code `20` (`IllegalOperation`). In `respondToFriendRequest`, we attempt a transaction and gracefully catch code `20` to fall back to atomic `$addToSet` updates on both user documents.

10. **Q: Why store socket connections in personal `user:<userId>` rooms instead of `Map<userId, socketId>`?**  
    *A:* A single-entry `Map` overwrites a user's mobile connection the moment they open a desktop browser tab. Joining every authenticated socket to `user:<userId>` ensures real-time messages, edits, deletions, and notifications sync simultaneously across all open tabs and devices.

11. **Q: Why use a Modular Monolith (`backend/src/modules/*`) instead of microservices from day one?**  
    *A:* Microservices impose network latency, distributed tracing overhead, and eventual consistency complexity prematurely. A Modular Monolith keeps clean domain boundaries (`auth`, `users`, `friends`, `messaging`, `notifications`) behind service interfaces, allowing zero-latency in-process calls today and clean service extraction later.

12. **Q: Why does `server.js` implement a `SIGINT`/`SIGTERM` graceful shutdown handler with a 10s force timer?**  
    *A:* Abruptly killing Node drops in-flight HTTP requests, corrupts half-written logs, and leaves MongoDB/Redis connections hanging until server-side timeouts expire. Graceful shutdown stops accepting new sockets, drains active responses, closes DB/Redis/log streams cleanly, and uses an `.unref()`'d 10s safety timer to guarantee container termination.

---

## 3. LinkedIn Post Outline
- **Hook:** *"3 silent bugs I found auditing a MERN chat app before scaling it to handle high concurrency (and how Express 5 + MongoDB tripped me up)."*
- **Body:** (1) MongoDB multikey `unique` index trap -> `directKey` partial unique index; (2) Express 5 read-only `req.query`; (3) Blocking `fs.appendFileSync` stalling the Node event loop + JWT `type` confusion.
- **CTA:** Link to repo architecture (`AGENTS.md` & `ROADMAP.md`).
