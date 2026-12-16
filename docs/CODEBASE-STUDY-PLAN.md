# PulseMesh — Complete Codebase Study Plan & File-by-File Explorer

> **How to use this document:** Instead of reading folders alphabetically, study **one vertical feature slice at a time**. Follow each track in exact execution order (`UI -> Hook/Store -> API Adapter -> Express Route -> Middleware -> Controller -> Service -> Model/Redis -> Socket -> Automated Test`), check off every file as you inspect it, and run that track's verification command at the end.

---

## 1. Recommended 3-Pass Study Method (~45–60 min per Track)

1. **Pass 1 — Big Picture (5 min):** Read the track's **Execution Trace** and glance at its companion **Quick Guide** (`docs/guides/*`).
2. **Pass 2 — Execution-Order Code Walkthrough (30 min):** Open each file in the checklist below **in numbered table order**. Read only the file header, exported JSDoc comments, and the single function handling that trace.
3. **Pass 3 — Hands-On Verification & Interview Check (15 min):** Run the **Hands-On Verification Lab** command (or test live in the browser with `Ctrl+Shift+D` open), then answer 3–4 questions from the linked **Feature Q&A** doc (`docs/features/*`).

### Global 1-Minute Mental Model

```mermaid
flowchart LR
    subgraph Frontend["React 19 Client (frontend/src/)"]
        Pages["pages/* & components/*"] --> HooksStores["hooks/* & stores/* (Zustand)"]
        HooksStores --> Adapters["services/api/* + api/axios.js"]
        Adapters --> Core["core/* (CircuitBreaker, Outbox, LiveKit, WidgetBridge)"]
    end

    subgraph Edge["Edge Proxy (infra/nginx/)"]
        Nginx["Nginx :8080\nip_hash + WS Upgrade + Failover"]
    end

    subgraph Backend["Node.js 24 Modular Monolith (backend/src/)"]
        Entry["server.js -> app.js"] --> Shared["shared/middleware/* (CORS, RateLimit, Auth, Joi, Error)"]
        Shared --> Modules["modules/* (route -> controller -> service -> model)"]
        Modules --> Infra["infra/* (Mongo, Redis, Cache, Queue, Metrics, Idempotency)"]
        Modules <--> Gateway["gateway/* (socketGateway, presenceService, backpressureEngine)"]
    end

    Frontend -->|HTTP + Socket.IO| Nginx --> Entry
    Frontend -.->|WebRTC SRTP| LiveKit["infra/livekit/livekit.yaml"]
```

---

## Track 1 — Boot Sequence, Security Pipeline & Authentication Flow
> **Goal:** Understand how `server.js` boots safely in ESM, why middlewares run in their exact order, and how JWT + Cookie/Token Auth works end-to-end.

**Execution Trace:**
`loadEnv.js` → `envConfig.js` → `server.js` (`mongo` + `redis` + `queue` + `rateLimiter`) → `app.js` → `auth.routes.js` → `rateLimiter` → `validator` → `auth.controller.js` → `auth.service.js` → `hashUtil` / `tokenUtil` / `email` ↔ Frontend `main.jsx` → `App.jsx` → `AuthContext.jsx` → `axios.js` → `ProtectedRoute.jsx`

### File-by-File Checklist (Track 1)

