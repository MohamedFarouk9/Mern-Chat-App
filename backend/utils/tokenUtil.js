// JWT Token Utility - Factory Pattern
// Creates and verifies JWT tokens for authentication
// Handles access tokens, verification tokens, and reset tokens

import jwt from "jsonwebtoken";
import logger from "./logger.js";

const ACCESS_TOKEN_EXPIRY = "7d"; // Access tokens expire in 7 days
const VERIFICATION_TOKEN_EXPIRY = "1d"; // Verification tokens expire in 1 day
const RESET_TOKEN_EXPIRY = "1h"; // Reset tokens expire in 1 hour

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured in environment variables");
  }
  return secret;
}

/**
 * Generate JWT Access Token
 * @param {string} userId - MongoDB user _id
 * @param {string} email - User email
 * @returns {string} JWT token
 */
export const generateAccessToken = (userId, email) => {
  try {
    const token = jwt.sign(
      {
        userId: userId.toString(),
        email,
        type: "access",
      },
      getJwtSecret(),
      {
        expiresIn: ACCESS_TOKEN_EXPIRY,
        issuer: "my-chat-app",
        audience: "web",
      }
    );

    logger.debug("Access token generated", { userId: userId.toString() });
    return token;
  } catch (error) {
    logger.error("Failed to generate access token", error);
    throw new Error("Token generation failed");
  }
};

/**
 * Generate Email Verification Token
 * @param {string} userId - MongoDB user _id
 * @returns {string} Verification token
 */
export const generateVerificationToken = (userId) => {
  try {
    const token = jwt.sign(
      {
        userId: userId.toString(),
        type: "verification",
      },
      getJwtSecret(),
      {
        expiresIn: VERIFICATION_TOKEN_EXPIRY,
      }
    );
    logger.debug("Verification token generated", { userId: userId.toString() });
    return token;
  } catch (error) {
    logger.error("Failed to generate verification token", error);
    throw new Error("Verification token generation failed");
  }
};

/**
 * Generate Password Reset Token
 * @param {string} userId - MongoDB user _id
 * @returns {string} Reset token
 */
export const generateResetToken = (userId) => {
  try {
    const token = jwt.sign(
      {
        userId: userId.toString(),
        type: "reset",
      },
      getJwtSecret(),
      {
        expiresIn: RESET_TOKEN_EXPIRY,
      }
    );

    logger.debug("Reset token generated", { userId: userId.toString() });
    return token;
  } catch (error) {
    logger.error("Failed to generate reset token", error);
    throw new Error("Reset token generation failed");
  }
};

/**
 * Verify JWT Token and optionally enforce token type
 * @param {string} token - Token to verify
 * @param {string|null} expectedType - Expected 'access' | 'verification' | 'reset'
 * @returns {object} Decoded token payload { userId, email, type, iat, exp }
 */
export const verifyToken = (token, expectedType = null) => {
  try {
    const decoded = jwt.verify(token, getJwtSecret());

    if (expectedType && decoded.type !== expectedType) {
      logger.warn("Token type mismatch", {
        expected: expectedType,
        actual: decoded.type,
      });
      throw new Error("Invalid token type");
    }

    logger.debug("Token verified", { userId: decoded.userId, type: decoded.type });
    return decoded;
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      logger.warn("Token expired", { message: error.message });
      throw new Error("Token has expired");
    } else if (error.name === "JsonWebTokenError") {
      logger.warn("Invalid token", { message: error.message });
      throw new Error("Invalid token");
    } else {
      throw error;
    }
  }
};

/**
 * Extract token from Authorization header ("Bearer <token>")
 * @param {string} authHeader - Authorization header value
 * @returns {string|null} Token or null if invalid format
 */
export const extractTokenFromHeader = (authHeader) => {
  if (!authHeader || typeof authHeader !== "string") {
    return null;
  }
  const parts = authHeader.split(" ");

  if (parts.length !== 2 || parts[0] !== "Bearer") {
    logger.warn("Invalid Authorization header format");
    return null;
  }
  return parts[1];
};

/**
 * Decode token without verification (debugging/logging only)
 */
export const decodeToken = (token) => {
  try {
    return jwt.decode(token);
  } catch (error) {
    logger.error("Failed to decode token", error);
    return null;
  }
};

/**
 * Get token expiry time in seconds
 */
export const getTokenExpiry = (token) => {
  try {
    const decoded = jwt.decode(token);
    if (!decoded || !decoded.exp) return null;

    const expiryTime = decoded.exp * 1000;
    const now = Date.now();
    return Math.round((expiryTime - now) / 1000);
  } catch {
    return null;
  }
};
