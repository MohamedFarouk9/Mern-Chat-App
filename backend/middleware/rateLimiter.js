// Rate Limiter Middleware
// Prevents brute force attacks and message spam

import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { RATE_LIMIT } from "../config/constants.js";
import logger from "../utils/logger.js";

/**
 * Auth endpoints rate limiter
 * 5 requests per 15 minutes per IP
 */
export const authLimiter = rateLimit({
  windowMs: RATE_LIMIT.AUTH_LIMIT.windowMs,
  max: RATE_LIMIT.AUTH_LIMIT.max,
  message: RATE_LIMIT.AUTH_LIMIT.message,
  standardHeaders: true,
  legacyHeaders: false,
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

/**
 * General endpoints rate limiter
 * 100 requests per 1 minute per IP
 */
export const generalLimiter = rateLimit({
  windowMs: RATE_LIMIT.GENERAL_LIMIT.windowMs,
  max: RATE_LIMIT.GENERAL_LIMIT.max,
  message: RATE_LIMIT.GENERAL_LIMIT.message,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
  handler: (req, res) => {
    logger.warn(`General rate limit exceeded for IP: ${req.ip}`);
    res.status(429).json({
      success: false,
      message: RATE_LIMIT.GENERAL_LIMIT.message,
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});

/**
 * Strict rate limiter for message sending
 * 30 messages per minute per authenticated user (or IPv6-safe IP fallback)
 */
export const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: "Too many messages sent, please slow down and try again shortly",
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
  keyGenerator: (req) => {
    if (req.user?.userId) {
      return `user:${req.user.userId}`;
    }
    return ipKeyGenerator(req.ip);
  },
  handler: (req, res) => {
    logger.warn("Message rate limit exceeded", { userId: req.user?.userId, ip: req.ip });
    res.status(429).json({
      success: false,
      message: "Too many messages sent, please slow down and try again shortly",
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});

export default { authLimiter, generalLimiter, messageLimiter };