| Done | Layer | File | What It Does & Key Symbol to Inspect |
| :---: | :--- | :--- | :--- |
| - [ ] | Config | [loadEnv.js](../backend/src/config/loadEnv.js) | Must run line 1 of `server.js` in ESM so `.env` populates before module evaluation |
| - [ ] | Config | [envConfig.js](../backend/src/config/envConfig.js) | Fails fast on missing `MONGO_URI`, weak `JWT_SECRET` (<32 chars), or invalid `REDIS_URL` (`validateEnv`) |
| - [ ] | Config | [constants.js](../backend/src/config/constants.js) | Centralizes `HTTP_STATUS`, `SOCKET_EVENTS`, `CHANNEL_TYPES`, and `REDIS_KEYS` prefixes |
| - [ ] | Infra | [mongo.js](../backend/src/infra/mongo.js) | Mongoose pool lifecycle, `getMongoStatus()`, and `dropStaleConversationIndex()` |
| - [ ] | Infra | [redis.js](../backend/src/infra/redis.js) | Singleton `ioredis`, Pub/Sub clients, `createBullMqConnection()`, and memory fallback (`isRedisReady`) |
| - [ ] | Infra | [logger.js](../backend/src/infra/logger.js) | Non-blocking `fs.createWriteStream` structured JSON/console logger (`closeLogger`) |
| - [ ] | Infra | [cache.js](../backend/src/infra/cache.js) | Unified Cache-Aside `getOrSet`, `del`, `delByPrefix` across Redis or in-memory Map |
| - [ ] | Infra | [email.js](../backend/src/infra/email.js) | Verification & password-reset mail sender (`mock` console mode vs Nodemailer SMTP) |
| - [ ] | Infra | [upload.js](../backend/src/infra/upload.js) | Lazy Cloudinary + Multer configuration for avatars and chat attachments |
| - [ ] | Boot | [app.js](../backend/src/app.js) | Express 5 app factory: `helmet`, `cors`, `compression`, `X-PulseMesh-Instance`, `/api/health`, `/api/ready`, `/metrics` |
| - [ ] | Boot | [server.js](../backend/src/server.js) | Boot orchestration + `SIGINT`/`SIGTERM` graceful `setServerDraining(true)` shutdown |
| - [ ] | Middleware | [corsMiddleware.js](../backend/src/shared/middleware/corsMiddleware.js) | Unified HTTP & Socket.IO origin validator (`getCorsOptions`, `corsMiddleware`) |
| - [ ] | Middleware | [rateLimiter.js](../backend/src/shared/middleware/rateLimiter.js) | Proxy pattern: boots with memory store and upgrades hot to `rate-limit-redis` (`configureRateLimitersWithRedis`) |
| - [ ] | Middleware | [authMiddleware.js](../backend/src/shared/middleware/authMiddleware.js) | Extracts JWT, verifies `type === "access"`, and checks `passwordChangedAt` revocation (`protect`) |
| - [ ] | Middleware | [validator.js](../backend/src/shared/middleware/validator.js) | Joi validator saving Express 5 read-only query fields onto `req.validatedQuery` |
| - [ ] | Middleware | [errorHandler.js](../backend/src/shared/middleware/errorHandler.js) | Centralized `AppError` formatter + Mongoose/JWT error normalization + `notFoundHandler` |
| - [ ] | Utils | [hashUtil.js](../backend/src/shared/utils/hashUtil.js) | Async `bcryptjs` password hashing & constant-safe comparisons |
| - [ ] | Utils | [tokenUtil.js](../backend/src/shared/utils/tokenUtil.js) | Typed JWT signer/verifier (`access` / `verification` / `reset`) with lazy `JWT_SECRET` read |
| - [ ] | Utils | [validators.js](../backend/src/shared/utils/validators.js) | Reusable Joi schemas for Auth, Messaging, Friends, Guilds, Media, Forum, and Pagination |
| - [ ] | Utils | [paginationHelper.js](../backend/src/shared/utils/paginationHelper.js) | Safe `limit` clamping + cursor/offset helper preventing unbounded queries |
| - [ ] | Auth Module | [auth.routes.js](../backend/src/modules/auth/auth.routes.js) | Routes `/register`, `/login`, `/google`, `/verify-email`, `/forgot-password`, `/reset-password` |
| - [ ] | Auth Module | [auth.controller.js](../backend/src/modules/auth/auth.controller.js) | Thin HTTP boundary forwarding validated request DTOs to `authService` |
| - [ ] | Auth Module | [auth.service.js](../backend/src/modules/auth/auth.service.js) | Local signup/login, Google OAuth verification, async verification email queuing |
| - [ ] | Frontend Boot | [main.jsx](../frontend/src/main.jsx) | Mounts `ErrorBoundary` + `@tanstack/react-query` `QueryClientProvider` + `App` |
| - [ ] | Frontend Boot | [index.css](../frontend/src/index.css) | Tailwind CSS v4 `@import "tailwindcss"` & custom Discord dark theme variables |
| - [ ] | Frontend Boot | [App.jsx](../frontend/src/App.jsx) | Code-split `React.lazy` routes (`/login`, `/chat`, `/embed`, `*` -> `404`) + `CircuitBreakerBanner` |
| - [ ] | Frontend Auth | [axios.js](../frontend/src/api/axios.js) | Attaches Bearer token, wires `CircuitBreaker` on `5xx`, and handles `401` logout redirects |
| - [ ] | Frontend Auth | [authApi.js](../frontend/src/services/api/authApi.js) | Repository facade decoupling UI components from raw `axios` auth endpoints |
| - [ ] | Frontend Auth | [AuthContext.jsx](../frontend/src/context/AuthContext.jsx) | Hydrates authenticated user session + triggers `auditLogger` auth events |
| - [ ] | Frontend Auth | [ProtectedRoute.jsx](../frontend/src/components/ProtectedRoute.jsx) | Route guard redirecting unauthenticated users back to `/login` |
| - [ ] | Shared UI | [AuthCardLayout.jsx](../frontend/src/components/common/AuthCardLayout.jsx) | DRY split shell shared by all auth pages |
| - [ ] | Shared UI | [PasswordField.jsx](../frontend/src/components/common/PasswordField.jsx) | Reusable password input with visibility toggle |
| - [ ] | Shared UI | [UserAvatar.jsx](../frontend/src/components/common/UserAvatar.jsx) | Unified avatar + online/offline presence dot ring |
| - [ ] | Pages | [Login.jsx](../frontend/src/pages/Login.jsx) | Standard email/password login + Google OAuth button |
| - [ ] | Pages | [Register.jsx](../frontend/src/pages/Register.jsx) | Account signup form with Joi-aligned client feedback |
| - [ ] | Pages | [VerifyEmail.jsx](../frontend/src/pages/VerifyEmail.jsx) | Handles `?token=` verification link & resend trigger |
| - [ ] | Pages | [ForgotPassword.jsx](../frontend/src/pages/ForgotPassword.jsx) | Requests time-limited password reset email |
| - [ ] | Pages | [ResetPassword.jsx](../frontend/src/pages/ResetPassword.jsx) | Submits new password using typed reset JWT |
| - [ ] | Pages | [NotFound.jsx](../frontend/src/pages/NotFound.jsx) | Clean `404` fallback route |

**Hands-On Verification Lab:**
```powershell
cd backend; npm run dev
curl.exe -i http://localhost:5000/api/health
curl.exe -i http://localhost:5000/api/ready
```
> **Companion Docs:** [Guide 04 — Modular Monolith](./guides/04-MODULAR-MONOLITH-ARCHITECTURE.md) | [Feature 01 Q&A](./features/FEATURE-01-CORE-SECURITY-AND-MODULAR-ARCHITECTURE.md) | [Phase 1 Log](./phases/PHASE-01-CORE-HARDENING.md)

---

## Track 2 — Real-Time DMs, Zero-Drop Delta Sync & Hot-Room Backpressure
> **Goal:** Trace how a chat message leaves the React composer, deduplicates safely, survives hot-room bursts via 100ms batching, and catches up via `afterSeq`.

**Execution Trace:**
`MessageInput.jsx` → `useMessageComposer.js` → `chatStore.js` (Optimistic + `clientMessageId`) → `messagingApi.js` / `SocketContext.jsx` → `socketGateway.js` / `message.routes.js` → `message.service.js` (`idempotency.js` + `seq`) → `backpressureEngine.js` (`RoomCoalescer` 100ms batch) → `useSocketEvents.js` → `MessageList.jsx` (`@tanstack/react-virtual`)

### File-by-File Checklist (Track 2)

