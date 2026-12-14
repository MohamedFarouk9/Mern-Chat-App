// Distributed Rate Limiter Middleware (express-rate-limit v8 + rate-limit-redis)
// Uses proxy delegation so routes imported at boot automatically switch to RedisStore
// once initRedis() connects, while preserving MemoryStore fallback and IPv6 safety.

import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { RATE_LIMIT } from "../../config/constants.js";
import { getRedisClient } from "../../infra/redis.js";
import logger from "../../infra/logger.js";

/**
 * Builds a RedisStore backed by ioredis with a unique key prefix per limiter,
 * or returns undefined when Redis is offline to trigger MemoryStore fallback.
 *
 * @param {string} prefix - Redis key prefix (e.g. 'rl:general:').
 * @returns {RedisStore | undefined}
 */
function createLimiterStore(prefix) {
  const redis = getRedisClient();
  if (!redis) return undefined;

  return new RedisStore({
    prefix,
    sendCommand: (...args) => redis.call(...args),
  });
}

/**
 * Constructs the authentication endpoint limiter (5 requests / 15 min / IP).
 *
 * @param {RedisStore | undefined} store - Optional Redis store.
 * @returns {import("express").RequestHandler}
 */
function buildAuthLimiter(store) {
  return rateLimit({
    windowMs: RATE_LIMIT.AUTH_LIMIT.windowMs,
    max: RATE_LIMIT.AUTH_LIMIT.max,
    message: RATE_LIMIT.AUTH_LIMIT.message,
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    store,
    skip: () => process.env.NODE_ENV === "test",
    handler: (req, res) => {
      logger.warn(`Auth rate limit exceeded for IP: ${req.ip}`);
      res.status(429).json({
        success: false,
        message: RATE_LIMIT.AUTH_LIMIT.message,
        retryAfter: req.rateLimit?.resetTime,
      });
    },
  });
}

/**
 * Constructs the general API limiter (100 requests / 1 min / IP).
 *
 * @param {RedisStore | undefined} store - Optional Redis store.
 * @returns {import("express").RequestHandler}
 */
function buildGeneralLimiter(store) {
  return rateLimit({
    windowMs: RATE_LIMIT.GENERAL_LIMIT.windowMs,
    max: RATE_LIMIT.GENERAL_LIMIT.max,
    message: RATE_LIMIT.GENERAL_LIMIT.message,
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    store,
    skip: (req) =>
      process.env.NODE_ENV === "test" ||
      req.path === "/api/health" ||
      req.path === "/api/ready" ||
      req.path === "/metrics",
    handler: (req, res) => {
      logger.warn(`General rate limit exceeded for IP: ${req.ip}`);
      res.status(429).json({
        success: false,
        message: RATE_LIMIT.GENERAL_LIMIT.message,
        retryAfter: req.rateLimit?.resetTime,
      });
    },
  });
}

/**
 * Constructs the message-send anti-spam limiter (30 messages / 1 min / user or IPv6-safe IP).
 *
 * @param {RedisStore | undefined} store - Optional Redis store.
 * @returns {import("express").RequestHandler}
 */
function buildMessageLimiter(store) {
  return rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    message: "Too many messages sent, please slow down and try again shortly",
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    store,
    skip: () => process.env.NODE_ENV === "test",
    keyGenerator: (req) => {
      if (req.user?.userId) {
        return `user:${req.user.userId}`;
      }
      return ipKeyGenerator(req.ip);
    },
    handler: (req, res) => {
      logger.warn("Message rate limit exceeded", {
        userId: req.user?.userId,
        ip: req.ip,
      });
      res.status(429).json({
        success: false,
        message: "Too many messages sent, please slow down and try again shortly",
        retryAfter: req.rateLimit?.resetTime,
      });
    },
  });
}

let activeAuthLimiter = buildAuthLimiter(undefined);
let activeGeneralLimiter = buildGeneralLimiter(undefined);
let activeMessageLimiter = buildMessageLimiter(undefined);

/**
 * Upgrades all active rate limiters to use distributed RedisStore instances once Redis is ready.
 * Safe to call at startup right after `initRedis()`.
 *
 * @returns {"redis" | "memory"} Active rate-limiter store mode.
 */
export const configureRateLimitersWithRedis = () => {
  const redis = getRedisClient();
  if (!redis) {
    logger.info("Rate limiters running in single-node MemoryStore mode");
    return "memory";
  }

  activeAuthLimiter = buildAuthLimiter(createLimiterStore("rl:auth:"));
  activeGeneralLimiter = buildGeneralLimiter(createLimiterStore("rl:general:"));
  activeMessageLimiter = buildMessageLimiter(createLimiterStore("rl:msg:"));
  logger.info("✅ Rate limiters upgraded to distributed RedisStore");
  return "redis";
};

/**
 * Proxy middleware delegating to the active auth rate limiter.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const authLimiter = (req, res, next) => activeAuthLimiter(req, res, next);

/**
 * Proxy middleware delegating to the active general API rate limiter.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const generalLimiter = (req, res, next) => activeGeneralLimiter(req, res, next);

/**
 * Proxy middleware delegating to the active message-sending rate limiter.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const messageLimiter = (req, res, next) => activeMessageLimiter(req, res, next);

export default {
  authLimiter,
  generalLimiter,
  messageLimiter,
  configureRateLimitersWithRedis,
};
