import { Server } from "socket.io";
import { verifyToken } from "../utils/tokenUtil.js";
import User from "../models/User.js";
import { SOCKET_EVENTS } from "../config/constants.js";
import { getCorsOptions } from "../middleware/corsMiddleware.js";
import logger from "../utils/logger.js";

// Track online users with multi-tab/multi-device support: Map<userId, Set<socketId>>
const onlineUsers = new Map();

export const isUserOnline = (userId) => {
  const sockets = onlineUsers.get(userId?.toString());
  return Boolean(sockets && sockets.size > 0);
};

export const getOnlineUserIds = () => Array.from(onlineUsers.keys());

export const emitToUser = (io, userId, event, data) => {
  if (!io || !userId) return;
  io.to(`user:${userId.toString()}`).emit(event, data);
};

export const initSocket = (server) => {
  const io = new Server(server, {
    cors: getCorsOptions(),
  });

  /* --------------------------------------------------------------------------
     Socket Middleware: Authenticate connection using access token
     -------------------------------------------------------------------------- */
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error("Missing authentication token"));
      }

      const decoded = verifyToken(token, "access");
      socket.userId = decoded.userId.toString();
      logger.debug("Socket authenticated", {
        userId: socket.userId,
        socketId: socket.id,
      });
      next();
    } catch (error) {
      logger.warn("Socket authentication error", { message: error.message });
      next(new Error("Authentication failed: " + error.message));
    }
  });

  /* --------------------------------------------------------------------------
     Connection Event
     -------------------------------------------------------------------------- */
  io.on(SOCKET_EVENTS.CONNECT, async (socket) => {
    const userId = socket.userId;
    logger.info("User connected", { userId, socketId: socket.id });

    // Join personal room for multi-tab/multi-device delivery
    socket.join(`user:${userId}`);

    let sockets = onlineUsers.get(userId);
    const isFirstConnection = !sockets || sockets.size === 0;
    if (!sockets) {
      sockets = new Set();
      onlineUsers.set(userId, sockets);
    }
    sockets.add(socket.id);

    // Send initial online user list to the newly connected client
    socket.emit(SOCKET_EVENTS.ONLINE_USERS_LIST, getOnlineUserIds());

    if (isFirstConnection) {
      try {
        await User.findByIdAndUpdate(userId, {
          status: "online",
          lastSeen: new Date(),
        });
      } catch (error) {
        logger.error("Failed to update user online status in DB", error);
      }

      io.emit(SOCKET_EVENTS.USER_STATUS_CHANGED, {
        userId,
        status: "online",
      });
    }

    /* --------------------------------------------------------------------------
       Delivery & Read Receipts
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.MESSAGE_DELIVERED, (data) => {
      if (!data?.senderId || !data?.messageId) return;
      emitToUser(io, data.senderId, SOCKET_EVENTS.MESSAGE_DELIVERED, {
        messageId: data.messageId,
        conversationId: data.conversationId,
      });
    });

    socket.on(SOCKET_EVENTS.MESSAGE_READ, (data) => {
      if (!data?.senderId || !data?.conversationId) return;
      emitToUser(io, data.senderId, SOCKET_EVENTS.MESSAGE_READ, {
        messageId: data.messageId,
        conversationId: data.conversationId,
      });
    });

    /* --------------------------------------------------------------------------
       Typing Indicators
       -------------------------------------------------------------------------- */
    socket.on(SOCKET_EVENTS.USER_TYPING, (data) => {
      const { conversationId, receiverId } = data || {};
      if (!conversationId || !receiverId) return;

      emitToUser(io, receiverId, SOCKET_EVENTS.USER_TYPING, {
        userId,
        conversationId,
      });
    });

    socket.on(SOCKET_EVENTS.USER_STOPPED_TYPING, (data) => {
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
      logger.info("Socket disconnected", { userId, socketId: socket.id });

      const userSockets = onlineUsers.get(userId);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUsers.delete(userId);

          try {
            await User.findByIdAndUpdate(userId, {
              status: "offline",
              lastSeen: new Date(),
            });
          } catch (error) {
            logger.error("Failed to update user offline status in DB", error);
          }

          io.emit(SOCKET_EVENTS.USER_STATUS_CHANGED, {
            userId,
            status: "offline",
            lastSeen: new Date().toISOString(),
          });
        }
      }
    });
  });

  return io;
};
