// JWT Token Utility - Factory Pattern
// Lazily reads JWT_SECRET and enforces explicit token type separation (access | verification | reset).

import jwt from "jsonwebtoken";
import logger from "../../infra/logger.js";

const ACCESS_TOKEN_EXPIRY = "7d";
const VERIFICATION_TOKEN_EXPIRY = "1d";
const RESET_TOKEN_EXPIRY = "1h";

/**
 * Reads JWT_SECRET lazily from process.env to avoid ESM static-import ordering bugs.
 *
 * @throws {Error} If JWT_SECRET is missing.
 * @returns {string}
 */
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured in environment variables");
  }
  return secret;
}

/**
 * Generates a signed JWT access token scoped to PulseMesh API & WebSocket sessions.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId - MongoDB user ID.
 * @param {string} email - Authenticated user email.
 * @returns {string} Signed JWT access token.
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
        issuer: "pulsemesh",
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
 * Generates a 24-hour email verification JWT.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId - MongoDB user ID.
 * @returns {string} Signed verification JWT.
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
 * Generates a 1-hour password reset JWT.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId - MongoDB user ID.
 * @returns {string} Signed password reset JWT.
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
 * Verifies a JWT signature/expiration and optionally enforces its `type` claim
 * to prevent token-confusion attacks (e.g. using an access token for password resets).
 *
 * @param {string} token - Raw JWT string.
 * @param {"access" | "verification" | "reset" | null} [expectedType=null] - Required token type.
 * @returns {import("jsonwebtoken").JwtPayload} Verified decoded payload.
 * @throws {Error} On expiration, invalid signature, or mismatched token type.
 */
export const verifyToken = (token, expectedType = null) => {
  try {
    const decoded = /** @type {import("jsonwebtoken").JwtPayload} */ (
      jwt.verify(token, getJwtSecret())
    );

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
 * Extracts a Bearer token from an HTTP Authorization header.
 *
 * @param {string | undefined} authHeader - Raw Authorization header value.
 * @returns {string | null} Extracted JWT string or null if malformed.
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
 * Decodes a JWT payload WITHOUT verifying signature (for non-security diagnostics only).
 *
 * @param {string} token - JWT string.
 * @returns {import("jsonwebtoken").JwtPayload | string | null}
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
 * Computes remaining seconds until a JWT expires.
 *
 * @param {string} token - JWT string.
 * @returns {number | null} Remaining seconds or null if unavailable.
 */
export const getTokenExpiry = (token) => {
  try {
    const decoded = /** @type {import("jsonwebtoken").JwtPayload | null} */ (
      jwt.decode(token)
    );
    if (!decoded || !decoded.exp) return null;

    const expiryTime = decoded.exp * 1000;
    return Math.round((expiryTime - Date.now()) / 1000);
  } catch {
    return null;
  }
};