| Done | Layer | File | What It Does & Key Symbol to Inspect |
| :---: | :--- | :--- | :--- |
| - [ ] | Model | [conversation.model.js](../backend/src/modules/messaging/conversation.model.js) | Deterministic `directKey` partial unique index preventing duplicate DM rooms + atomic `lastSeq` |
| - [ ] | Model | [message.model.js](../backend/src/modules/messaging/message.model.js) | Partial unique `{ conversationId, clientMessageId }` + `{ conversationId, seq }` delta index |
| - [ ] | Infra | [idempotency.js](../backend/src/infra/idempotency.js) | Caches completed message writes by `clientMessageId` across Redis/memory (`runIdempotent`) |
| - [ ] | Gateway | [presenceService.js](../backend/src/gateway/presenceService.js) | Multi-tab Redis Sets with `90s` TTL self-healing heartbeats (`registerConnection`, `refreshHeartbeat`) |
| - [ ] | Gateway | [backpressureEngine.js](../backend/src/gateway/backpressureEngine.js) | `RoomCoalescer` (100ms batching -> `channel:message-batch`) + Event-Loop Load Shedder (`NORMAL`/`ELEVATED`/`CRITICAL`) |
| - [ ] | Gateway | [socketHelper.js](../backend/src/gateway/socketHelper.js) | Safe `getIO()`, room emitters, and Socket payload helpers |
| - [ ] | Gateway | [socketGateway.js](../backend/src/gateway/socketGateway.js) | Attaches `@socket.io/redis-adapter`, $O(K)$ scoped presence broadcast, typing, DM & guest socket sandboxing |
| - [ ] | Messaging | [message.routes.js](../backend/src/modules/messaging/message.routes.js) | Endpoints for conversations, send message, edit/delete/react, and `GET /:id/sync?afterSeq=` |
| - [ ] | Messaging | [message.controller.js](../backend/src/modules/messaging/message.controller.js) | Parses `req.validatedQuery` + invokes `messageService` |
| - [ ] | Messaging | [message.service.js](../backend/src/modules/messaging/message.service.js) | Atomic `seq` allocation, block/IDOR checks, cache invalidation, and `syncConversationMessages` |
| - [ ] | Frontend Net | [SocketContext.jsx](../frontend/src/context/SocketContext.jsx) | Socket.IO connection lifecycle, 30s presence heartbeats, reconnect -> `OfflineOutbox` & Delta Sync triggers |
| - [ ] | Frontend API | [messagingApi.js](../frontend/src/services/api/messagingApi.js) | REST calls for conversations, messages, reactions, uploads, and `/sync?afterSeq=` |
| - [ ] | Store | [chatStore.js](../frontend/src/stores/chatStore.js) | Zustand store handling optimistic messages (`pending`/`failed`), reconciliation by `clientMessageId`, and `afterSeq` tracking |
| - [ ] | Store | [uiStore.js](../frontend/src/stores/uiStore.js) | Theme, mobile drawer visibility, compact message density toggle, and active workspace view |
| - [ ] | Hooks | [useDebounce.js](../frontend/src/hooks/useDebounce.js) | Prevents search & typing burst API calls |
| - [ ] | Hooks | [useMessageComposer.js](../frontend/src/hooks/useMessageComposer.js) | Encapsulates attachment validation, optimistic dispatch, and typing indicator emissions |
| - [ ] | Hooks | [useMessageActions.js](../frontend/src/hooks/useMessageActions.js) | Edit, delete, retry failed `clientMessageId`, and emoji reactions |
| - [ ] | Hooks | [useSocketEvents.js](../frontend/src/hooks/useSocketEvents.js) | Subscribes to `newMessage`, `channel:message-batch`, presence diffs, and calls `eventBus` |
| - [ ] | UI | [Chat.jsx](../frontend/src/pages/Chat.jsx) | 3-pane Discord layout routing between DMs, FriendsHub, Guild Text/Voice/Stage, and Forum views |
| - [ ] | UI | [Sidebar.jsx](../frontend/src/components/chat/Sidebar.jsx) | Searchable DM conversation list + unread counters |
| - [ ] | UI | [ConversationItem.jsx](../frontend/src/components/chat/ConversationItem.jsx) | Memoized (`React.memo`) conversation row with presence badge |
| - [ ] | UI | [ChatHeader.jsx](../frontend/src/components/chat/ChatHeader.jsx) | Active DM/channel header, density toggle, and drawer triggers |
| - [ ] | UI | [MessageList.jsx](../frontend/src/components/chat/MessageList.jsx) | `@tanstack/react-virtual` dynamic-height virtualizer supporting 10,000+ DOM-free messages |
| - [ ] | UI | [MessageBubble.jsx](../frontend/src/components/chat/MessageBubble.jsx) | Renders text/media/system variants via `messageRenderStrategy`, hover actions, retry button |
| - [ ] | UI | [MessageInput.jsx](../frontend/src/components/chat/MessageInput.jsx) | Rich message box + drag-and-drop file upload + emoji picker trigger |
| - [ ] | UI | [EmojiPopover.jsx](../frontend/src/components/chat/EmojiPopover.jsx) | Quick reaction picker popover |

**Hands-On Verification Lab:**
- Toggle **Offline** in Chrome DevTools Network tab, send 3 messages (queued with `clientMessageId`), toggle **Online**, and watch `OfflineOutbox` + `afterSeq` sync reconcile seamlessly without duplicates.
> **Companion Docs:** [Guide 01 — Redis Pub/Sub & Presence](./guides/01-REDIS-SCALING-AND-PUBSUB.md) | [Guide 09 — Delta Sync & Backpressure](./guides/09-DELTA-SYNC-IDEMPOTENCY-AND-BACKPRESSURE.md) | [Feature 04 Q&A](./features/FEATURE-04-ZERO-DROP-SYNC-BACKPRESSURE-RBAC-AND-BULLMQ.md)

---

## Track 3 — Frontend Resilience, SOLID Patterns & Live Diagnostics
> **Goal:** Inspect every Design Pattern (Circuit Breaker, Command/Outbox, Mediator, Strategy, Adapter) and the `Ctrl+Shift+D` live telemetry drawer.

