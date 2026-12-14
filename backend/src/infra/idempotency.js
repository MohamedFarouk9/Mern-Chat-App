// Distributed Idempotency Store
// Deduplicates rapid client retries carrying `clientMessageId` before touching MongoDB,
// using Redis (with 10-minute TTL) or a bounded in-memory LRU-style Map fallback.

import { getRedisClient, isRedisReady } from "./redis.js";
import logger from "./logger.js";

const DEFAULT_TTL_SECONDS = 600;
const MEMORY_CAP = 5000;

/** @type {Map<string, { value: any, expiresAt: number }>} */
const memoryIdempotency = new Map();

/**
 * Formats a canonical idempotency storage key scoped by domain, actor, and client correlation ID.
 *
 * @param {string} scope - Namespace such as `"dm"` or `"channel"`.
 * @param {string} senderId - Authenticated sender ID.
 * @param {string} clientMessageId - Client-supplied idempotency correlation key.
 * @returns {string}
 */
function buildIdempotencyKey(scope, senderId, clientMessageId) {
  return `idem:${scope}:${senderId}:${clientMessageId}`;
}

/**
 * Evicts expired or oldest entries when memory fallback reaches capacity so RAM stays bounded.
 *
 * @returns {void}
 */
function pruneMemoryMap() {
  const now = Date.now();
  for (const [key, entry] of memoryIdempotency.entries()) {
    if (entry.expiresAt <= now) {
      memoryIdempotency.delete(key);
    }
  }
  while (memoryIdempotency.size >= MEMORY_CAP) {
    const oldestKey = memoryIdempotency.keys().next().value;
    if (!oldestKey) break;
    memoryIdempotency.delete(oldestKey);
  }
}

/**
 * Checks whether a `clientMessageId` has already been processed recently for `senderId`.
 *
 * @param {string} scope - Domain namespace (`"dm"` | `"channel"`).
 * @param {string} senderId - Authenticated user ID.
 * @param {string | undefined | null} clientMessageId - Client correlation key.
 * @returns {Promise<Record<string, any> | null>} Cached persisted payload if duplicate, else null.
 */
export const getIdempotentRecord = async (scope, senderId, clientMessageId) => {
  if (!clientMessageId || !senderId) return null;
  const key = buildIdempotencyKey(scope, senderId, clientMessageId);

  if (isRedisReady()) {
    try {
      const client = getRedisClient();
      const raw = await client?.get(key);
      if (raw) {
        return JSON.parse(raw);
      }
    } catch (error) {
      logger.warn("Idempotency Redis read error", { key, message: error.message });
    }
  }

  const cached = memoryIdempotency.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    memoryIdempotency.delete(key);
    return null;
  }
  return cached.value;
};

/**
 * Stores a completed message payload under its `clientMessageId` idempotency key.
 *
 * @param {string} scope - Domain namespace (`"dm"` | `"channel"`).
 * @param {string} senderId - Authenticated user ID.
 * @param {string | undefined | null} clientMessageId - Client correlation key.
 * @param {Record<string, any>} payload - Persisted message DTO.
 * @param {number} [ttlSeconds=600] - Time-to-live in seconds.
 * @returns {Promise<void>}
 */
export const saveIdempotentRecord = async (
  scope,
  senderId,
  clientMessageId,
  payload,
  ttlSeconds = DEFAULT_TTL_SECONDS
) => {
  if (!clientMessageId || !senderId || !payload) return;
  const key = buildIdempotencyKey(scope, senderId, clientMessageId);

  if (isRedisReady()) {
    try {
      const client = getRedisClient();
      await client?.set(key, JSON.stringify(payload), "EX", ttlSeconds);
    } catch (error) {
      logger.warn("Idempotency Redis write error", { key, message: error.message });
    }
  }

  pruneMemoryMap();
  memoryIdempotency.set(key, {
    value: payload,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
};

/**
 * Clears in-memory idempotency records (intended for isolated unit tests).
 *
 * @returns {void}
 */
export const clearMemoryIdempotency = () => {
  memoryIdempotency.clear();
};
