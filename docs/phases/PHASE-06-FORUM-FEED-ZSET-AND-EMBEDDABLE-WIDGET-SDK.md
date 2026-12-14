# Phase 6 Engineering Log — Social Forum/Feed (`ZSET` Ranking) & Embeddable Widget SDK

- **Date:** 2026-12-14
- **Status:** `[x] COMPLETED` (kept cleanly uncommitted in local working tree)
- **Feature Docs & Guide:**
  - [FEATURE-06-SOCIAL-FORUM-ZSET-RANKING-AND-WIDGET-SDK.md](../features/FEATURE-06-SOCIAL-FORUM-ZSET-RANKING-AND-WIDGET-SDK.md)
  - [12-REDIS-ZSET-FEED-RANKING-AND-POSTMESSAGE-WIDGET-SDK.md](../guides/12-REDIS-ZSET-FEED-RANKING-AND-POSTMESSAGE-WIDGET-SDK.md)

---

## 1. Objective
Deliver the remaining two differentiator capabilities before the final Phase 7 Chaos & Benchmarking suite:
1. **Discord Forum & Ranked Social Feed (`backend/src/modules/forum/` + `ForumChannelView.jsx`):**
   - Logarithmic gravity ranking stored in Redis `ZSET`s (`forum:ch:<id>:hot` and `forum:ch:<id>:latest` with Liskov-substitutable memory fallback), tag filtering, atomic upvote toggles, pinned threads, and reply threads backed by Guild Bitfield RBAC.
2. **Universal Embeddable Chat & Live Widget SDK (`backend/src/modules/widget/` + `/embed` + `pulsemesh-widget.js`):**
   - Cross-origin `<script src="/api/widget/sdk.js" data-widget-key="...">` launcher exposing `window.PulseMeshWidget`, isolated `/embed` React route, origin-validated `window.postMessage` bridge (`widgetBridge.js`), and strictly sandboxed guest Socket.IO rooms (`widget:<key>`).

---

## 2. Files Added & Modified

### Backend Modules & Gateway Wiring
- [`backend/src/config/constants.js`](../../backend/src/config/constants.js) — Added `API_ENDPOINTS.FORUM`, `API_ENDPOINTS.WIDGET`, and `FORUM_*` / `WIDGET_*` `SOCKET_EVENTS`.
- [`backend/src/modules/forum/forumFeedCache.js`](../../backend/src/modules/forum/forumFeedCache.js), [`forumPost.model.js`](../../backend/src/modules/forum/forumPost.model.js), [`forumComment.model.js`](../../backend/src/modules/forum/forumComment.model.js), [`forum.service.js`](../../backend/src/modules/forum/forum.service.js), [`forum.controller.js`](../../backend/src/modules/forum/forum.controller.js), [`forum.routes.js`](../../backend/src/modules/forum/forum.routes.js) **(NEW)** — Complete Redis `ZSET` ranked forum engine with `clientPostId` idempotency and RBAC checks.
- [`backend/src/modules/widget/widget.service.js`](../../backend/src/modules/widget/widget.service.js), [`widget.controller.js`](../../backend/src/modules/widget/widget.controller.js), [`widget.routes.js`](../../backend/src/modules/widget/widget.routes.js) **(NEW)** — Serves dynamic JS SDK with `Cross-Origin-Resource-Policy: cross-origin`, `GET /api/widget/channels/:key`, and `POST /api/widget/channels/:key/messages` with `clientMessageId` deduplication.
- [`backend/src/shared/utils/validators.js`](../../backend/src/shared/utils/validators.js) & [`validator.js`](../../backend/src/shared/middleware/validator.js) — Added Joi schemas for Forum posts/comments/feed queries and Widget guest messages.
- [`backend/src/gateway/socketGateway.js`](../../backend/src/gateway/socketGateway.js) — Added strict guest-scoped `widgetKey` WebSocket handshake completely isolated from private `conv:` / `user:` / `channel:` rooms.
- [`backend/src/app.js`](../../backend/src/app.js) & [`backend/src/infra/metrics.js`](../../backend/src/infra/metrics.js) — Mounted `/api/forum` & `/api/widget` and exported `pulsemesh_forum_*` and `pulsemesh_widget_*` Prometheus counters.

### Frontend Forum, `/embed` Route & Universal JS SDK
- [`frontend/public/pulsemesh-widget.js`](../../frontend/public/pulsemesh-widget.js) **(NEW)** — Zero-dependency script-tag widget loader + `window.PulseMeshWidget` imperative API.
- [`frontend/src/core/widget/widgetBridge.js`](../../frontend/src/core/widget/widgetBridge.js) **(NEW)** — Origin-enforced `postMessage` envelope protocol + embed snippet builder.
- [`frontend/src/services/api/forumAdapter.js`](../../frontend/src/services/api/forumAdapter.js) **(NEW)** & [`frontend/src/components/guilds/ForumChannelView.jsx`](../../frontend/src/components/guilds/ForumChannelView.jsx) **(NEW)** — Hybrid ZSET-ranked forum UI with tag filters, search, upvotes, and split-pane thread reader.
- [`frontend/src/pages/EmbedWidget.jsx`](../../frontend/src/pages/EmbedWidget.jsx) **(NEW)**, [`App.jsx`](../../frontend/src/App.jsx), [`Chat.jsx`](../../frontend/src/pages/Chat.jsx), [`GuildChannelSidebar.jsx`](../../frontend/src/components/guilds/GuildChannelSidebar.jsx), [`CommandPalette.jsx`](../../frontend/src/components/common/CommandPalette.jsx) — Wired public `/embed` route, `forum` channel view switcher, and `</>` Copy Embed Snippet actions.

### Automated Verification
- [`backend/scripts/verify-phase6.mjs`](../../backend/scripts/verify-phase6.mjs) **(NEW)** & [`backend/scripts/run-tests.mjs`](../../backend/scripts/run-tests.mjs)
- [`frontend/scripts/verify-core.mjs`](../../frontend/scripts/verify-core.mjs) — Added suites #8 (`forumAdapter`) & #9 (`widgetBridge`).

---

## 3. Exact Measured Verification Results

| Check | Command | Exact Result |
| :--- | :--- | :--- |
| **JS/MJS Syntax Check** | `Get-ChildItem backend/src,backend/scripts,load-tests,frontend/public` -> `node --check` | `SYNTAX_CHECK_OK` |
| **Backend Suites (Phase 3+4+6)** | `cd backend; npm test` | **`12/12` suites passed** (`PHASE3` 5/5 + `PHASE4` 4/4 + `PHASE6` 3/3 including CORP headers & guest WebSocket room isolation) |
| **Frontend Core Unit Tests** | `cd frontend; npm test` | **`PHASE5C_CORE_UNIT_TESTS_OK (9 suites passed)`** |
| **Frontend Production Build** | `cd frontend; npm run build` (`vite v8.0.8`) | **`2247 modules transformed`**, **`built in 1.08s`** (`EmbedWidget` `2.33 kB` gzip, `ForumChannelView` `5.82 kB` gzip) |