**Execution Trace:**
`axios.js` error → `CircuitBreaker.js` (`CLOSED -> OPEN -> HALF_OPEN`) + `OfflineOutbox.js` → `eventBus.js` → `auditLogger.js` → `CircuitBreakerBanner.jsx` / `DiagnosticsDrawer.jsx`

### File-by-File Checklist (Track 3)

| Done | Pattern / Role | File | What It Does & Key Symbol to Inspect |
| :---: | :--- | :--- | :--- |
| - [ ] | State Machine | [CircuitBreaker.js](../frontend/src/core/resilience/CircuitBreaker.js) | Protects backend from `5xx` retry storms; ignores `4xx` validation errors (`execute`, `subscribe`) |
| - [ ] | FIFO Queue | [OfflineOutbox.js](../frontend/src/core/resilience/OfflineOutbox.js) | Persists undelivered `clientMessageId` messages across reloads and flushes in order |
| - [ ] | Adapter (LSP) | [storageAdapter.js](../frontend/src/core/storage/storageAdapter.js) | Safe `localStorage` wrapper falling back to memory Map in SSR/Node tests |
| - [ ] | Mediator | [eventBus.js](../frontend/src/core/events/eventBus.js) | Decoupled cross-module pub/sub (`on`, `emit`, `off`) |
| - [ ] | Ring Buffer | [auditLogger.js](../frontend/src/core/audit/auditLogger.js) | Fixed 200-entry structured audit trail (`AUTH`, `MESSAGING`, `RESILIENCE`, `SOCKET`) |
| - [ ] | Strategy (OCP) | [messageRenderStrategy.js](../frontend/src/core/patterns/messageRenderStrategy.js) | Extensible message renderer map replacing `if/else` chains (`registerMessageRenderer`) |
| - [ ] | Utility | [cn.js](../frontend/src/core/utils/cn.js) | `clsx` + `tailwind-merge` class merging helper |
| - [ ] | Hook | [useNetworkStatus.js](../frontend/src/hooks/useNetworkStatus.js) | Tracks `navigator.onLine` transitions cleanly |
| - [ ] | API | [telemetryApi.js](../frontend/src/services/api/telemetryApi.js) | Fetches live backend `/api/metrics` and `/api/ready` for Diagnostics Drawer |
| - [ ] | Common UI | [ErrorBoundary.jsx](../frontend/src/components/common/ErrorBoundary.jsx) | React render crash boundary with recovery button |
| - [ ] | Common UI | [CircuitBreakerBanner.jsx](../frontend/src/components/common/CircuitBreakerBanner.jsx) | Global sticky alert whenever `CircuitBreaker` opens + manual reset trigger |
| - [ ] | Common UI | [NetworkStatusBanner.jsx](../frontend/src/components/common/NetworkStatusBanner.jsx) | Displays offline queue depth while browser is disconnected |
| - [ ] | Common UI | [CommandPalette.jsx](../frontend/src/components/common/CommandPalette.jsx) | `Ctrl+K` quick switcher across channels, DMs, guilds, diagnostics, and shortcuts |
| - [ ] | Common UI | [KeyboardShortcutsModal.jsx](../frontend/src/components/common/KeyboardShortcutsModal.jsx) | `Ctrl+/` keyboard cheat-sheet dialog |
| - [ ] | Diagnostics | [DiagnosticsDrawer.jsx](../frontend/src/components/diagnostics/DiagnosticsDrawer.jsx) | `Ctrl+Shift+D` slide-over developer & SRE console |
| - [ ] | Diagnostics | [AuditTrailTab.jsx](../frontend/src/components/diagnostics/AuditTrailTab.jsx) | Live filterable table of client audit events + JSON export |
| - [ ] | Diagnostics | [ResilienceMetricsTab.jsx](../frontend/src/components/diagnostics/ResilienceMetricsTab.jsx) | Live Circuit Breaker controls, Outbox depth, and backend p95/event-loop lag gauges |
| - [ ] | Unit Tests | [verify-core.mjs](../frontend/scripts/verify-core.mjs) | 9 automated Node ESM unit suites testing all `core/*` & `services/api/*` modules |

**Hands-On Verification Lab:**
```powershell
cd frontend; npm test
```
> **Companion Docs:** [Guide 06 — SOLID & Resilience](./guides/06-SOLID-DESIGN-PATTERNS-AND-RESILIENCE.md) | [Guide 07 — React 19 Architecture](./guides/07-REACT-19-HIGH-PERFORMANCE-ARCHITECTURE.md) | [Feature 03 Q&A](./features/FEATURE-03-ENTERPRISE-FRONTEND-SOLID-AND-RESILIENCE.md)

---

## Track 4 — Social Graph (Users, Friends, Blocking & Notifications)
> **Goal:** See how user profiles, friend requests, block/IDOR guards, and real-time notifications stay fast with TanStack Query + Redis Cache-Aside.

**Execution Trace:**
`FriendsHub.jsx` → `useFriendsQueries.js` → `socialApi.js` → `friend.routes.js` → `friend.controller.js` → `User` model + `notification.helper.js` → `NotificationsDrawer.jsx`

### File-by-File Checklist (Track 4)

