// Authentication Middleware
// Verifies Bearer JWT access tokens on protected REST routes.

import { ERROR_MESSAGES, HTTP_STATUS } from "../../config/constants.js";
import logger from "../../infra/logger.js";
import { extractTokenFromHeader, verifyToken } from "../utils/tokenUtil.js";

/**
 * Express middleware requiring a valid Bearer `access` JWT.
 * Attaches `{ userId, email, type }` to `req.user` on success or responds 401.
 *
 * @param {import("express").Request & { user?: any }} req - Express request.
 * @param {import("express").Response} res - Express response.
 * @param {import("express").NextFunction} next - Express next callback.
 * @returns {any}
 */
export const authMiddleware = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      logger.warn("Missing Authorization header");
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: ERROR_MESSAGES.UNAUTHORIZED,
      });
    }

    const token = extractTokenFromHeader(authHeader);
    if (!token) {
      logger.warn("Invalid Authorization header format");
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Invalid authorization format. Use: Bearer <token>",
      });
    }

    const decoded = verifyToken(token, "access");

    req.user = {
      userId: decoded.userId,
      email: decoded.email,
      type: decoded.type,
    };

    next();
  } catch (error) {
    logger.warn("Authentication failed", { message: error.message });

    if (error.message === "Token has expired") {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: ERROR_MESSAGES.TOKEN_EXPIRED,
      });
    }

    if (error.message === "Invalid token" || error.message === "Invalid token type") {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: ERROR_MESSAGES.INVALID_TOKEN,
      });
    }

    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: ERROR_MESSAGES.UNAUTHORIZED,
    });
  }
};

/**
 * Optional authentication middleware: attaches `req.user` when a valid access token
 * is present, otherwise allows unauthenticated access cleanly.
 *
 * @param {import("express").Request & { user?: any }} req - Express request.
 * @param {import("express").Response} res - Express response.
 * @param {import("express").NextFunction} next - Express next callback.
 * @returns {void}
 */
export const optionalAuthMiddleware = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (authHeader) {
      const token = extractTokenFromHeader(authHeader);

      if (token) {
        const decoded = verifyToken(token, "access");
        req.user = {
          userId: decoded.userId,
          email: decoded.email,
          type: decoded.type,
        };
      }
    }
    next();
  } catch {
    next();
  }
};
