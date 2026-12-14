// Redis Sorted Set (ZSET) Hybrid Forum Ranking Engine
// Maintains `hot` (Reddit-style logarithmic gravity score) and `latest` (timestamp)
// sorted sets per forum channel in Redis with a Liskov-substitutable memory fallback.

import { getRedisClient, isRedisReady } from "../../infra/redis.js";
import logger from "../../infra/logger.js";

const FEED_TTL_SECONDS = 86400;
const EPOCH_BASE_MS = 1700000000000;
const GRAVITY_DIVISOR_MS = 45000000;

/** @type {Map<string, Map<string, { hotScore: number, latestScore: number }>>} */
const memChannelIndexes = new Map();

const forumMetrics = {
  postsCreated: 0,
  upvotesToggled: 0,
  commentsCreated: 0,
  zsetHits: 0,
};

const hotZsetKey = (channelId) => `forum:ch:${channelId}:hot`;
const latestZsetKey = (channelId) => `forum:ch:${channelId}:latest`;

export const incrementForumMetric = (field) => {
  if (field in forumMetrics) {
    forumMetrics[field] += 1;
  }
};

/**
 * Computes logarithmic engagement + time-decay gravity score (inspired by Reddit/HN ranking).
 * Combines `upvoteCount` + weighted `commentCount` on a log10 curve plus monotonic age boost.
 *
 * @param {{ upvoteCount?: number, commentCount?: number, createdAtMs?: number }} params
 * @returns {number} Precision-rounded ZSET floating-point score.
 */
export const computeHotScore = ({
  upvoteCount = 0,
  commentCount = 0,
  createdAtMs = Date.now(),
}) => {
  const engagement = Math.max(1, Number(upvoteCount) + Number(commentCount) * 2);
  const score =
    Math.log10(engagement) + (Number(createdAtMs) - EPOCH_BASE_MS) / GRAVITY_DIVISOR_MS;
  return Number(score.toFixed(6));
};

/**
 * Indexes or updates a post's ranking scores inside both `hot` and `latest` channel ZSETs ($O(\log N)$).
 *
 * @param {{ channelId: string, postId: string, upvoteCount?: number, commentCount?: number, createdAt?: Date | string | number }} params
 * @returns {Promise<{ hotScore: number, latestScore: number }>}
 */
export const indexForumPost = async ({
  channelId,
  postId,
  upvoteCount = 0,
  commentCount = 0,
  createdAt = Date.now(),
}) => {
  const cid = String(channelId);
  const pid = String(postId);
  const createdMs =
    createdAt instanceof Date
      ? createdAt.getTime()
      : typeof createdAt === "string"
        ? new Date(createdAt).getTime() || Date.now()
        : Number(createdAt) || Date.now();

  const hotScore = computeHotScore({ upvoteCount, commentCount, createdAtMs: createdMs });
  const latestScore = createdMs;

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const hKey = hotZsetKey(cid);
      const lKey = latestZsetKey(cid);
      await redis?.zadd(hKey, hotScore, pid);
      await redis?.zadd(lKey, latestScore, pid);
      await redis?.expire(hKey, FEED_TTL_SECONDS);
      await redis?.expire(lKey, FEED_TTL_SECONDS);
    } catch (error) {
      logger.warn("Forum ZSET index error", { channelId: cid, message: error.message });
    }
  }

  if (!memChannelIndexes.has(cid)) {
    memChannelIndexes.set(cid, new Map());
  }
  memChannelIndexes.get(cid).set(pid, { hotScore, latestScore });

  return { hotScore, latestScore };
};

/**
 * Removes a soft-deleted post from both Redis/memory sorted indexes.
 *
 * @param {string} channelId
 * @param {string} postId
 * @returns {Promise<void>}
 */
export const removeForumPost = async (channelId, postId) => {
  const cid = String(channelId);
  const pid = String(postId);

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      await redis?.zrem(hotZsetKey(cid), pid);
      await redis?.zrem(latestZsetKey(cid), pid);
    } catch {
      // Ignore cleanup failure
    }
  }

  memChannelIndexes.get(cid)?.delete(pid);
  if (memChannelIndexes.get(cid)?.size === 0) {
    memChannelIndexes.delete(cid);
  }
};

/**
 * Queries top ranked post IDs descending (`ZREVRANGE`) from Redis ZSET or memory fallback.
 *
 * @param {{ channelId: string, sort?: "hot" | "latest", offset?: number, limit?: number }} params
 * @returns {Promise<string[]>} Ordered array of post IDs.
 */
export const getRankedPostIds = async ({
  channelId,
  sort = "hot",
  offset = 0,
  limit = 20,
}) => {
  const cid = String(channelId);
  const start = Math.max(0, Number(offset) || 0);
  const stop = start + Math.max(1, Number(limit) || 20) - 1;

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const key = sort === "latest" ? latestZsetKey(cid) : hotZsetKey(cid);
      const ids = await redis?.zrevrange(key, start, stop);
      if (Array.isArray(ids) && ids.length > 0) {
        forumMetrics.zsetHits += 1;
        return ids;
      }
    } catch (error) {
      logger.warn("Forum ZSET read error", { channelId: cid, message: error.message });
    }
  }

  const map = memChannelIndexes.get(cid);
  if (!map || map.size === 0) return [];

  forumMetrics.zsetHits += 1;
  const sorted = Array.from(map.entries()).sort(([, a], [, b]) =>
    sort === "latest" ? b.latestScore - a.latestScore : b.hotScore - a.hotScore
  );

  return sorted.slice(start, stop + 1).map(([pid]) => pid);
};

/**
 * Returns aggregated Forum ZSET & engagement telemetry for `/api/metrics` and `/metrics`.
 *
 * @returns {{ cachedChannels: number, postsCreated: number, upvotesToggled: number, commentsCreated: number, zsetHits: number }}
 */
export const getForumMetrics = () => ({
  cachedChannels: memChannelIndexes.size,
  ...forumMetrics,
});

/**
 * Resets in-memory forum ZSET caches & counters (for deterministic isolated tests).
 * @returns {void}
 */
export const resetMemoryForumCache = () => {
  memChannelIndexes.clear();
  forumMetrics.postsCreated = 0;
  forumMetrics.upvotesToggled = 0;
  forumMetrics.commentsCreated = 0;
  forumMetrics.zsetHits = 0;
};