| Done | Layer | File | What It Does & Key Symbol to Inspect |
| :---: | :--- | :--- | :--- |
| - [ ] | Backend Users | [user.model.js](../backend/src/modules/users/user.model.js) | Schema, friends/blocked arrays, search indexes, and presence status fields |
| - [ ] | Backend Users | [user.routes.js](../backend/src/modules/users/user.routes.js) | Profile update, avatar upload, and user search routes |
| - [ ] | Backend Users | [user.controller.js](../backend/src/modules/users/user.controller.js) | Sanitizes profile updates and invalidates user search/contact caches |
| - [ ] | Backend Friends | [friend.routes.js](../backend/src/modules/friends/friend.routes.js) | Send/accept/reject friend request, remove friend, and block/unblock routes |
| - [ ] | Backend Friends | [friend.controller.js](../backend/src/modules/friends/friend.controller.js) | Handles MongoDB replica-set transactions with standalone `$addToSet`/`$pull` fallback |
| - [ ] | Backend Notifs | [notification.model.js](../backend/src/modules/notifications/notification.model.js) | Persistent notification schema (`friend_request`, `mention`, `message`) |
| - [ ] | Backend Notifs | [notification.helper.js](../backend/src/modules/notifications/notification.helper.js) | Reusable dispatcher writing notification doc + emitting to `user:<id>` socket room |
| - [ ] | Backend Notifs | [notification.routes.js](../backend/src/modules/notifications/notification.routes.js) | Paginated list, mark-read, mark-all-read, and clear endpoints |
| - [ ] | Backend Notifs | [notification.controller.js](../backend/src/modules/notifications/notification.controller.js) | Controller enforcing strict ownership checks (`userId === req.user.id`) |
| - [ ] | Frontend API | [socialApi.js](../frontend/src/services/api/socialApi.js) | Friend requests, user discovery, block/unblock, and profile update endpoints |
| - [ ] | Frontend API | [notificationApi.js](../frontend/src/services/api/notificationApi.js) | Notification fetch & read-state mutations |
| - [ ] | Hook & Store | [useFriendsQueries.js](../frontend/src/hooks/useFriendsQueries.js) | `@tanstack/react-query` cache keys & optimistic friend mutations |
| - [ ] | Hook & Store | [notificationStore.js](../frontend/src/stores/notificationStore.js) | Real-time unread notification badge counter & list state |
| - [ ] | UI Social | [FriendsHub.jsx](../frontend/src/components/social/FriendsHub.jsx) | Tabbed Discord-style Friends home panel |
| - [ ] | UI Social | [FriendListTab.jsx](../frontend/src/components/social/FriendListTab.jsx) | Online/All friends filter + 1-click DM launch |
| - [ ] | UI Social | [PendingRequestsTab.jsx](../frontend/src/components/social/PendingRequestsTab.jsx) | Inbound/outbound friend requests accept/decline controls |
| - [ ] | UI Social | [DiscoverUsersTab.jsx](../frontend/src/components/social/DiscoverUsersTab.jsx) | Debounced user discovery + friend request dispatch |
| - [ ] | UI Social | [NewChatModal.jsx](../frontend/src/components/social/NewChatModal.jsx) | Quick modal to open/create a DM with any contact |
| - [ ] | UI Drawers | [ContactInfoDrawer.jsx](../frontend/src/components/chat/ContactInfoDrawer.jsx) | Shared profile details + live Block/Unblock user toggle |
| - [ ] | UI Drawers | [NotificationsDrawer.jsx](../frontend/src/components/notifications/NotificationsDrawer.jsx) | Slide-over unread notification feed |
| - [ ] | UI Drawers | [ProfileModal.jsx](../frontend/src/components/profile/ProfileModal.jsx) | Tabbed self-profile, avatar uploader, and account settings modal |

> **Companion Docs:** [Phase 1 Log](./phases/PHASE-01-CORE-HARDENING.md) | [Phase 5B Log](./phases/PHASE-05B-FRONTEND-SOLID-REFACTOR-AND-DISCORD-WORKSPACE.md)

---

## Track 5 — Discord Guilds, Channels, 64-Bit Bitfield RBAC & BullMQ Workers
> **Goal:** Understand Discord-style permissions math (`BigInt` `1n << n`), Guild/Channel hierarchy, and background Dead-Letter Queues.

**Execution Trace:**
`WorkspaceRail.jsx` / `CreateGuildModal.jsx` → `guildStore.js` → `workspaceAdapter.js` → `guild.routes.js` → `guild.controller.js` → `guild.service.js` → `permissions.js` (`computeChannelPermissions`) → `channelMessage.model.js` ↔ `queue.js` (`BullMQ` + DLQ)

### File-by-File Checklist (Track 5)

| Done | Layer | File | What It Does & Key Symbol to Inspect |
| :---: | :--- | :--- | :--- |
| - [ ] | RBAC Engine | [permissions.js](../backend/src/modules/guilds/permissions.js) | `BigInt` bitfield masks (`PERMISSIONS.VIEW_CHANNEL`, `SPEAK`, `ADMINISTRATOR`) + `computeChannelPermissions` |
| - [ ] | Model | [guild.model.js](../backend/src/modules/guilds/guild.model.js) | Server metadata, ordered roles with bitfield strings, invite code, and member role mappings |
| - [ ] | Model | [channel.model.js](../backend/src/modules/guilds/channel.model.js) | Channels (`text`/`voice`/`stage`/`forum`), per-role allow/deny overrides, and atomic `lastSeq` |
| - [ ] | Model | [channelMessage.model.js](../backend/src/modules/guilds/channelMessage.model.js) | Channel-scoped `clientMessageId` partial unique index & `seq` delta timeline |
| - [ ] | Service | [guild.service.js](../backend/src/modules/guilds/guild.service.js) | Guild CRUD, atomic invite joining, RBAC enforcement, and channel delta sync |
| - [ ] | Controller | [guild.controller.js](../backend/src/modules/guilds/guild.controller.js) | Thin HTTP endpoints delegating to `guildService` |
| - [ ] | Routes | [guild.routes.js](../backend/src/modules/guilds/guild.routes.js) | `/api/guilds` routes protected by `protect` JWT middleware |
| - [ ] | Async Queue | [queue.js](../backend/src/infra/queue.js) | `JobQueueManager`: offloads emails to BullMQ (`redis` mode) or async memory worker with exponential retries & DLQ |
| - [ ] | Backend Tests | [verify-phase3.mjs](../backend/scripts/verify-phase3.mjs) | 5 suites proving `BigInt` RBAC overwrites, `RoomCoalescer`, `idempotency`, BullMQ DLQ, and metrics |
| - [ ] | Frontend API | [workspaceAdapter.js](../frontend/src/services/api/workspaceAdapter.js) | Hybrid REST + rich local fallback workspace adapter so guild UI works offline or online |
| - [ ] | Store | [guildStore.js](../frontend/src/stores/guildStore.js) | Active guild/channel selection, member roster, channel messages, and RBAC permission helpers |
| - [ ] | UI Guilds | [WorkspaceRail.jsx](../frontend/src/components/layout/WorkspaceRail.jsx) | Left Discord server rail (Home/DMs + Guild icons + Create/Join trigger) |
| - [ ] | UI Guilds | [CreateGuildModal.jsx](../frontend/src/components/guilds/CreateGuildModal.jsx) | Create new server or join via atomic invite code |
| - [ ] | UI Guilds | [GuildChannelSidebar.jsx](../frontend/src/components/guilds/GuildChannelSidebar.jsx) | Categorized channel tree (`text`, `forum`, `voice`, `stage`) + `</>` Copy Embed Snippet action |
| - [ ] | UI Guilds | [GuildChannelView.jsx](../frontend/src/components/guilds/GuildChannelView.jsx) | Channel timeline, search, emoji picker, and collapsible member roster sidebar |

