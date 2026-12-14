// Joi Validation Schemas
// Centralized schema definitions enforcing payload integrity and type coercion.

import Joi from "joi";

const patterns = {
  password: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/,
  username: /^[a-zA-Z0-9_-]+$/,
  objectId: /^[0-9a-fA-F]{24}$/,
};

/** Joi schema for local user registration. */
export const registrationSchema = Joi.object({
  email: Joi.string().email().required().lowercase().trim().messages({
    "string.empty": "Email is required",
    "string.email": "Invalid email format",
    "any.required": "Email is required",
  }),

  password: Joi.string()
    .min(8)
    .max(128)
    .required()
    .pattern(patterns.password)
    .messages({
      "string.pattern.base":
        "Password must contain uppercase, lowercase, number, and special character (@$!%*?&)",
      "string.min": "Password must be at least 8 characters",
      "string.max": "Password must not exceed 128 characters",
      "any.required": "Password is required",
    }),

  confirmPassword: Joi.string().valid(Joi.ref("password")).required().messages({
    "any.only": "Passwords do not match",
    "any.required": "Confirm Password is required",
  }),

  firstName: Joi.string().trim().min(1).max(50).required().messages({
    "string.max": "First name must not exceed 50 characters",
    "any.required": "First name is required",
  }),

  lastName: Joi.string().trim().min(1).max(50).required().messages({
    "string.max": "Last name must not exceed 50 characters",
    "any.required": "Last name is required",
  }),

  username: Joi.string()
    .trim()
    .min(3)
    .max(30)
    .required()
    .pattern(patterns.username)
    .messages({
      "string.pattern.base":
        "Username can only contain letters, numbers, underscores, and dashes",
      "string.min": "Username must be at least 3 characters",
      "string.max": "Username must not exceed 30 characters",
      "any.required": "Username is required",
    }),
});

/** Joi schema for email/password login. */
export const loginSchema = Joi.object({
  email: Joi.string().email().required().lowercase().trim().messages({
    "any.required": "Email is required",
    "string.email": "Please provide a valid email",
  }),

  password: Joi.string().required().messages({
    "any.required": "Password is required",
  }),
});

/** Joi schema for Google OAuth ID-token sign-in. */
export const googleAuthSchema = Joi.object({
  googleToken: Joi.string().required().messages({
    "any.required": "Google token is required",
  }),
});

/** Joi schema for email verification token query param. */
export const emailVerificationSchema = Joi.object({
  token: Joi.string().required().messages({
    "any.required": "Verification token is required",
  }),
});

/** Joi schema for resending email verification. */
export const emailVerificationMockSchema = Joi.object({
  email: Joi.string().email().required().lowercase().trim().messages({
    "any.required": "Email is required",
    "string.email": "Please provide a valid email",
  }),
});

/** Joi schema for sending a direct/conversation message. */
export const sendMessageSchema = Joi.object({
  receiverId: Joi.string().pattern(patterns.objectId).optional().messages({
    "string.pattern.base": "Invalid receiver ID format",
  }),

  conversationId: Joi.string().pattern(patterns.objectId).optional().messages({
    "string.pattern.base": "Invalid conversation ID format",
  }),

  content: Joi.string().trim().max(5000).allow("").optional().messages({
    "string.max": "Message content must not exceed 5000 characters",
  }),

  messageType: Joi.string()
    .valid("text", "image", "video", "file")
    .default("text"),

  imageUrl: Joi.string().uri().optional().allow(null, ""),

  fileUrl: Joi.string().uri().optional().allow(null, ""),

  fileMetadata: Joi.object({
    filename: Joi.string().max(255).optional(),
    size: Joi.number().max(5 * 1024 * 1024).optional(),
    mimeType: Joi.string().max(100).optional(),
  }).optional(),

  replyTo: Joi.string().pattern(patterns.objectId).optional().allow(null, ""),

  clientMessageId: Joi.string().trim().min(1).max(128).optional(),
})
  .or("receiverId", "conversationId")
  .custom((value, helpers) => {
    const hasContent =
      typeof value.content === "string" && value.content.trim().length > 0;
    const hasMedia = Boolean(value.imageUrl || value.fileUrl);
    if (!hasContent && !hasMedia) {
      return helpers.message("Message content or attachment is required");
    }
    return value;
  });

