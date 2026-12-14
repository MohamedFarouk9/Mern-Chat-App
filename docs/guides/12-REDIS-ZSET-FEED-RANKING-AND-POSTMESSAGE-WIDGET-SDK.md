# Guide 12: Redis ZSET Feed Ranking & Cross-Origin Embeddable Widget SDK

> **5-Minute Revision Guide** explaining PulseMesh's Redis `ZSET` logarithmic feed ranking (`forumFeedCache.js`) and how external websites safely embed live PulseMesh chat with `<script src="/api/widget/sdk.js">`.

---

## 1. ZSET Ranking vs MongoDB Hydration

1. On post creation, upvote, or reply, `forumFeedCache.js` computes:
   `hotScore = log10(max(1, upvotes + comments * 2)) + (createdAtMs - epoch) / 45000000`
2. Calls `ZADD forum:ch:<channelId>:hot <hotScore> <postId>` ($O(\log N)$).
3. `GET /api/forum/channels/:id/posts?sort=hot` runs `ZREVRANGE` to grab the top 20 IDs, then fetches only those 20 documents cleanly via `ForumPost.find({ _id: { $in: rankedIds } }).lean()`.

---

## 2. Universal Widget SDK (`<script>` -> `/embed` -> `postMessage` -> Socket.IO)

```html
<!-- Paste into ANY external HTML/React/Next.js app -->
<script
  src="http://localhost:5000/api/widget/sdk.js"
  data-widget-key="pulsemesh-live-stage"
  data-app-url="http://localhost:5173"
  data-theme="dark"
  async
></script>
```

- **Imperative JS API (`window.PulseMeshWidget`):** `.open()`, `.close()`, `.toggle()`, `.setTheme('light' | 'dark')`, `.identify('VisitorName')`, `.sendMessage('Hi!')`.
- **Security Controls:**
  - `/api/widget/*` sets `Cross-Origin-Resource-Policy: cross-origin` + permissive CORS while `/api/auth` & `/api/message` keep strict Helmet/CORS origins.
  - Guest WebSockets authenticate via `{ widgetKey }` and are **strictly jailed** to `widget:<key>` rooms in `socketGateway.js`.
  - `widgetBridge.js` drops any `postMessage` event whose `event.origin !== allowedOrigin`.

---

## 3. Quick Interview Q&A
1. **Q: How do you safely embed a chat widget on external customer domains without exposing private rooms?**  
   *A:* Serve the iframe from an unauthenticated `/embed` route, verify `window.postMessage` `event.origin` strictly, and fence guest WebSocket connections inside `socketGateway.js` so they physically lack listeners for `conversation:join` or `channel:join`.
2. **Q: Why use `ZREVRANGE` + `_id: { $in: ids }`?**  
   *A:* It keeps ranking logic in fast Redis memory while keeping source-of-truth post payloads in MongoDB without cache bloat.
