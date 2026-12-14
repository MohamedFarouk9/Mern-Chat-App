# ChatFlow Architecture Documentation

This document serves as the central architectural reference for the ChatFlow application. It explains how the frontend, backend, database, and real-time sockets interact. 

*Note: This file will be updated as new features (like Social/Friends) are fully implemented.*

---

## 1. High-Level Architecture

ChatFlow is a real-time messaging application built on the **MERN** stack:
- **MongoDB**: NoSQL database for flexible data storage.
- **Express.js**: Backend web framework for REST API routing.
- **React 19 (Vite)**: Frontend library for building the user interface.
- **Node.js**: Runtime environment for the backend server.

Additionally, it uses **Socket.io** for bi-directional, real-time communication between the client and server.

### System Flow
1. **Client** makes a standard HTTP REST request (via Axios) to the **Server** for CRUD operations (e.g., login, fetch messages).
2. **Server** validates the request, queries the **MongoDB** database via Mongoose models, and returns JSON.
3. For real-time events (e.g., sending a message, typing), the **Client** emits a Socket event to the **Server**.
4. The **Server** processes the event and broadcasts it to the relevant connected clients.
5. The receiving **Client** catches the socket event and updates the **Zustand** global state store, triggering a React re-render.

---

## 2. Database Schemas (Mongoose)

The backend data is modeled into four primary collections.

### User Schema (`User.js`)
Stores user authentication and profile data, as well as social connections.
- **Core Info**: `email`, `password` (hashed), `firstName`, `lastName`, `username`, `profileImage`.
- **Status**: `isVerified`, `status` (online, offline, dnd).
- **Socials**: `friends` (array of ObjectIds), `friendRequests` (array of outgoing/incoming requests), `blockedUsers`.
- **Security**: Password reset tokens and email verification tokens.

### Conversation Schema (`Conversation.js`)
Acts as a container for messages between two or more participants.
- **participants**: Array of User ObjectIds.
- **isGroup**: Boolean flag for group chats.
- **lastMessage**: Reference to the most recent Message ObjectId (used for rendering the sidebar quickly without querying all messages).

### Message Schema (`Message.js`)
Represents an individual chat message.
- **conversationId**: Reference to the Conversation it belongs to.
- **senderId**: Reference to the User who sent it.
- **content**: Text content of the message.
- **attachments**: Array of file URLs (images, docs).
- **isRead**: Boolean indicating if the receiver has seen it.
- **isDeleted**: Soft-delete flag.

### Notification Schema (`Notification.js`)
Tracks alerts for the user.
- **recipient**: The User receiving the notification.
- **type**: Enum (e.g., 'friend_request', 'new_message', 'system').
- **content**: The notification text.
- **read**: Boolean indicating if it has been viewed.

---

## 3. Frontend State Management

The frontend uses two different state management paradigms based on the type of data:

### React Context (`AuthContext.jsx` & `SocketContext.jsx`)
Used for **Infrastructure State**.
- **AuthContext**: Holds the JWT token, the current authenticated `user` object, and exposes auth methods (`login`, `register`, `logout`, `resetPassword`). It is the highest level of state because almost everything depends on knowing *who* the user is.
- **SocketContext**: Holds the active `socket` connection instance. It ensures only one WebSocket connection is established per user session.

### Zustand Stores (`chatStore.js` & `notificationStore.js`)
Used for **Domain Data State**. Zustand is used here because it is extremely fast, prevents unnecessary re-renders, and doesn't require wrapping the app in deeply nested Providers.
- **chatStore**: Holds `conversations` (sidebar list), `selectedConv` (active chat), `messages` (active chat's messages), `onlineUsers` (who is currently connected), and `typingUsers` (map of who is currently typing in which conversation).
- **notificationStore**: Holds the array of unread alerts.

---

## 4. Real-Time Sockets: How It Works

Socket.io bridges the gap between the stateless HTTP REST API and the need for instant updates.

### The Socket Bridge (`useSocketEvents.js`)
This custom React hook is the glue between Socket.io and Zustand. It listens for incoming events from the server and updates the global state.

**Flow Example: Receiving a Message**
1. User A clicks "Send". The frontend makes an HTTP POST request to `/api/message/send`.
2. The backend saves the message to MongoDB, updates the `Conversation`'s `lastMessage`, and returns an HTTP 200 OK to User A.
3. Simultaneously, the backend finds User B's active socket connection and emits a `new:message` event containing the saved message data.
4. User B's frontend, running `useSocketEvents.js`, catches `socket.on('new:message')`.
5. The hook calls `chatStore.addMessage(newMessage)`.
6. Zustand updates its internal `messages` array.
7. The `MessageList.jsx` component, which is subscribed to `chatStore.messages`, automatically re-renders to display the new message.

### Typing Indicators
Typing indicators do **not** touch the database or HTTP API. They are purely Socket-based to be as fast as possible.
1. When User A types in `MessageInput.jsx`, the frontend emits `typing:start`.
2. The backend receives it and broadcasts `typing:start` to User B.
3. User B's frontend catches it and updates the `typingUsers` object in Zustand.
4. `ChatHeader.jsx` observes `typingUsers` and displays the animated `...` indicator.
5. If User A stops typing for 2 seconds, a debounced timer fires and emits `typing:stop`, hiding the indicator for User B.

---

## 5. Next Steps / WIP

- **Phase 5 (Social Features)**: Implementing the `/friends` UI, debounced database searching for users, and real-time friend request management. This document will be updated once the components and Redux/Zustand flows for friends are finalized.
