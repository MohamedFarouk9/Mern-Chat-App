// Redis Cache-Aside Utility
// Reduces MongoDB read load on hot queries with automatic no-op fallback when Redis is offline.

import { getRedisClient } from "./redis.js";
import logger from "./logger.js";

/**
 * Centralized Redis cache key builders for consistent invalidation across modules.
 */
export const CACHE_KEYS = {
  /**
   * Cache key for a user's deduplicated friend & conversation contact IDs.
   * @param {string} userId - MongoDB user ID.
   * @returns {string}
   */
  userContacts: (userId) => `cache:user:contacts:${userId}`,

  /**
   * Cache key for a user's hydrated sidebar conversation list.
   * @param {string} userId - MongoDB user ID.
   * @returns {string}
   */
  userConversations: (userId) => `cache:user:conversations:${userId}`,
};

/**
 * Reads and parses JSON from Redis; returns null on cache miss or Redis outage.
 *
 * @param {string} key - Redis key to read.
 * @returns {Promise<any | null>}
 */
export const getJson = async (key) => {
  const redis = getRedisClient();
  if (!redis) return null;

  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (error) {
    logger.warn("Cache getJson failed", { key, message: error.message });
    return null;
  }
};

/**
 * Stores a JSON-serializable value in Redis with an explicit TTL.
 *
 * @param {string} key - Redis key to set.
 * @param {any} value - JSON-serializable payload.
 * @param {number} [ttlSeconds=60] - Expiration TTL in seconds.
 * @returns {Promise<boolean>} True if stored successfully.
 */
export const setJson = async (key, value, ttlSeconds = 60) => {
  const redis = getRedisClient();
  if (!redis) return false;

  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
    return true;
  } catch (error) {
    logger.warn("Cache setJson failed", { key, message: error.message });
    return false;
  }
};

/**
 * Invalidates one or more Redis cache keys.
 *
 * @param {...string} keys - Keys to delete.
 * @returns {Promise<void>}
 */
export const del = async (...keys) => {
  const validKeys = keys.filter(Boolean);
  if (validKeys.length === 0) return;

  const redis = getRedisClient();
  if (!redis) return;

  try {
    await redis.del(...validKeys);
  } catch (error) {
    logger.warn("Cache del failed", { keys: validKeys, message: error.message });
  }
};

/**
 * Cache-Aside helper: returns cached value when present; otherwise runs `fetcher()`,
 * populates Redis with `ttlSeconds`, and returns the fresh value.
 *
 * @template T
 * @param {string} key - Redis cache key.
 * @param {number} ttlSeconds - TTL in seconds.
 * @param {() => Promise<T>} fetcher - Database/source query executed on cache miss.
 * @returns {Promise<T>}
 */
export const getOrSet = async (key, ttlSeconds, fetcher) => {
  const cached = await getJson(key);
  if (cached !== null) {
    return cached;
  }

  const fresh = await fetcher();
  if (fresh !== undefined && fresh !== null) {
    await setJson(key, fresh, ttlSeconds);
  }
  return fresh;
};
