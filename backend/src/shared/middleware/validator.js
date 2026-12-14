// Express 5 Request Validation Middleware
// Express 5 exposes req.query as a read-only getter, so sanitized query params
// are stored on req.validatedQuery while body payloads replace req.body.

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
  syncMessagesQuerySchema,
  createGuildSchema,
  joinGuildSchema,
  createChannelSchema,
  sendChannelMessageSchema,
  issueMediaTokenSchema,
  stageHandSchema,
  promoteSpeakerSchema,
  leaveMediaRoomSchema,
  listForumPostsQuerySchema,
  createForumPostSchema,
  createForumCommentSchema,
  widgetSendMessageSchema,
} from "../utils/validators.js";
import { HTTP_STATUS } from "../../config/constants.js";
import logger from "../../infra/logger.js";

/**
 * Creates an Express middleware validating `req[source]` against a Joi schema.
 *
 * @param {import("joi").Schema} schema - Joi validation schema.
 * @param {"body" | "params" | "query"} [source="body"] - Request segment to validate.
 * @returns {import("express").RequestHandler}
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
        /** @type {any} */ (req).validatedQuery = value;
      } else if (source === "params") {
        /** @type {any} */ (req).validatedParams = value;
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
export const validateSyncMessagesQuery = validateRequest(syncMessagesQuerySchema, "query");
export const validateCreateGuild = validateRequest(createGuildSchema, "body");
export const validateJoinGuild = validateRequest(joinGuildSchema, "body");
export const validateCreateChannel = validateRequest(createChannelSchema, "body");
export const validateSendChannelMessage = validateRequest(sendChannelMessageSchema, "body");
export const validateIssueMediaToken = validateRequest(issueMediaTokenSchema, "body");
export const validateStageHand = validateRequest(stageHandSchema, "body");
export const validatePromoteSpeaker = validateRequest(promoteSpeakerSchema, "body");
export const validateLeaveMediaRoom = validateRequest(leaveMediaRoomSchema, "body");
export const validateListForumPostsQuery = validateRequest(listForumPostsQuerySchema, "query");
export const validateCreateForumPost = validateRequest(createForumPostSchema, "body");
export const validateCreateForumComment = validateRequest(createForumCommentSchema, "body");
export const validateWidgetSendMessage = validateRequest(widgetSendMessageSchema, "body");
