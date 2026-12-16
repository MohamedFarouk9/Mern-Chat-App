// Singleton Redis Connection Manager (ioredis)
// Powers @socket.io/redis-adapter Pub/Sub, distributed presence, Cache-Aside, and rate limits.
// Degrades cleanly to single-node memory mode when Redis is disabled or unreachable locally.

import Redis from "ioredis";
import logger from "./logger.js";

/** @type {Redis | null} */
let primaryClient = null;
/** @type {Redis | null} */
let pubClient = null;
/** @type {Redis | null} */
let subClient = null;
/** @type {Redis[]} */
const auxClients = [];

/**
 * Builds standard ioredis options with bounded boot retries so unreachable local Redis
 * fails fast into memory fallback rather than hanging server startup.
 *
 * @returns {import("ioredis").RedisOptions}
 */
function buildRedisOptions() {
  return {
    lazyConnect: true,
    connectTimeout: 3000,
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    retryStrategy(times) {
      if (times > 3) {
        return null;
      }
      return Math.min(times * 250, 1000);
    },
  };
}

/**
 * Initializes the singleton primary Redis connection and verifies connectivity via PING.
 *
 * @returns {Promise<Redis | null>} Connected primary Redis client, or null if disabled/offline.
 */
export const initRedis = async () => {
  if (process.env.REDIS_DISABLED === "true") {
    logger.warn("REDIS_DISABLED=true — running in single-node memory fallback mode");
    return null;
  }

  if (primaryClient && primaryClient.status === "ready") {
    return primaryClient;
  }

  const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";

  try {
    const client = new Redis(redisUrl, buildRedisOptions());

    client.on("ready", () => {
      logger.info("✅ Redis connection ready");
    });

    client.on("error", (err) => {
      logger.warn("Redis client error", { message: err.message });
    });

    client.on("close", () => {
      logger.warn("Redis connection closed");
    });

    await client.connect();
    await client.ping();

    primaryClient = client;
    return primaryClient;
  } catch (error) {
    logger.warn(
      "Redis unavailable — falling back to single-node memory mode (start Docker Redis for horizontal scaling)",
      { message: error.message }
    );
    primaryClient = null;
    return null;
  }
};

/**
 * Returns the active primary Redis client if connected and ready.
 *
 * @returns {Redis | null} Ready Redis client or null.
 */
export const getRedisClient = () => {
  if (primaryClient && primaryClient.status === "ready") {
    return primaryClient;
  }
  return null;
};

/**
 * Indicates whether Redis is currently connected and ready to serve commands.
 *
 * @returns {boolean}
 */
export const isRedisReady = () => {
  return Boolean(primaryClient && primaryClient.status === "ready");
};

/**
 * Creates dedicated Pub/Sub Redis connections for `@socket.io/redis-adapter`.
 * Separate clients are mandatory because Redis SUBSCRIBE mode blocks regular commands.
 *
 * @returns {Promise<{ pubClient: Redis, subClient: Redis } | null>}
 */
export const createSocketAdapterClients = async () => {
  if (!isRedisReady() || !primaryClient) {
    return null;
  }

  try {
    pubClient = primaryClient.duplicate();
    subClient = primaryClient.duplicate();

    pubClient.on("error", (err) =>
      logger.warn("Redis adapter pubClient error", { message: err.message })
    );
    subClient.on("error", (err) =>
      logger.warn("Redis adapter subClient error", { message: err.message })
    );

    await Promise.all([pubClient.connect(), subClient.connect()]);
    return { pubClient, subClient };
  } catch (error) {
    logger.error("Failed to create Socket.IO Redis adapter clients", error);
    await closeClientSafely(pubClient);
    await closeClientSafely(subClient);
    pubClient = null;
    subClient = null;
    return null;
  }
};

/**
 * Safely closes an ioredis client without throwing on already-closed sockets.
 *
 * @param {Redis | null} client - ioredis client to terminate.
 * @returns {Promise<void>}
 */
async function closeClientSafely(client) {
  if (!client) return;
  try {
    if (client.status !== "end") {
      await client.quit();
    }
  } catch {
    client.disconnect();
  }
}

/**
 * Creates a dedicated Redis connection configured specifically for BullMQ (`Queue` / `Worker`).
 * BullMQ mandates `maxRetriesPerRequest: null` so blocking BZPOPMIN worker commands never throw retry errors.
 *
 * @returns {Promise<Redis | null>} Connected ioredis instance for BullMQ or null in memory fallback.
 */
export const createBullMqConnection = async () => {
  if (!isRedisReady() || process.env.REDIS_DISABLED === "true") {
    return null;
  }

  const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";

  try {
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

    client.on("error", (err) => {
      logger.warn("BullMQ Redis client error", { message: err.message });
    });

    await client.connect();
    auxClients.push(client);
    return client;
  } catch (error) {
    logger.warn("Failed to create dedicated BullMQ Redis connection", {
      message: error.message,
    });
    return null;
  }
};

/**
 * Gracefully disconnects all Redis clients during application shutdown.
 *
 * @returns {Promise<void>}
 */
export const closeRedis = async () => {
  const auxList = auxClients.splice(0, auxClients.length);
  await Promise.all([
    closeClientSafely(pubClient),
    closeClientSafely(subClient),
    closeClientSafely(primaryClient),
    ...auxList.map((client) => closeClientSafely(client)),
  ]);
  pubClient = null;
  subClient = null;
  primaryClient = null;
  logger.info("Redis connections closed cleanly");
};