**Hands-On Verification Lab:**
```powershell
cd backend; node scripts/verify-phase3.mjs
```
> **Companion Docs:** [Guide 10 — Bitfield RBAC & BullMQ](./guides/10-BITFIELD-RBAC-AND-BULLMQ-WORKERS.md) | [Phase 3 Log](./phases/PHASE-03-DISCORD-RBAC-DELTASYNC-BACKPRESSURE-BULLMQ.md) | [Feature 04 Q&A](./features/FEATURE-04-ZERO-DROP-SYNC-BACKPRESSURE-RBAC-AND-BULLMQ.md)

---

## Track 6 — LiveKit WebRTC SFU, Screen Share & Go-Live Stage
> **Goal:** Understand how RBAC-scoped Room JWTs, Simulcast media tracks, Web Audio active speaker detection, and SHA-256 LiveKit webhooks sync rooms across nodes.

**Execution Trace:**
`UserVoiceDock.jsx` / `LiveMediaStage.jsx` → `mediaApi.js` → `media.routes.js` → `media.service.js` (`livekitAuth.js`) → LiveKit SFU (`livekit.yaml`) → `POST /api/media/webhook` (`rawBody` SHA-256 check) → `mediaRoomState.js` + `socketGateway.js` (`media:roster-updated`) ↔ `livekitClientAdapter.js`

### File-by-File Checklist (Track 6)

| Done | Layer | File | What It Does & Key Symbol to Inspect |
| :---: | :--- | :--- | :--- |
| - [ ] | Infra SFU | [livekit.yaml](../infra/livekit/livekit.yaml) | Self-hosted LiveKit SFU + embedded TURN/STUN UDP ports wired to PulseMesh Redis |
| - [ ] | Token Engine | [livekitAuth.js](../backend/src/modules/media/livekitAuth.js) | Zero-dep HMAC-SHA256 LiveKit JWT generator + raw SHA-256 webhook signature verifier (`verifyLiveKitWebhook`) |
| - [ ] | Room State | [mediaRoomState.js](../backend/src/modules/media/mediaRoomState.js) | Tracks live voice/stage participants, Stage `raisedHands`, and speaker promotions across Redis/memory |
| - [ ] | Service | [media.service.js](../backend/src/modules/media/media.service.js) | Checks `SPEAK`/`STREAM` RBAC bits before minting tokens, handles Raise Hand, Promote & Mute |
| - [ ] | Controller | [media.controller.js](../backend/src/modules/media/media.controller.js) | Token endpoint, stage actions, and raw-body verified `/webhook` handler |
| - [ ] | Routes | [media.routes.js](../backend/src/modules/media/media.routes.js) | `/api/media/:channelId/token`, `/raise-hand`, `/promote`, and public signed `/webhook` |
| - [ ] | Backend Tests | [verify-phase4.mjs](../backend/scripts/verify-phase4.mjs) | 4 suites testing JWT grants, SHA-256 webhook tampering rejection, Raise Hand -> Promote, & metrics |
| - [ ] | Frontend API | [mediaApi.js](../frontend/src/services/api/mediaApi.js) | Token fetch + stage raise-hand / promote / lower-hand HTTP calls |
| - [ ] | Frontend SFU | [livekitClientAdapter.js](../frontend/src/core/media/livekitClientAdapter.js) | Dynamic `import("livekit-client")` bundle-splitter + Simulcast track publishing & Web Audio active speaker |
| - [ ] | UI Voice | [UserVoiceDock.jsx](../frontend/src/components/layout/UserVoiceDock.jsx) | Bottom Discord-style voice status dock (Mic, Deafen, Screen Share, Disconnect) |
| - [ ] | UI Stage | [LiveMediaStage.jsx](../frontend/src/components/live/LiveMediaStage.jsx) | Full interactive Video/Stage grid, 1080p60 Screen Share stage, Raise Hand & Speaker Promotion |
| - [ ] | UI Preview | [LiveStagePreviewModal.jsx](../frontend/src/components/live/LiveStagePreviewModal.jsx) | Pre-join camera/mic device enumerator (`getUserMedia`/`enumerateDevices`) |

**Hands-On Verification Lab:**
```powershell
cd backend; node scripts/verify-phase4.mjs
```
> **Companion Docs:** [Guide 03 — WebRTC & Protocols](./guides/03-WEBRTC-LIVEKIT-AND-PROTOCOLS-GUIDE.md) | [Guide 11 — LiveKit SFU & Simulcast](./guides/11-LIVEKIT-SFU-TOKENS-WEBHOOKS-AND-SIMULCAST.md) | [Feature 05 Q&A](./features/FEATURE-05-WEBRTC-LIVEKIT-SFU-VOICE-VIDEO-AND-STAGE.md)

---

## Track 7 — Social Forum (`ZSET`), Widget SDK, Observability & Multi-Node Chaos Lab
> **Goal:** Inspect Redis `ZSET` feed ranking, the cross-origin `postMessage` Widget SDK, Prometheus/Grafana monitoring, and multi-node Nginx chaos failover.

