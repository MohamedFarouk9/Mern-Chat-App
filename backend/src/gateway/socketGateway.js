// PulseMesh Socket.IO Gateway
// Manages authenticated WebSocket connections, horizontal Redis Pub/Sub adapter,
// O(K) Scoped Presence broadcasts, TTL heartbeats, and conversation rooms.

import mongoose from "mongoose";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { SOCKET_EVENTS } from "../config/constants.js";
import { verifyToken } from "../shared/utils/tokenUtil.js";
import { getCorsOptions } from "../shared/middleware/corsMiddleware.js";
import { createSocketAdapterClients } from "../infra/redis.js";
import { CACHE_KEYS, getOrSet } from "../infra/cache.js";
import logger from "../infra/logger.js";
import User from "../modules/users/user.model.js";
import Conversation from "../modules/messaging/conversation.model.js";
import Channel from "../modules/guilds/channel.model.js";
import * as presenceService from "./presenceService.js";
import { roomCoalescer, shouldShedEvent } from "./backpressureEngine.js";

/** @type {{ activeSockets: number, totalConnections: number, totalEvents: number, adapterMode: string }} */
const socketMetrics = {
  activeSockets: 0,
  totalConnections: 0,
  totalEvents: 0,
  adapterMode: "memory",
};

/**
 * Emits a real-time event to every active tab/device of a specific user via their `user:<id>` room.
 *
 * @param {Server | null} io - Socket.IO server instance.
 * @param {string | import("mongoose").Types.ObjectId} userId - Recipient user ID.
 * @param {string} event - Event name from SOCKET_EVENTS.
 * @param {any} data - Serializable JSON payload.
 * @returns {void}
 */
export const emitToUser = (io, userId, event, data) => {
  if (!io || !userId) return;
  io.to(`user:${userId.toString()}`).emit(event, data);
};

/**
 * Returns live Socket.IO runtime counters for `/api/metrics` and Prometheus `/metrics`.
 *
 * @returns {{ activeSockets: number, totalConnections: number, totalEvents: number, adapterMode: string }}
 */
export const getSocketMetrics = () => ({ ...socketMetrics });

/**
 * Resolves the deduplicated list of contact IDs (friends + conversation partners)
 * who should receive presence updates for `userId`.
 * Cached in Redis for 60s; skips DB queries cleanly when MongoDB is disconnected (e.g. isolated load tests).
 *
 * @param {string} userId - Target user ID.
 * @returns {Promise<string[]>} Array of contact user IDs excluding `userId`.
 */
async function getUserAudienceIds(userId) {
  if (mongoose.connection.readyState !== 1 || !mongoose.Types.ObjectId.isValid(userId)) {
    return [];
  }

  return getOrSet(CACHE_KEYS.userContacts(userId), 60, async () => {
    try {
      const [userDoc, convDocs] = await Promise.all([
        User.findById(userId).select("friends").lean(),
        Conversation.find({ participants: userId }).select("participants").lean(),
      ]);

      const audienceSet = new Set();

      if (userDoc?.friends) {
        userDoc.friends.forEach((fid) => audienceSet.add(fid.toString()));
      }

      if (Array.isArray(convDocs)) {
        convDocs.forEach((conv) => {
          conv.participants?.forEach((pid) => audienceSet.add(pid.toString()));
        });
      }

      audienceSet.delete(userId.toString());
      return Array.from(audienceSet);
    } catch (error) {
      logger.warn("Failed to resolve scoped audience IDs", {
        userId,
        message: error.message,
      });
      return [];
    }
  });
}

/**
 * Safely updates a user's persisted `status` and `lastSeen` timestamp in MongoDB
 * when MongoDB is connected and `userId` is a valid ObjectId.
 *
 * @param {string} userId - User ID.
 * @param {"online" | "offline"} status - New presence status.
 * @returns {Promise<void>}
 */
async function persistUserPresenceStatus(userId, status) {
  if (mongoose.connection.readyState !== 1 || !mongoose.Types.ObjectId.isValid(userId)) {
    return;
  }

  try {
    await User.findByIdAndUpdate(userId, {
      status,
      lastSeen: new Date(),
    });
  } catch (error) {
    logger.warn("Failed to update user presence status in DB", {
      userId,
      status,
      message: error.message,
    });
  }
}

