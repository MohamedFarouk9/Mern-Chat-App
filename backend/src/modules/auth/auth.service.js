// Authentication Domain Service
// Encapsulates user registration, login, email verification, password reset, and Google OAuth.

import {
  ERROR_MESSAGES,
  HTTP_STATUS,
  SUCCESS_MESSAGES,
} from "../../config/constants.js";
import User from "../users/user.model.js";
import { AppError } from "../../shared/middleware/errorHandler.js";
import {
  generateAccessToken,
  generateVerificationToken,
  generateResetToken,
  verifyToken,
} from "../../shared/utils/tokenUtil.js";
import { comparePasswords } from "../../shared/utils/hashUtil.js";
import { enqueueJob, QUEUE_JOBS } from "../../infra/queue.js";
import logger from "../../infra/logger.js";

/**
 * Verifies a Google ID token via Google's `tokeninfo` endpoint and validates audience
 * and email verification claims.
 *
 * @param {string} googleToken - OAuth2 ID token supplied by client.
 * @returns {Promise<Record<string, any>>} Verified Google identity payload.
 */
async function verifyGoogleToken(googleToken) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new AppError(
      "Google OAuth is not configured on this server",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  let response;
  try {
    response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(googleToken)}`
    );
  } catch (error) {
    logger.error("Failed to reach Google tokeninfo endpoint", error);
    throw new AppError(ERROR_MESSAGES.INVALID_GOOGLE_TOKEN, HTTP_STATUS.UNAUTHORIZED);
  }

  if (!response.ok) {
    throw new AppError(ERROR_MESSAGES.INVALID_GOOGLE_TOKEN, HTTP_STATUS.UNAUTHORIZED);
  }

  const payload = await response.json();
  if (payload.aud !== clientId) {
    throw new AppError(ERROR_MESSAGES.INVALID_GOOGLE_TOKEN, HTTP_STATUS.UNAUTHORIZED);
  }

  if (payload.email_verified !== "true" && payload.email_verified !== true) {
    throw new AppError(ERROR_MESSAGES.EMAIL_NOT_VERIFIED, HTTP_STATUS.FORBIDDEN);
  }

  return payload;
}

/**
 * Generates a collision-free username from an email local-part or display name.
 *
 * @param {string} baseName - Seed username string.
 * @returns {Promise<string>} Unique username.
 */
async function generateUniqueUsername(baseName) {
  const sanitized =
    (baseName || "user")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 22) || "user";

  const candidate = sanitized.length >= 3 ? sanitized : `${sanitized}123`;
  const exists = await User.findOne({ username: candidate }).select("_id").lean();
  if (!exists) return candidate;

  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${candidate.slice(0, 24)}_${suffix}`;
}

/**
 * Registers a local user account and dispatches an email verification link.
 *
 * @param {{ email: string, username: string, password: string, firstName: string, lastName: string }} payload
 * @returns {Promise<{ message: string }>}
 */
export const registerUser = async ({
  email,
  username,
  password,
  firstName,
  lastName,
}) => {
  const existingEmail = await User.findOne({ email }).select("_id").lean();
  if (existingEmail) {
    throw new AppError(ERROR_MESSAGES.EMAIL_ALREADY_EXISTS, HTTP_STATUS.CONFLICT);
  }

  const existingUsername = await User.findOne({ username }).select("_id").lean();
  if (existingUsername) {
    throw new AppError(ERROR_MESSAGES.USERNAME_ALREADY_EXISTS, HTTP_STATUS.CONFLICT);
  }

  const user = await User.create({
    email,
    username,
    password,
    firstName,
    lastName,
    provider: "local",
  });

  const token = generateVerificationToken(user._id);
  await enqueueJob(QUEUE_JOBS.EMAIL_VERIFICATION, { email: user.email, token });

  return { message: SUCCESS_MESSAGES.REGISTRATION_SUCCESS };
};

/**
 * Authenticates a local user by email/password and returns an access JWT + public profile.
 *
 * @param {{ email: string, password: string }} credentials
 * @returns {Promise<{ token: string, user: Record<string, any> }>}
 */
export const loginUser = async ({ email, password }) => {
  const user = await User.findOne({ email }).select("+password");

  if (!user) {
    throw new AppError(ERROR_MESSAGES.INVALID_CREDENTIALS, HTTP_STATUS.UNAUTHORIZED);
  }

  if (!user.isActive) {
    throw new AppError("This account has been deactivated", HTTP_STATUS.FORBIDDEN);
  }

  if (!user.password) {
    throw new AppError(
      `This account uses ${user.provider} sign-in. Please continue with ${user.provider}.`,
      HTTP_STATUS.BAD_REQUEST
    );
  }

  const isMatch = await comparePasswords(password, user.password);
  if (!isMatch) {
    throw new AppError(ERROR_MESSAGES.INVALID_CREDENTIALS, HTTP_STATUS.UNAUTHORIZED);
  }

  if (!user.emailVerified) {
    throw new AppError(ERROR_MESSAGES.EMAIL_NOT_VERIFIED, HTTP_STATUS.FORBIDDEN);
  }

  const token = generateAccessToken(user._id, user.email);
  return { token, user: user.getPublicProfile() };
};

