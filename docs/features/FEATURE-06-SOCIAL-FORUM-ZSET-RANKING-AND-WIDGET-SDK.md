# Feature 06: Social Forum Feed (`ZSET` Hybrid Ranking) & Universal Embeddable Widget SDK

> **Public Overview:** Built a Redis **`ZSET`**-ranked Discord Forum & Social Feed engine (`hot` logarithmic gravity vs `latest`) paired with a zero-dependency **Embeddable Chat & Live Widget SDK** (`/embed` + `pulsemesh-widget.js`) featuring origin-verified `window.postMessage` controls and strictly sandboxed guest WebSocket rooms.

---

## 1. Architecture Diagram

```mermaid
flowchart TB
    Host["External Website (<script src='/api/widget/sdk.js'>)"] -->|"Origin-Verified postMessage"| Iframe["PulseMesh /embed Iframe"]
    Iframe -->|"auth: { widgetKey } (Guest Sandbox)"| Socket["Socket.IO widget:<key> Room"]
    HostSiteAPI["POST /api/widget/channels/:key/messages"] -->|"Idempotency + RateLimit"| Socket

    GuildUI["Guild ForumChannelView (Hot vs Latest)"] -->|"GET /api/forum/channels/:id/posts"| ZSET["Redis ZSET (forum:ch:<id>:hot / latest)"]
    ZSET -->|"Top Post IDs O(log N)"| Mongo["MongoDB ForumPost.find({_id: {$in}}).lean()"]
```

---

## 2. SOLID Principles & Design Patterns Applied (What, Why & Benefit)

| Principle / Pattern | Where Applied | Why We Used It | Engineering Benefit |
| :--- | :--- | :--- | :--- |
| **Hybrid ZSET + DB Hydration** | [`forumFeedCache.js`](../../backend/src/modules/forum/forumFeedCache.js) + [`forum.service.js`](../../backend/src/modules/forum/forum.service.js) | Computing Reddit-style gravity rankings across thousands of posts on every MongoDB read causes CPU/scan spikes | Sorted scores stay in Redis `ZSET` (`O(log N)` updates on upvote/comment), while `.lean()` fetches only the current page IDs |
| **Origin-Enforced Mediator Bridge** | [`widgetBridge.js`](../../frontend/src/core/widget/widgetBridge.js) + [`EmbedWidget.jsx`](../../frontend/src/pages/EmbedWidget.jsx) | Cross-window `postMessage` APIs are XSS/CSRF targets if `event.origin` and `source` aren't validated | Drops malicious origins and `javascript:`/`*` parent URLs before executing commands |
| **Capability Sandboxing (Guest Sockets)** | [`socketGateway.js`](../../backend/src/gateway/socketGateway.js) (`isWidgetGuest`) | Embedded external sites shouldn't require login just to watch live stage Q&A, yet must never touch internal user/DM rooms | Guest sockets return early after binding strictly `widget:join`/`widget:leave` — zero access to private rooms |
| **LSP Repository Switching** | [`forumAdapter.js`](../../frontend/src/services/api/forumAdapter.js) | Allows Forum UI to run instantly on seeded showcase channels AND real persisted MongoDB guilds with zero UI changes | Clean separation via `createLocalForumAdapter()` vs `createHybridForumAdapter()` |

---

## 3. Deep Recruiter & Staff-Engineer Interview Q&A (15 Questions)

1. **Q: Why use a Redis Sorted Set (`ZSET`) for "Hot" Forum ranking instead of sorting directly in MongoDB on every read?**  
   *A:* Calculating a dynamic logarithmic engagement + time-decay score at read time prevents index usage (`COLLSCAN`). Storing precomputed scores in Redis `ZSET` reduces feed pagination to $O(\log N + M)$ (`ZREVRANGE`), while MongoDB only hydrates the 20 returned post IDs via primary `_id` `$in` index lookup.

2. **Q: Explain the logarithmic gravity formula used in `computeHotScore()`.**  
   *A:* `log10(max(1, upvotes + comments * 2)) + (createdAtMs - epoch) / 45000000` dampens runaway viral spikes (going from 10 to 100 upvotes adds +1.0, going from 100 to 1,000 also adds +1.0) so newer quality discussions can still overtake stale viral threads over time (~12.5 hours per order of magnitude).

3. **Q: What happens when Redis restarts and `forum:ch:<id>:hot` is empty (cold cache)?**  
   *A:* `listForumPosts` detects `rankedIds.length === 0`, queries MongoDB directly as fallback, and warms the Redis `ZSET` asynchronously (`indexForumPost`) so subsequent requests return to Redis speed automatically.