/**
 * Broadcasts a user's presence transition ONLY to their scoped contacts' personal rooms
 * (`user:<contactId>`), eliminating the $O(N^2)$ global `io.emit()` broadcast storm.
 *
 * @param {Server} io - Socket.IO server instance.
 * @param {string} userId - User whose status changed.
 * @param {string[]} audienceIds - Contact user IDs to notify.
 * @param {"online" | "offline"} status - Presence status.
 * @returns {void}
 */
function broadcastScopedPresence(io, userId, audienceIds, status) {
  if (!Array.isArray(audienceIds) || audienceIds.length === 0) return;

  const payload = {
    userId,
    status,
    ...(status === "offline" ? { lastSeen: new Date().toISOString() } : {}),
  };

  audienceIds.forEach((contactId) => {
    io.to(`user:${contactId}`).emit(SOCKET_EVENTS.USER_STATUS_CHANGED, payload);
  });
}

/**
 * Initializes the PulseMesh Socket.IO server, attaches `@socket.io/redis-adapter` when
 * Redis is ready, enforces JWT authentication, and registers real-time handlers.
 *
 * @param {import("http").Server} server - Node HTTP server instance.
 * @returns {Promise<Server>} Configured Socket.IO server instance.
 */
export const initSocket = async (server) => {
  const io = new Server(server, {
    cors: getCorsOptions(),
    pingInterval: 25000,
    pingTimeout: 20000,
    maxHttpBufferSize: 1e6,
    perMessageDeflate: {
      threshold: 1024,
    },
  });

  // Attach Redis Pub/Sub adapter for multi-node horizontal scaling when Redis is ready
  const adapterClients = await createSocketAdapterClients();
  if (adapterClients) {
    io.adapter(createAdapter(adapterClients.pubClient, adapterClients.subClient));
    socketMetrics.adapterMode = "redis";
    logger.info("✅ Socket.IO attached @socket.io/redis-adapter");
  } else {
    socketMetrics.adapterMode = "memory";
    logger.info("Socket.IO running with single-node memory adapter");
  }
  /** @type {any} */ (io).adapterMode = socketMetrics.adapterMode;

  // Bind 100ms Hot-Room Coalescing Engine to Socket.IO room broadcasts
  roomCoalescer.setEmitter((roomKey, eventName, payload) => {
    io.to(roomKey).emit(eventName, payload);
  });

  /* --------------------------------------------------------------------------
     Socket Middleware: Authenticate user via strict access JWT OR scoped guest widgetKey
     -------------------------------------------------------------------------- */
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const widgetKey = socket.handshake.auth?.widgetKey;

      if (!token && typeof widgetKey === "string" && widgetKey.trim()) {
        /** @type {any} */ (socket).isWidgetGuest = true;
        /** @type {any} */ (socket).widgetKey = widgetKey.trim().slice(0, 64);
        /** @type {any} */ (socket).userId = `guest:${socket.id}`;
        return next();
      }

      if (!token) {
        return next(new Error("Missing authentication token"));
      }

      const decoded = verifyToken(token, "access");
      /** @type {any} */ (socket).userId = decoded.userId.toString();
      /** @type {any} */ (socket).isWidgetGuest = false;
      logger.debug("Socket authenticated", {
        userId: /** @type {any} */ (socket).userId,
        socketId: socket.id,
      });
      next();
    } catch (error) {
      logger.warn("Socket authentication error", { message: error.message });
      next(new Error("Authentication failed: " + error.message));
    }
  });

  /* --------------------------------------------------------------------------
     Connection Lifecycle
     -------------------------------------------------------------------------- */
  io.on(SOCKET_EVENTS.CONNECT, async (socket) => {
    const userId = /** @type {any} */ (socket).userId;
    const isWidgetGuest = Boolean(/** @type {any} */ (socket).isWidgetGuest);
    socketMetrics.activeSockets += 1;
    socketMetrics.totalConnections += 1;

    // Guest embeddable widget sockets are strictly sandboxed to `widget:<key>` rooms only
    if (isWidgetGuest) {
      const defaultKey = /** @type {any} */ (socket).widgetKey;
      if (defaultKey) {
        socket.join(`widget:${defaultKey}`);
      }

      socket.on(SOCKET_EVENTS.WIDGET_JOIN, (data) => {
        socketMetrics.totalEvents += 1;
        const key = String(data?.widgetKey || "").trim().slice(0, 64);
        if (key) socket.join(`widget:${key}`);
      });

      socket.on(SOCKET_EVENTS.WIDGET_LEAVE, (data) => {
        socketMetrics.totalEvents += 1;
        const key = String(data?.widgetKey || "").trim().slice(0, 64);
        if (key) socket.leave(`widget:${key}`);
      });

      socket.on(SOCKET_EVENTS.DISCONNECT, () => {
        socketMetrics.activeSockets = Math.max(0, socketMetrics.activeSockets - 1);
      });
      return;
    }

    logger.debug("User connected", { userId, socketId: socket.id });

    // Join personal room for multi-tab/multi-device message delivery
    socket.join(`user:${userId}`);

    const { isFirstConnection } = await presenceService.registerConnection(
      userId,
      socket.id
    );

    // Fetch scoped contacts once and send ONLY online contacts to this client
    const audienceIds = await getUserAudienceIds(userId);
    const onlineAudience = await presenceService.filterOnlineUsers(audienceIds);
    socket.emit(SOCKET_EVENTS.ONLINE_USERS_LIST, onlineAudience);

    if (isFirstConnection) {
      await persistUserPresenceStatus(userId, "online");
      broadcastScopedPresence(io, userId, audienceIds, "online");
    }

    /* --------------------------------------------------------------------------
       Presence Heartbeat (keeps 90s Redis TTL fresh during idle open tabs)
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.PRESENCE_HEARTBEAT, async () => {
      socketMetrics.totalEvents += 1;
      await presenceService.refreshHeartbeat(userId, socket.id);
    });

    /* --------------------------------------------------------------------------
       Conversation Rooms (groundwork for Phase 3 Guild/Channel scoped rooms)
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.CONVERSATION_JOIN, async (data) => {
      socketMetrics.totalEvents += 1;
      const conversationId = data?.conversationId;
      if (!conversationId || !mongoose.Types.ObjectId.isValid(conversationId)) {
        return;
      }

      if (mongoose.connection.readyState === 1) {
        try {
          const isMember = await Conversation.exists({
            _id: conversationId,
            participants: userId,
          });
          if (!isMember) return;
        } catch {
          return;
        }
      }

      socket.join(`conv:${conversationId}`);
    });

    socket.on(SOCKET_EVENTS.CONVERSATION_LEAVE, (data) => {
      socketMetrics.totalEvents += 1;
      const conversationId = data?.conversationId;
      if (!conversationId) return;
      socket.leave(`conv:${conversationId}`);
    });

    /* --------------------------------------------------------------------------
       Guild Channel Rooms (Phase 3 Discord Channels + Hot-Room Coalesced Fan-out)
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.CHANNEL_JOIN, async (data) => {
      socketMetrics.totalEvents += 1;
      const channelId = data?.channelId;
      if (!channelId || !mongoose.Types.ObjectId.isValid(channelId)) {
        return;
      }

      if (mongoose.connection.readyState === 1) {
        try {
          const exists = await Channel.exists({ _id: channelId });
          if (!exists) return;
        } catch {
          return;
        }
      }

      socket.join(`channel:${channelId}`);
    });

    socket.on(SOCKET_EVENTS.CHANNEL_LEAVE, (data) => {
      socketMetrics.totalEvents += 1;
      const channelId = data?.channelId;
      if (!channelId) return;
      socket.leave(`channel:${channelId}`);
    });

    socket.on(SOCKET_EVENTS.CHANNEL_TYPING, (data) => {
      socketMetrics.totalEvents += 1;
      if (shouldShedEvent("ephemeral")) return;
      const channelId = data?.channelId;
      if (!channelId) return;

      socket.to(`channel:${channelId}`).emit(SOCKET_EVENTS.CHANNEL_TYPING, {
        userId,
        channelId,
      });
    });

    socket.on(SOCKET_EVENTS.CHANNEL_STOPPED_TYPING, (data) => {
      socketMetrics.totalEvents += 1;
      if (shouldShedEvent("ephemeral")) return;
      const channelId = data?.channelId;
      if (!channelId) return;

      socket.to(`channel:${channelId}`).emit(SOCKET_EVENTS.CHANNEL_STOPPED_TYPING, {
        userId,
        channelId,
      });
    });

    /* --------------------------------------------------------------------------
       LiveKit WebRTC Signaling Helpers (Active Speaker & Direct Call Invites)
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.MEDIA_ACTIVE_SPEAKER, (data) => {
      socketMetrics.totalEvents += 1;
      if (shouldShedEvent("ephemeral")) return;
      const channelId = data?.channelId;
      if (!channelId) return;

      socket.to(`channel:${channelId}`).emit(SOCKET_EVENTS.MEDIA_ACTIVE_SPEAKER, {
        channelId,
        userId,
        speaking: Boolean(data?.speaking),
      });
    });

    socket.on(SOCKET_EVENTS.MEDIA_CALL_INVITE, (data) => {
      socketMetrics.totalEvents += 1;
      const targetUserId = data?.targetUserId;
      if (!targetUserId) return;

      emitToUser(io, targetUserId, SOCKET_EVENTS.MEDIA_CALL_INVITE, {
        callerId: userId,
        conversationId: data.conversationId,
        mode: data.mode || "voice",
      });
    });

    /* --------------------------------------------------------------------------
       Delivery & Read Receipts
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.MESSAGE_DELIVERED, (data) => {
      socketMetrics.totalEvents += 1;
      if (!data?.senderId || !data?.messageId) return;
      emitToUser(io, data.senderId, SOCKET_EVENTS.MESSAGE_DELIVERED, {
        messageId: data.messageId,
        conversationId: data.conversationId,
      });
    });

    socket.on(SOCKET_EVENTS.MESSAGE_READ, (data) => {
      socketMetrics.totalEvents += 1;
      if (!data?.senderId || !data?.conversationId) return;
      emitToUser(io, data.senderId, SOCKET_EVENTS.MESSAGE_READ, {
        messageId: data.messageId,
        conversationId: data.conversationId,
      });
    });

    /* --------------------------------------------------------------------------
       Typing Indicators (shed gracefully under elevated event-loop lag)
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.USER_TYPING, (data) => {
      socketMetrics.totalEvents += 1;
      if (shouldShedEvent("ephemeral")) return;
      const { conversationId, receiverId } = data || {};
      if (!conversationId || !receiverId) return;

      emitToUser(io, receiverId, SOCKET_EVENTS.USER_TYPING, {
        userId,
        conversationId,
      });
    });

    socket.on(SOCKET_EVENTS.USER_STOPPED_TYPING, (data) => {
      socketMetrics.totalEvents += 1;
      if (shouldShedEvent("ephemeral")) return;
      const { conversationId, receiverId } = data || {};
      if (!conversationId || !receiverId) return;

      emitToUser(io, receiverId, SOCKET_EVENTS.USER_STOPPED_TYPING, {
        userId,
        conversationId,
      });
    });

    /* --------------------------------------------------------------------------
       Disconnect Event
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.DISCONNECT, async () => {
      socketMetrics.activeSockets = Math.max(0, socketMetrics.activeSockets - 1);
      logger.debug("Socket disconnected", { userId, socketId: socket.id });

      const { isLastConnection } = await presenceService.unregisterConnection(
        userId,
        socket.id
      );

      if (isLastConnection) {
        await persistUserPresenceStatus(userId, "offline");
        const latestAudience = await getUserAudienceIds(userId);
        broadcastScopedPresence(io, userId, latestAudience, "offline");
      }
    });
  });

  return io;
};
