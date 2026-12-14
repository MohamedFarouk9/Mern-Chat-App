// Password Hashing & Crypto Token Utilities
// Uses asynchronous bcryptjs hashing so password operations never block the Node event loop.

import bcrypt from "bcryptjs";
import crypto from "crypto";
import logger from "../../infra/logger.js";

const SALT_ROUNDS = 10;

/**
 * Hashes a plaintext password asynchronously using bcryptjs.
 *
 * @param {string} password - Plaintext password (minimum 8 chars).
 * @returns {Promise<string>} Salted bcrypt hash.
 * @throws {Error} When password is missing, too short, or hashing fails.
 */
export const hashPassword = async (password) => {
  try {
    if (!password || typeof password !== "string") {
      throw new Error("Invalid password format");
    }

    if (password.length < 8) {
      throw new Error("Password must be at least 8 characters long");
    }

    const salt = await bcrypt.genSalt(SALT_ROUNDS);
    const hashedPassword = await bcrypt.hash(password, salt);

    logger.debug("Password hashed successfully");
    return hashedPassword;
  } catch (error) {
    logger.error("Password hashing failed", error);
    throw new Error("Password hashing failed");
  }
};

/**
 * Compares a plaintext password candidate against a stored bcrypt hash in constant time.
 *
 * @param {string} plainPassword - Plaintext candidate from login request.
 * @param {string} hashedPassword - Stored bcrypt hash.
 * @returns {Promise<boolean>} True if password matches.
 */
export const comparePassword = async (plainPassword, hashedPassword) => {
  try {
    if (!plainPassword || !hashedPassword) {
      throw new Error("Missing password or hash");
    }

    const isMatch = await bcrypt.compare(plainPassword, hashedPassword);
    logger.debug("Password comparison completed", { isMatch });
    return isMatch;
  } catch (error) {
    logger.error("Password comparison failed", error);
    throw new Error("Password comparison failed");
  }
};

/** Alias preserved for service/controller imports. */
export const comparePasswords = comparePassword;

/**
 * Generates a cryptographically secure 32-character hex token.
 *
 * @returns {string} Random 16-byte hex string.
 */
export const generateRandomToken = () => {
  return crypto.randomBytes(16).toString("hex");
};

/**
 * Checks whether a stored bcrypt hash uses an older prefix than $2y$.
 *
 * @param {string} hashedPassword - Stored bcrypt hash.
 * @returns {boolean} True if rehashing is recommended.
 */
export const shouldRehashPassword = (hashedPassword) => {
  try {
    return !hashedPassword.startsWith("$2y$");
  } catch {
    return false;
  }
};