**Execution Trace:**
- **Forum:** `ForumChannelView.jsx` → `forumAdapter.js` → `forum.routes.js` → `forum.service.js` → `forumFeedCache.js` (`ZSET` gravity ranking)
- **Widget:** Host site `<script src="/api/widget/sdk.js">` (`pulsemesh-widget.js`) → `<iframe src="/embed">` (`EmbedWidget.jsx`) ↔ `widgetBridge.js` → `widget.routes.js` → `socketGateway` (`isWidgetGuest`)
- **Cluster & Chaos:** `nginx.conf` (`ip_hash` + `Upgrade` + `proxy_next_upstream`) → `api-1`/`api-2` (`X-PulseMesh-Instance`, `503 DRAINING`) → `prometheus.yml` → `verify-phase7.mjs` / `chaos-failover-test.js`

### File-by-File Checklist (Track 7)

| Done | Domain | File | What It Does & Key Symbol to Inspect |
| :---: | :--- | :--- | :--- |
| - [ ] | Forum Cache | [forumFeedCache.js](../backend/src/modules/forum/forumFeedCache.js) | `computeHotScore` logarithmic gravity + Redis `ZSET` (`hot` & `latest`) with memory fallback |
| - [ ] | Forum Models | [forumPost.model.js](../backend/src/modules/forum/forumPost.model.js) | Thread posts with tags, pin flag, vote tallies, and `clientPostId` partial unique index |
| - [ ] | Forum Models | [forumComment.model.js](../backend/src/modules/forum/forumComment.model.js) | Nested/flat thread comments linked to `ForumPost` |
| - [ ] | Forum API | [forum.service.js](../backend/src/modules/forum/forum.service.js) | Post creation, upvote toggle, pin/unpin, comment creation, and `ZSET` re-indexing |
| - [ ] | Forum API | [forum.controller.js](../backend/src/modules/forum/forum.controller.js) | Thin HTTP controller reading `req.validatedQuery` for sort & tag filters |
| - [ ] | Forum API | [forum.routes.js](../backend/src/modules/forum/forum.routes.js) | `/api/forum/:channelId/posts` CRUD + upvote/pin/comment routes |
| - [ ] | Forum UI | [forumAdapter.js](../frontend/src/services/api/forumAdapter.js) | Hybrid REST + client-side `ZSET`-style fallback adapter keeping pinned posts first |
| - [ ] | Forum UI | [ForumChannelView.jsx](../frontend/src/components/guilds/ForumChannelView.jsx) | Hot/Latest switcher, tag filters, composer modal, and interactive thread drawer |
| - [ ] | Widget API | [widget.service.js](../backend/src/modules/widget/widget.service.js) | Serves standalone `sdk.js` + maintains guest widget feed with `clientMessageId` dedup |
| - [ ] | Widget API | [widget.controller.js](../backend/src/modules/widget/widget.controller.js) | Sets `Cross-Origin-Resource-Policy: cross-origin` + emits `widget:message` |
| - [ ] | Widget API | [widget.routes.js](../backend/src/modules/widget/widget.routes.js) | Public cross-origin endpoints (`/sdk.js`, `/channels/:widgetKey`, `/messages`) |
| - [ ] | Widget SDK | [pulsemesh-widget.js](../frontend/public/pulsemesh-widget.js) | Zero-dependency floating chat launcher injecting the `/embed` iframe onto any website |
| - [ ] | Widget SDK | [widgetBridge.js](../frontend/src/core/widget/widgetBridge.js) | Origin-verified `window.postMessage` envelope validator rejecting spoofed parent frames |
| - [ ] | Widget UI | [EmbedWidget.jsx](../frontend/src/pages/EmbedWidget.jsx) | Lightweight standalone public `/embed` live chat & guest room view |
| - [ ] | Observability | [metrics.js](../backend/src/infra/metrics.js) | `perf_hooks` event-loop lag + rolling p50/p95/p99 latency + Prometheus text `/metrics` |
| - [ ] | Observability | [prometheus.yml](../infra/monitoring/prometheus.yml) | Scrapes local `:5000` (`pulsemesh-backend`) & cluster `api-1:5000`, `api-2:5000` (`pulsemesh-cluster`) |
| - [ ] | Observability | [datasources/prometheus.yml](../infra/monitoring/grafana/provisioning/datasources/prometheus.yml) | Auto-provisions Prometheus datasource inside Grafana on boot |
| - [ ] | Cluster Infra | [Dockerfile](../backend/Dockerfile) | Hardened `node:24-alpine` non-root image with `/api/health` `HEALTHCHECK` |
| - [ ] | Cluster Infra | [nginx.conf](../infra/nginx/nginx.conf) | Sticky `ip_hash` WebSocket `Upgrade` proxy + `proxy_next_upstream` 502/503/504 failover |
| - [ ] | Cluster Infra | [docker-compose.yml](../docker-compose.yml) | Compose profiles: default `redis`, `local-db`, `monitoring`, `media` (LiveKit), `cluster` (`api-1/2` + Nginx) |
| - [ ] | Verification | [verify-phase6.mjs](../backend/scripts/verify-phase6.mjs) | 3 suites verifying `ZSET` hot vs latest ranking, widget dedup, `CORP` headers & guest socket jail |
| - [ ] | Verification | [verify-phase7.mjs](../backend/scripts/verify-phase7.mjs) | 4 suites testing `X-PulseMesh-Instance`, `503 DRAINING` proxy failover, live node kill & config invariants |
| - [ ] | Verification | [run-tests.mjs](../backend/scripts/run-tests.mjs) | Sequential runner executing all 16 automated backend suites (`Phases 3, 4, 6, 7`) |
| - [ ] | Load & Chaos | [http-load-test.js](../load-tests/http-load-test.js) | High-concurrency Node HTTP RPS & latency SLO benchmark |
| - [ ] | Load & Chaos | [socket-load-test.js](../load-tests/socket-load-test.js) | Concurrent Socket.IO connection & broadcast fan-out stress tool |
| - [ ] | Load & Chaos | [k6-chat-suite.js](../load-tests/k6-chat-suite.js) | Grafana k6 ramped load script with p95/error-rate thresholds |
| - [ ] | Load & Chaos | [chaos-failover-test.js](../load-tests/chaos-failover-test.js) | Kills `api-1` mid-flight under HTTP + WS load (`764 reqs / 0.00% errors / 100% WS reconnect`) |
| - [ ] | Release Script | [release-next-feature.ps1](../scripts/release-next-feature.ps1) | PowerShell stacked-branch release queue & PR sync automation |