/**
 * Verifies a user's email verification JWT (`type: "verification"`) and activates the account.
 *
 * @param {string} token - Verification JWT.
 * @returns {Promise<{ message: string }>}
 */
export const verifyEmailToken = async (token) => {
  const decoded = verifyToken(token, "verification");

  const user = await User.findById(decoded.userId);
  if (!user) {
    throw new AppError(ERROR_MESSAGES.USER_NOT_FOUND, HTTP_STATUS.NOT_FOUND);
  }

  if (user.emailVerified) {
    return { message: SUCCESS_MESSAGES.EMAIL_VERIFIED };
  }

  user.emailVerified = true;
  user.verificationToken = undefined;
  user.verificationTokenExpiry = undefined;
  await user.save();

  return { message: SUCCESS_MESSAGES.EMAIL_VERIFIED };
};

/**
 * Re-sends an email verification link for unverified local accounts.
 *
 * @param {string} email - Registered user email.
 * @returns {Promise<{ message: string }>}
 */
export const resendVerificationEmail = async (email) => {
  const user = await User.findOne({ email });
  if (!user) {
    throw new AppError(ERROR_MESSAGES.USER_NOT_FOUND, HTTP_STATUS.NOT_FOUND);
  }

  if (user.emailVerified) {
    throw new AppError(SUCCESS_MESSAGES.EMAIL_ALREADY_VERIFIED, HTTP_STATUS.BAD_REQUEST);
  }

  const token = generateVerificationToken(user._id);
  await enqueueJob(QUEUE_JOBS.EMAIL_VERIFICATION, { email: user.email, token });

  return { message: SUCCESS_MESSAGES.RESEND_VERIFICATION_SUCCESS };
};

/**
 * Initiates password reset flow without revealing whether the target email exists.
 *
 * @param {string} email - User email address.
 * @returns {Promise<{ message: string }>}
 */
export const requestPasswordReset = async (email) => {
  const user = await User.findOne({ email });
  if (!user) {
    return { message: SUCCESS_MESSAGES.PASSWORD_RESET_EMAIL_SENT };
  }

  const token = generateResetToken(user._id);
  await enqueueJob(QUEUE_JOBS.EMAIL_PASSWORD_RESET, { email: user.email, token });

  return { message: SUCCESS_MESSAGES.PASSWORD_RESET_EMAIL_SENT };
};

/**
 * Resets a user's password using a single-use `reset` JWT and invalidates prior reset tokens
 * via `passwordChangedAt`.
 *
 * @param {{ token: string, newPassword: string, confirmPassword: string }} payload
 * @returns {Promise<{ message: string }>}
 */
export const resetUserPassword = async ({ token, newPassword, confirmPassword }) => {
  if (newPassword !== confirmPassword) {
    throw new AppError(ERROR_MESSAGES.PASSWORDS_DO_NOT_MATCH, HTTP_STATUS.BAD_REQUEST);
  }

  const decoded = verifyToken(token, "reset");
  const user = await User.findById(decoded.userId).select("+password");
  if (!user) {
    throw new AppError(ERROR_MESSAGES.USER_NOT_FOUND, HTTP_STATUS.NOT_FOUND);
  }

  if (
    user.passwordChangedAt &&
    decoded.iat * 1000 < user.passwordChangedAt.getTime()
  ) {
    throw new AppError(ERROR_MESSAGES.TOKEN_EXPIRED, HTTP_STATUS.UNAUTHORIZED);
  }

  user.password = newPassword;
  user.passwordChangedAt = new Date();
  await user.save();

  return { message: SUCCESS_MESSAGES.PASSWORD_RESET_SUCCESS };
};

/**
 * Authenticates or provisions a user via verified Google OAuth ID token.
 *
 * @param {string} googleToken - Google ID token.
 * @returns {Promise<{ token: string, user: Record<string, any> }>}
 */
export const authenticateWithGoogle = async (googleToken) => {
  const payload = await verifyGoogleToken(googleToken);

  let user = await User.findOne({ email: payload.email.toLowerCase() });
  if (!user) {
    const username = await generateUniqueUsername(payload.email.split("@")[0]);
    user = await User.create({
      email: payload.email.toLowerCase(),
      firstName: payload.given_name || "User",
      lastName: payload.family_name || "Account",
      username,
      profileImage: payload.picture || null,
      provider: "google",
      providerId: payload.sub,
      emailVerified: true,
    });
  } else if (!user.isActive) {
    throw new AppError("This account has been deactivated", HTTP_STATUS.FORBIDDEN);
  }

  const token = generateAccessToken(user._id, user.email);
  return { token, user: user.getPublicProfile() };
};