/** Joi schema for editing a message. */
export const editMessageSchema = Joi.object({
  content: Joi.string().trim().min(1).max(5000).required().messages({
    "string.empty": "Message content is required",
    "string.max": "Message content must not exceed 5000 characters",
    "any.required": "Message content is required",
  }),
});

/** Joi schema for adding/removing an emoji reaction. */
export const reactionSchema = Joi.object({
  emoji: Joi.string().trim().min(1).max(16).required().messages({
    "any.required": "Emoji is required",
    "string.empty": "Emoji is required",
  }),
});

/** Joi schema for responding to a friend request. */
export const respondFriendRequestSchema = Joi.object({
  action: Joi.string().valid("accept", "decline").required().messages({
    "any.only": "Action must be either 'accept' or 'decline'",
    "any.required": "Action is required",
  }),
});

/** Joi schema for updating user profile fields. */
export const updateProfileSchema = Joi.object({
  firstName: Joi.string().trim().min(1).max(50).optional(),
  lastName: Joi.string().trim().min(1).max(50).optional(),
  bio: Joi.string().trim().allow("").max(500).optional(),
  profileImage: Joi.string().uri().optional().allow(null, ""),
});

/** Joi schema for user search pagination & query filtering. */
export const searchUsersSchema = Joi.object({
  query: Joi.string().trim().min(1).max(100).required().messages({
    "any.required": "Search query is required",
    "string.empty": "Search query is required",
  }),

  limit: Joi.number().integer().min(1).max(50).default(10),
  page: Joi.number().integer().min(1).default(1),
});

/** Joi schema for password reset (accepts newPassword or password). */
export const resetPasswordSchema = Joi.object({
  token: Joi.string().required().messages({
    "any.required": "Token is required",
  }),
  newPassword: Joi.string()
    .min(8)
    .max(128)
    .pattern(patterns.password)
    .messages({
      "string.pattern.base":
        "Password must contain uppercase, lowercase, number, and special character (@$!%*?&)",
      "string.min": "Password must be at least 8 characters",
      "string.max": "Password must not exceed 128 characters",
    }),
  password: Joi.string()
    .min(8)
    .max(128)
    .pattern(patterns.password)
    .messages({
      "string.pattern.base":
        "Password must contain uppercase, lowercase, number, and special character (@$!%*?&)",
      "string.min": "Password must be at least 8 characters",
      "string.max": "Password must not exceed 128 characters",
    }),
  confirmPassword: Joi.string().required().messages({
    "any.required": "Confirm Password is required",
  }),
})
  .or("newPassword", "password")
  .custom((value, helpers) => {
    const pwd = value.newPassword || value.password;
    if (pwd !== value.confirmPassword) {
      return helpers.message("Passwords do not match");
    }
    value.newPassword = pwd;
    return value;
  });

/** Joi schema for password reset request. */
export const forgotPasswordSchema = Joi.object({
  email: Joi.string().email().required().lowercase().trim().messages({
    "any.required": "Email is required",
    "string.email": "Please provide a valid email",
  }),
});

/** Joi schema for Zero-Drop Delta Sync query parameters (`afterSeq`, `limit`). */
export const syncMessagesQuerySchema = Joi.object({
  afterSeq: Joi.number().integer().min(0).default(0),
  limit: Joi.number().integer().min(1).max(200).default(100),
});

/** Joi schema for creating a Discord Guild server. */
export const createGuildSchema = Joi.object({
  name: Joi.string().trim().min(2).max(60).required().messages({
    "any.required": "Guild server name is required",
    "string.min": "Server name must be at least 2 characters",
  }),
  description: Joi.string().trim().max(300).allow("").optional(),
  accent: Joi.string().trim().max(80).optional(),
});

/** Joi schema for joining a Guild via invite code. */
export const joinGuildSchema = Joi.object({
  inviteCode: Joi.string().trim().min(4).max(32).required().messages({
    "any.required": "Invite code is required",
    "string.min": "Invite code must be at least 4 characters",
  }),
});

