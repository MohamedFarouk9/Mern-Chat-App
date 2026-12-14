// Request Validation Middleware
// Validates request body, params, and query using Joi schemas
// Express 5 safe: req.query is read-only, so validated query is placed on req.validatedQuery

import {
  validate,
  registrationSchema,
  loginSchema,
  googleAuthSchema,
  emailVerificationSchema,
  emailVerificationMockSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  sendMessageSchema,
  editMessageSchema,
  reactionSchema,
  respondFriendRequestSchema,
  searchUsersSchema,
  updateProfileSchema,
} from "../utils/validators.js";
import { HTTP_STATUS } from "../config/constants.js";
import logger from "../utils/logger.js";

/**
 * Generic validation middleware factory
 * @param {object} schema - Joi validation schema
 * @param {string} source - 'body' (default), 'params', or 'query'
 */
export const validateRequest = (schema, source = "body") => {
  return (req, res, next) => {
    try {
      const data = req[source] ?? {};
      const { error, value } = validate(data, schema);

      if (error) {
        logger.warn(`Validation error on ${source}`, error);

        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: error[0]?.message || "Validation failed",
          errors: error,
        });
      }

      if (source === "query") {
        req.validatedQuery = value;
      } else if (source === "params") {
        req.validatedParams = value;
      } else {
        req[source] = value;
      }

      next();
    } catch (error) {
      logger.error("Validation middleware error", error);

      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: "Validation error occurred",
      });
    }
  };
};

export const validateRegister = validateRequest(registrationSchema, "body");
export const validateLogin = validateRequest(loginSchema, "body");
export const validateGoogleAuth = validateRequest(googleAuthSchema, "body");
export const validateEmailVerification = validateRequest(emailVerificationSchema, "query");
export const validateEmailVerificationMock = validateRequest(emailVerificationMockSchema, "body");
export const validateForgotPassword = validateRequest(forgotPasswordSchema, "body");
export const validateResetPassword = validateRequest(resetPasswordSchema, "body");
export const validateSendMessage = validateRequest(sendMessageSchema, "body");
export const validateEditMessage = validateRequest(editMessageSchema, "body");
export const validateReaction = validateRequest(reactionSchema, "body");
export const validateRespondFriendRequest = validateRequest(respondFriendRequestSchema, "body");
export const validateSearchUsers = validateRequest(searchUsersSchema, "query");
export const validateUpdateProfile = validateRequest(updateProfileSchema, "body");