4. **Q: Why does a widget host `<script>` use `Cross-Origin-Resource-Policy: cross-origin` when Helmet sets `same-origin` by default?**  
   *A:* Helmet's default `CORP: same-origin` instructs Chromium/Firefox to block external domains from loading `/api/widget/sdk.js` as a script tag or fetching JSON from `/api/widget/channels/*`. Overriding `CORP: cross-origin` exclusively inside the `/api/widget` sub-router keeps security strict everywhere else while allowing external embeds.

5. **Q: How does your `socketGateway.js` allow anonymous widget guests without weakening authenticated DM security?**  
   *A:* The Socket.IO middleware only marks `socket.isWidgetGuest = true` when no JWT exists AND `auth.widgetKey` is supplied. Inside `io.on("connect")`, guest connections hit an early return after registering ONLY `widget:join` and `widget:leave` — never joining `user:<id>` and never registering `conversation:join` or `channel:join`.

6. **Q: How do you secure `window.postMessage` between a third-party parent website and PulseMesh's `/embed` iframe?**  
   *A:* First, `isValidOrigin()` ensures `parentOrigin` strictly uses `http:` or `https:` (rejecting `javascript:` or `*`). Second, `parseWidgetEnvelope()` verifies both `event.origin === allowedOrigin` and `event.data.source === 'pulsemesh-host'` before processing `setTheme`, `identify`, or `sendMessage`.

7. **Q: Why use `Partial Unique Index` on `ForumPost` (`authorId + clientPostId`) just like chat messages?**  
   *A:* Double-clicking "Publish Thread" or mobile retries would otherwise create duplicate forum threads; checking `clientPostId` returns the original thread idempotently while allowing posts without `clientPostId`.

8. **Q: Why keep comment counts inside `ForumPost.commentCount` (`$inc`) while storing comment documents in `ForumComment`?**  
   *A:* Scanning/counting `ForumComment` documents for 20 posts in a feed creates $N+1$ queries. Denormalizing `commentCount` lets feed cards display reply counts in 1 query while avoiding MongoDB's 16MB array bloat limit inside `ForumPost`.

9. **Q: Why limit `widgetRooms` to 100 cached messages (`LTRIM 0 99`) in Redis/memory?**  
   *A:* External chat widgets only need recent live context; capping the Redis list with `LPUSH` + `LTRIM` keeps memory strictly $O(1)$ per widget room regardless of how many thousands of messages flow through during an event.

10. **Q: How do you prevent XSS when a third-party host page passes `?title=` or `guestName` into `/embed`?**  
    *A:* React automatically escapes JSX text bindings (`{roomTitle}`, `{m.senderName}`, `{m.content}`) — we never use `dangerouslySetInnerHTML`, and `isValidOrigin` blocks `javascript:` URLs.

11. **Q: Why dynamically render `/api/widget/sdk.js` instead of reading `frontend/public/pulsemesh-widget.js` with `fs.readFileSync`?**  
    *A:* Per `AGENTS.md`, hot HTTP routes must never perform blocking `*Sync` disk I/O, and rendering dynamically lets the backend inject the deployment's live `FRONTEND_URL` automatically as default iframe origin.

12. **Q: How did `verify-phase6.mjs` prove guest Socket.IO sandbox isolation in CI?**  
    *A:* It connected an unauthenticated guest socket with `{ widgetKey: 'pulsemesh-live-stage' }`, attempted to emit `conversation:join` for an arbitrary ObjectId, verified `socket.rooms` isolation & `widget:message` broadcast reception, and asserted `/metrics` counters incremented accurately.

13. **Q: Why wrap `POST /api/widget/channels/:key/messages` with `messageLimiter`?**  
    *A:* Because guest widget endpoints don't require user login, distributed Redis rate limiting is the primary defense against anonymous spam floods.

14. **Q: Why keep `/embed` lazy-loaded outside `ProtectedRoute` in `App.jsx`?**  
    *A:* Anonymous visitors on an external blog shouldn't be redirected to `/login`, and regular `/chat` users shouldn't download `/embed` bundle bytes (`2.33 kB` gzip) unless visiting `/embed`.

15. **Q: Why does `forumFeedCache` store two separate ZSETs (`hot` and `latest`) instead of one?**  
    *A:* Sorting by two different criteria (`score` vs `createdAt`) cannot reuse a single ZSET order; storing tiny `{ postId: score }` tuples in two ZSETs uses minimal Redis RAM while serving both sort modes in $O(\log N + M)$.

---

## 4. LinkedIn Post Outline
- **Hook:** *"Ever wondered how Discord ranks Forum threads at scale AND how SaaS platforms ship a 1-line `<script>` embeddable live widget securely? Here's PulseMesh Phase 6."*
- **Core Highlights:**
  1. Redis `ZSET` hybrid logarithmic gravity ranking + Mongo `.lean()` hydration.
  2. `<script src="/api/widget/sdk.js">` cross-origin CORP headers + `/embed` route.
  3. Origin-verified `postMessage` bridge & guest-sandboxed Socket.IO rooms.
