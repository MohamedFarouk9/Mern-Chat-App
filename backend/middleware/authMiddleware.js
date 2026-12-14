// Authentication Middleware
// Verifies JWT access token on protected routes
// Attaches user info to request object for controllers to use

import { ERROR_MESSAGES, HTTP_STATUS } from "../config/constants.js";
import logger from "../utils/logger.js";
import { extractTokenFromHeader, verifyToken } from "../utils/tokenUtil.js";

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

    // Strictly enforce access token type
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