**Hands-On Verification Lab:**
```powershell
cd backend; npm test; if ($LASTEXITCODE -eq 0) { npm run loadtest:chaos }
```
> **Companion Docs:** [Guide 05 — Prometheus & Grafana](./guides/05-PROMETHEUS-GRAFANA-OBSERVABILITY.md) | [Guide 12 — ZSET & Widget SDK](./guides/12-REDIS-ZSET-FEED-RANKING-AND-POSTMESSAGE-WIDGET-SDK.md) | [Guide 13 — Nginx & Chaos Engineering](./guides/13-NGINX-STICKY-WEBSOCKETS-AND-CHAOS-ENGINEERING.md) | [Feature 06 Q&A](./features/FEATURE-06-SOCIAL-FORUM-ZSET-RANKING-AND-WIDGET-SDK.md) | [Feature 07 Q&A](./features/FEATURE-07-MULTI-NODE-FAILOVER-CHAOS-ENGINEERING-AND-PRODUCTION-READINESS.md)

---

## 2. Instant Interview Topic Lookup ("If Asked About X → Open These 2 Files")

| Interview Topic | Open These 2 Implementation Files | Quick Guide to Refresh |
| :--- | :--- | :--- |
| **JWT Type Confusion & Revocation** | [tokenUtil.js](../backend/src/shared/utils/tokenUtil.js) + [authMiddleware.js](../backend/src/shared/middleware/authMiddleware.js) | [Feature 01](./features/FEATURE-01-CORE-SECURITY-AND-MODULAR-ARCHITECTURE.md) |
| **Fixing $O(N^2)$ Socket Presence Storms** | [presenceService.js](../backend/src/gateway/presenceService.js) + [socketGateway.js](../backend/src/gateway/socketGateway.js) | [Guide 01](./guides/01-REDIS-SCALING-AND-PUBSUB.md) |
| **Zero-Drop Messaging (`clientMessageId` + `seq`)** | [idempotency.js](../backend/src/infra/idempotency.js) + [message.service.js](../backend/src/modules/messaging/message.service.js) | [Guide 09](./guides/09-DELTA-SYNC-IDEMPOTENCY-AND-BACKPRESSURE.md) |
| **Hot-Room 100ms Batching & Load Shedding** | [backpressureEngine.js](../backend/src/gateway/backpressureEngine.js) + [metrics.js](../backend/src/infra/metrics.js) | [Guide 09](./guides/09-DELTA-SYNC-IDEMPOTENCY-AND-BACKPRESSURE.md) |
| **Discord 64-Bit `BigInt` Permission Overwrites** | [permissions.js](../backend/src/modules/guilds/permissions.js) + [guild.service.js](../backend/src/modules/guilds/guild.service.js) | [Guide 10](./guides/10-BITFIELD-RBAC-AND-BULLMQ-WORKERS.md) |
| **BullMQ Async Retries & Dead-Letter Queue** | [queue.js](../backend/src/infra/queue.js) + [redis.js](../backend/src/infra/redis.js) | [Guide 10](./guides/10-BITFIELD-RBAC-AND-BULLMQ-WORKERS.md) |
| **Self-Hosted WebRTC LiveKit SFU & SHA-256 Webhooks** | [livekitAuth.js](../backend/src/modules/media/livekitAuth.js) + [app.js](../backend/src/app.js) (`rawBody`) | [Guide 11](./guides/11-LIVEKIT-SFU-TOKENS-WEBHOOKS-AND-SIMULCAST.md) |
| **Frontend Circuit Breaker & Offline Outbox** | [CircuitBreaker.js](../frontend/src/core/resilience/CircuitBreaker.js) + [OfflineOutbox.js](../frontend/src/core/resilience/OfflineOutbox.js) | [Guide 06](./guides/06-SOLID-DESIGN-PATTERNS-AND-RESILIENCE.md) |
| **10k+ Message Virtualization & Slice Selectors** | [MessageList.jsx](../frontend/src/components/chat/MessageList.jsx) + [chatStore.js](../frontend/src/stores/chatStore.js) | [Guide 07](./guides/07-REACT-19-HIGH-PERFORMANCE-ARCHITECTURE.md) |
| **Redis `ZSET` Gravity Ranking (`hot` vs `latest`)** | [forumFeedCache.js](../backend/src/modules/forum/forumFeedCache.js) + [forum.service.js](../backend/src/modules/forum/forum.service.js) | [Guide 12](./guides/12-REDIS-ZSET-FEED-RANKING-AND-POSTMESSAGE-WIDGET-SDK.md) |
| **Sandboxed Guest Widgets & Origin-Verified `postMessage`** | [widgetBridge.js](../frontend/src/core/widget/widgetBridge.js) + [pulsemesh-widget.js](../frontend/public/pulsemesh-widget.js) | [Guide 12](./guides/12-REDIS-ZSET-FEED-RANKING-AND-POSTMESSAGE-WIDGET-SDK.md) |
| **Sticky Nginx `ip_hash`, Graceful `503` Drain & Chaos** | [nginx.conf](../infra/nginx/nginx.conf) + [chaos-failover-test.js](../load-tests/chaos-failover-test.js) | [Guide 13](./guides/13-NGINX-STICKY-WEBSOCKETS-AND-CHAOS-ENGINEERING.md) |
