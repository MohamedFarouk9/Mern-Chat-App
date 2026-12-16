# Quick Guide 07: React 19 High-Performance Architecture

> **الخلاصة بالعربي:** عشان الواجهة (Frontend) تستحمل شات فيه آلاف الرسائل وضغط Socket.IO عالي من غير ما المتصفح يهنج، اعتمدنا 5 تقنيات أساسية في React 19:
> 1) **Virtualization** (`@tanstack/react-virtual`) لرسم الرسائل الظاهرة على الشاشة فقط، 2) **Server-State Caching** (`@tanstack/react-query`)، 3) **Fine-grained Selectors** (`useShallow` + `React.memo`)، 4) **Route/Drawer Code Splitting** (`React.lazy`)، و 5) **Optimistic UI**.

---

## 1. Why Naive React Chat Lists Collapse at Scale

Rendering 5,000 messages directly with `messages.map(...)` creates **50,000+ DOM nodes** (bubbles, avatars, reaction pills, SVGs). Every incoming typing event or scroll triggers expensive browser layout recalculations, dropping FPS below 15fps.

### How `@tanstack/react-virtual` Solves This (`MessageList.jsx`)
```mermaid
flowchart TB
    AllMsgs["10,000 Messages + Date Dividers (in JS Memory)"] --> Virt["useVirtualizer (overscan: 10)"]
    Virt --> DOM["Only ~18 Visible DOM Nodes Rendered at Any Time"]
    DOM --> Scroll["Smooth 60fps Scrolling + Dynamic Height Measure"]
```
- Only ~15–25 DOM rows exist at once inside a fixed-height positioned spacer (`virtualizer.getTotalSize()`).
- Combined with cursor pagination (`before: nextCursor`), initial load renders in `<15ms`.

---

## 2. Server State (`@tanstack/react-query`) vs Client/Socket State (`Zustand`)

| State Type | Tool in PulseMesh | Examples |
| :--- | :--- | :--- |
| **Server Cache State** | `@tanstack/react-query` | Fetching conversations, message history pages, friends list, mutual friends, notifications, debounced user search |
| **Real-Time & Client UI State** | `Zustand` (`chatStore`, `uiStore`, `notificationStore`) | Incoming WebSocket messages, typing indicators, online presence set, theme, active drawers, reply/edit context |

- **Why separate them?** React Query handles request deduplication, `staleTime` caching, and background invalidation (`invalidateQueries`), while Zustand handles synchronous sub-millisecond WebSocket mutations (`addMessage`, `updateUserStatus`).

---

## 3. Render Budget & Bundle Optimization

1. **`useShallow` + `React.memo`:** [`ConversationItem.jsx`](../../frontend/src/components/chat/ConversationItem.jsx) and [`MessageBubble.jsx`](../../frontend/src/components/chat/MessageBubble.jsx) are wrapped in `React.memo` and subscribe to primitive slices via `useShallow`, preventing cascading re-renders across the sidebar and message list.
2. **`React.lazy` + `Suspense`:** Auth pages (`Login`, `Register`, `ForgotPassword`, `ResetPassword`, `VerifyEmail`) and secondary workspace panels (`FriendsHub`, `DiagnosticsDrawer`, `ContactInfoDrawer`, `NotificationsDrawer`, `ProfileModal`, `LiveStagePreviewModal`) are split into separate async JS chunks — keeping the initial critical bundle fast!
3. **`useDebounce` (`300ms`):** Prevents user search inputs from firing dozens of HTTP requests while typing.

---

## 4. Quick Interview Q&A

1. **Q: Why use `@tanstack/react-virtual` instead of `react-window` for chat messages?**  
   *A:* Chat messages vary dramatically in height (1-line text vs multi-paragraph replies with images). `@tanstack/react-virtual` provides native `measureElement` dynamic sizing out-of-the-box with React 19 compatibility and zero external runtime overhead.
2. **Q: How does Optimistic UI avoid duplicate messages when the WebSocket broadcast arrives?**  
   *A:* Every optimistic message carries a UUID `clientMessageId`. When HTTP `POST /api/message/send` resolves or `socket.on('message:receive')` fires, `reconcileMessage()` / `addMessage()` checks both `_id` and `clientMessageId`, replacing the pending bubble cleanly without duplication.