/** Joi schema for creating a channel inside a Guild. */
export const createChannelSchema = Joi.object({
  name: Joi.string().trim().min(1).max(60).required().messages({
    "any.required": "Channel name is required",
  }),
  type: Joi.string().valid("text", "forum", "voice", "stage").default("text"),
  topic: Joi.string().trim().max(240).allow("").optional(),
  permissionOverwrites: Joi.array()
    .items(
      Joi.object({
        roleKey: Joi.string().trim().required(),
        allow: Joi.alternatives().try(Joi.string(), Joi.number()).optional(),
        deny: Joi.alternatives().try(Joi.string(), Joi.number()).optional(),
      })
    )
    .optional(),
});

/** Joi schema for sending a message inside a Guild channel with idempotency key. */
export const sendChannelMessageSchema = Joi.object({
  content: Joi.string().trim().min(1).max(5000).required().messages({
    "any.required": "Message content is required",
    "string.empty": "Message content is required",
  }),
  clientMessageId: Joi.string().trim().min(1).max(128).optional(),
  replyTo: Joi.string().pattern(patterns.objectId).optional().allow(null, ""),
});

/** Joi schema for minting an RBAC-scoped LiveKit SFU token (Guild Voice/Stage or DM Call). */
export const issueMediaTokenSchema = Joi.object({
  scope: Joi.string().valid("channel", "dm").default("channel"),
  channelId: Joi.string().pattern(patterns.objectId).optional(),
  conversationId: Joi.string().pattern(patterns.objectId).optional(),
  mode: Joi.string().valid("voice", "video", "stage").default("voice"),
}).custom((value, helpers) => {
  if (value.scope === "channel" && !value.channelId) {
    return helpers.message("channelId is required when scope is 'channel'");
  }
  if (value.scope === "dm" && !value.conversationId) {
    return helpers.message("conversationId is required when scope is 'dm'");
  }
  return value;
});

/** Joi schema for toggling a viewer's raised hand on a Live Stage. */
export const stageHandSchema = Joi.object({
  raised: Joi.boolean().required(),
});

/** Joi schema for promoting/demoting a Live Stage speaker. */
export const promoteSpeakerSchema = Joi.object({
  targetUserId: Joi.string().pattern(patterns.objectId).required(),
  promoted: Joi.boolean().default(true),
});

/** Joi schema for cleanly leaving a LiveKit room roster. */
export const leaveMediaRoomSchema = Joi.object({
  roomName: Joi.string().trim().min(3).max(160).required(),
});

/** Joi schema for listing forum posts ranked via ZSET (`hot` | `latest`). */
export const listForumPostsQuerySchema = Joi.object({
  sort: Joi.string().valid("hot", "latest").default("hot"),
  tag: Joi.string().trim().max(32).allow("").default(""),
  limit: Joi.number().integer().min(1).max(50).default(20),
  offset: Joi.number().integer().min(0).default(0),
});

/** Joi schema for creating a forum thread post. */
export const createForumPostSchema = Joi.object({
  title: Joi.string().trim().min(3).max(140).required(),
  content: Joi.string().trim().min(1).max(8000).required(),
  tags: Joi.array().items(Joi.string().trim().max(24)).max(5).default([]),
  clientPostId: Joi.string().trim().min(1).max(128).optional(),
});

/** Joi schema for replying to a forum thread post. */
export const createForumCommentSchema = Joi.object({
  content: Joi.string().trim().min(1).max(3000).required(),
});

/** Joi schema for sending a message from an embedded PulseMesh widget. */
export const widgetSendMessageSchema = Joi.object({
  guestName: Joi.string().trim().min(1).max(40).default("Guest"),
  content: Joi.string().trim().min(1).max(1500).required(),
  clientMessageId: Joi.string().trim().min(1).max(128).optional(),
});

/**
 * Validates and sanitizes an arbitrary object against a Joi schema.
 *
 * @param {object} data - Input payload (`req.body`, `req.query`, or `req.params`).
 * @param {import("joi").Schema} schema - Joi schema to validate against.
 * @returns {{ error: Array<{ field: string, message: string }> | null, value: any }}
 */
export const validate = (data, schema) => {
  const { error, value } = schema.validate(data, {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
  });

  if (error) {
    const details = error.details.map((detail) => ({
      field: detail.path.join("."),
      message: detail.message,
    }));

    return { error: details, value };
  }

  return { error: null, value };
};
