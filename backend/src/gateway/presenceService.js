// Distributed Presence Service
// Tracks multi-tab/multi-device WebSocket connections using Redis Sets with a 90s TTL
// refreshed by client heartbeats, with automatic in-memory fallback for single-node dev.

import { getRedisClient, isRedisReady } from "../infra/redis.js";
import logger from "../infra/logger.js";

const SOCKET_SET_TTL_SECONDS = 90;
const ONLINE_SET_KEY = "presence:online";

/**
 * Builds the Redis Set key holding active socket IDs for a specific user.
 *
 * @param {string} userId - MongoDB user ID.
 * @returns {string} Namespaced Redis key.
 */
const userSocketsKey = (userId) => `presence:sockets:${userId}`;

/**
 * In-memory fallback store used when Redis is unavailable: Map<userId, Set<socketId>>.
 * @type {Map<string, Set<string>>}
 */
const memoryPresence = new Map();

/**
 * Registers a user's WebSocket connection in Redis (or memory fallback).
 * Uses a 90-second TTL so abrupt server crashes self-heal without ghost online users.
 *
 * @param {string} userId - Authenticated MongoDB user ID.
 * @param {string} socketId - Socket.IO connection ID.
 * @returns {Promise<{ isFirstConnection: boolean, socketCount: number }>} Connection state summary.
 */
export const registerConnection = async (userId, socketId) => {
  const uid = userId.toString();
  const redis = getRedisClient();

  if (redis) {
    try {
      const key = userSocketsKey(uid);
      const prevCount = await redis.scard(key);
      await redis
        .multi()
        .sadd(key, socketId)
        .expire(key, SOCKET_SET_TTL_SECONDS)
        .sadd(ONLINE_SET_KEY, uid)
        .exec();

      const socketCount = await redis.scard(key);
      return {
        isFirstConnection: prevCount === 0,
        socketCount,
      };
    } catch (error) {
      logger.warn("Redis registerConnection failed; using memory fallback", {
        message: error.message,
      });
    }
  }

  let sockets = memoryPresence.get(uid);
  const isFirstConnection = !sockets || sockets.size === 0;
  if (!sockets) {
    sockets = new Set();
    memoryPresence.set(uid, sockets);
  }
  sockets.add(socketId);

  return {
    isFirstConnection,
    socketCount: sockets.size,
  };
};

/**
 * Unregisters a user's WebSocket connection upon disconnect.
 * Marks the user offline only when their final active socket closes.
 *
 * @param {string} userId - Authenticated MongoDB user ID.
 * @param {string} socketId - Socket.IO connection ID.
 * @returns {Promise<{ isLastConnection: boolean, socketCount: number }>} Disconnection summary.
 */
export const unregisterConnection = async (userId, socketId) => {
  const uid = userId.toString();
  const redis = getRedisClient();

  if (redis) {
    try {
      const key = userSocketsKey(uid);
      await redis.srem(key, socketId);
      const remaining = await redis.scard(key);

      if (remaining === 0) {
        await redis.multi().del(key).srem(ONLINE_SET_KEY, uid).exec();
        return { isLastConnection: true, socketCount: 0 };
      }

      await redis.expire(key, SOCKET_SET_TTL_SECONDS);
      return { isLastConnection: false, socketCount: remaining };
    } catch (error) {
      logger.warn("Redis unregisterConnection failed; using memory fallback", {
        message: error.message,
      });
    }
  }

  const sockets = memoryPresence.get(uid);
  if (!sockets) {
    return { isLastConnection: true, socketCount: 0 };
  }

  sockets.delete(socketId);
  if (sockets.size === 0) {
    memoryPresence.delete(uid);
    return { isLastConnection: true, socketCount: 0 };
  }

  return { isLastConnection: false, socketCount: sockets.size };
};

/**
 * Refreshes the 90-second TTL on a connected user's socket set during heartbeat events.
 *
 * @param {string} userId - Authenticated MongoDB user ID.
 * @param {string} socketId - Socket.IO connection ID.
 * @returns {Promise<void>}
 */
export const refreshHeartbeat = async (userId, socketId) => {
  const uid = userId.toString();
  const redis = getRedisClient();
  if (!redis) return;

  try {
    const key = userSocketsKey(uid);
    await redis
      .multi()
      .sadd(key, socketId)
      .expire(key, SOCKET_SET_TTL_SECONDS)
      .sadd(ONLINE_SET_KEY, uid)
      .exec();
  } catch (error) {
    logger.warn("Redis refreshHeartbeat failed", { message: error.message });
  }
};

/**
 * Checks whether a user currently has at least one active socket connection.
 *
 * @param {string} userId - Target user ID.
 * @returns {Promise<boolean>} True if online.
 */
export const isUserOnline = async (userId) => {
  const uid = userId?.toString();
  if (!uid) return false;

  const redis = getRedisClient();
  if (redis) {
    try {
      const count = await redis.scard(userSocketsKey(uid));
      return count > 0;
    } catch {
      // Fall through to memory
    }
  }

  const sockets = memoryPresence.get(uid);
  return Boolean(sockets && sockets.size > 0);
};

/**
 * Filters a candidate list of contact IDs down to only those currently online.
 * Uses a single Redis pipeline checking individual socket-set cardinalities so stale
 * expired keys are never returned and non-contacts are never leaked.
 *
 * @param {string[]} candidateUserIds - Contact/friend user IDs to inspect.
 * @returns {Promise<string[]>} Subset of candidateUserIds currently online.
 */
export const filterOnlineUsers = async (candidateUserIds) => {
  if (!Array.isArray(candidateUserIds) || candidateUserIds.length === 0) {
    return [];
  }

  const uniqueIds = [...new Set(candidateUserIds.map((id) => id.toString()))];
  const redis = getRedisClient();

  if (redis) {
    try {
      const pipeline = redis.pipeline();
      uniqueIds.forEach((uid) => pipeline.scard(userSocketsKey(uid)));
      const results = await pipeline.exec();

      /** @type {string[]} */
      const onlineIds = [];
      results.forEach(([err, count], idx) => {
        if (!err && Number(count) > 0) {
          onlineIds.push(uniqueIds[idx]);
        }
      });
      return onlineIds;
    } catch (error) {
      logger.warn("Redis filterOnlineUsers failed; using memory fallback", {
        message: error.message,
      });
    }
  }

  return uniqueIds.filter((uid) => {
    const sockets = memoryPresence.get(uid);
    return Boolean(sockets && sockets.size > 0);
  });
};

/**
 * Returns the approximate count of currently online users across the cluster.
 *
 * @returns {Promise<number>} Online user count.
 */
export const getOnlineUsersCount = async () => {
  const redis = getRedisClient();
  if (redis) {
    try {
      return await redis.scard(ONLINE_SET_KEY);
    } catch {
      // Fall through to memory
    }
  }
  return memoryPresence.size;
};

/**
 * Returns all currently online user IDs (for diagnostics/observability).
 *
 * @returns {Promise<string[]>} Array of online user IDs.
 */
export const getOnlineUserIds = async () => {
  const redis = getRedisClient();
  if (redis && isRedisReady()) {
    try {
      return await redis.smembers(ONLINE_SET_KEY);
    } catch {
      // Fall through to memory
    }
  }
  return Array.from(memoryPresence.keys());
};
