# Phase 1 Engineering Log — Core Hardening, Security & Service Layer

**Status:** Completed  
**Goal:** Eliminate critical runtime/database bugs, close security gaps, decouple business logic into a clean service layer, and stabilize the frontend build and real-time socket sync.

---

## 1. Critical Bugs Fixed
1. **ESM `dotenv` Import Order (`backend/config/loadEnv.js`, `backend/server.js`)**:
   - Moved `dotenv.config()` into `loadEnv.js` imported as line 1 of `server.js`, and converted `tokenUtil.js`, `emailService.js`, and `uploadService.js` to lazy `process.env` reads.
2. **Fatal Multikey Unique Index (`backend/models/Conversation.js`)**:
   - Replaced broken `unique: true` on `participants` array (which prevented users from having >1 conversation) with deterministic `directKey` (`sortedId1:sortedId2`) and a partial unique index `unique_direct_conversation_key`, plus atomic `findOneAndUpdate` upsert.
   - Added startup cleanup `dropStaleConversationIndex()` in `backend/config/db.js`.
3. **Express 5 Read-Only `req.query` (`backend/middleware/validator.js`)**:
   - Express 5 throws when assigning `req.query = value`. Updated `validateRequest` to attach sanitized query params to `req.validatedQuery`, and updated controllers to read `req.validatedQuery || req.query`.
4. **Broken `rateLimiter` Wiring (`backend/server.js`, `backend/middleware/rateLimiter.js`)**:
   - Fixed `rateLimiter.general` (`undefined`) -> `generalLimiter`, wired `authLimiter` on `/api/auth/*` and `messageLimiter` on `POST /api/message/send`, and made `keyGenerator` IPv6-safe for `express-rate-limit` v8.
5. **Frontend Receiver & Typing Event Mismatch (`frontend/src/components/chat/MessageInput.jsx`)**:
   - Fixed `participants[0]` bug (which caused users to message themselves) and aligned `typing:start`/`typing:stop` to `user:typing`/`user:stopped-typing`.
6. **Tailwind CSS v4 + Vite 8 (`frontend/vite.config.js`, `frontend/src/index.css`)**:
   - Installed `@tailwindcss/vite`, registered `tailwindcss()` in Vite config, and moved Google Fonts `@import` above `@import "tailwindcss";`.

## 2. Security & Architecture Improvements
- **Token Confusion Prevention (`backend/utils/tokenUtil.js`, `backend/middleware/authMiddleware.js`)**: `verifyToken(token, expectedType)` enforces `access`, `verification`, or `reset` token types; `User.passwordChangedAt` invalidates older reset tokens.
- **Non-Blocking Logger (`backend/utils/logger.js`)**: Replaced `fs.appendFileSync` with `fs.createWriteStream` + circular-safe serializer.
- **Middleware Stack (`backend/server.js`)**: Activated `helmet()`, unified `corsMiddleware()` shared with Socket.IO, `morgan`, `notFoundHandler`, `errorHandler`, and graceful `SIGINT`/`SIGTERM` shutdown.
- **Service Layer (`backend/services/authService.js`, `backend/services/messageService.js`)**: Extracted business logic from controllers, implemented real Google ID token verification, fixed IDOR on message reactions, enforced `blockedUsers` checks, and wired real-time Socket.IO emits for send/edit/delete/read/reactions/notifications.
- **Multi-Tab Socket Rooms (`backend/socket/index.js`)**: Connected sockets join `user:<userId>` rooms so all tabs/devices receive live sync.

## 3. Verification Summary
- All backend `.js` files passed `node --check`.
- Isolated Express 5 + Socket.IO + Helmet + CORS + Rate Limiter smoke test passed (`/api/health` 200 OK with `x-content-type-options: nosniff`, protected route 401, unknown route 404).
- Frontend production build (`npm run build`) succeeded in `2.56s` with compiled Tailwind utilities verified in CSS output.
