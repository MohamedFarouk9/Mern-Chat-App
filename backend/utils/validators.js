// Joi Validation Schemas
// Centralized request validation schemas
// Prevents invalid data from entering the system

import Joi from "joi";

const patterns = {
  password: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/,
  username: /^[a-zA-Z0-9_-]+$/,
  objectId: /^[0-9a-fA-F]{24}$/,
};

/**
 * Registration validation schema
 */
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

/**
 * Login validation schema
 */
export const loginSchema = Joi.object({
  email: Joi.string().email().required().lowercase().trim().messages({
    "any.required": "Email is required",
    "string.email": "Please provide a valid email",
  }),

  password: Joi.string().required().messages({
    "any.required": "Password is required",
  }),
});

/**
 * Google OAuth validation schema
 */
export const googleAuthSchema = Joi.object({
  googleToken: Joi.string().required().messages({
    "any.required": "Google token is required",
  }),
});

/**
 * Email verification schema
 */
export const emailVerificationSchema = Joi.object({
  token: Joi.string().required().messages({
    "any.required": "Verification token is required",
  }),
});

/**
 * Mock email verification / resend verification schema
 */
export const emailVerificationMockSchema = Joi.object({
  email: Joi.string().email().required().lowercase().trim().messages({
    "any.required": "Email is required",
    "string.email": "Please provide a valid email",
  }),
});

/**
 * Send message validation schema
 */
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
})
  .or("receiverId", "conversationId")
  .custom((value, helpers) => {
    const hasContent = typeof value.content === "string" && value.content.trim().length > 0;
    const hasMedia = Boolean(value.imageUrl || value.fileUrl);
    if (!hasContent && !hasMedia) {
      return helpers.message("Message content or attachment is required");
    }
    return value;
  });

/**
 * Edit message validation schema
 */
export const editMessageSchema = Joi.object({
  content: Joi.string().trim().min(1).max(5000).required().messages({
    "string.empty": "Message content is required",
    "string.max": "Message content must not exceed 5000 characters",
    "any.required": "Message content is required",
  }),
});

/**
 * Message reaction validation schema
 */
export const reactionSchema = Joi.object({
  emoji: Joi.string().trim().min(1).max(16).required().messages({
    "any.required": "Emoji is required",
    "string.empty": "Emoji is required",
  }),
});

/**
 * Respond to friend request validation schema
 */
export const respondFriendRequestSchema = Joi.object({
  action: Joi.string().valid("accept", "decline").required().messages({
    "any.only": "Action must be either 'accept' or 'decline'",
    "any.required": "Action is required",
  }),
});

/**
 * Update user profile validation
 */
export const updateProfileSchema = Joi.object({
  firstName: Joi.string().trim().min(1).max(50).optional(),
  lastName: Joi.string().trim().min(1).max(50).optional(),
  bio: Joi.string().trim().allow("").max(500).optional(),
  profileImage: Joi.string().uri().optional().allow(null, ""),
});

/**
 * Search users validation
 */
export const searchUsersSchema = Joi.object({
  query: Joi.string().trim().min(1).max(100).required().messages({
    "any.required": "Search query is required",
    "string.empty": "Search query is required",
  }),

  limit: Joi.number().integer().min(1).max(50).default(10),
  page: Joi.number().integer().min(1).default(1),
});

/**
 * Reset password validation schema
 * Supports both newPassword and password for backward compatibility
 */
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

/**
 * Forgot password validation schema
 */
export const forgotPasswordSchema = Joi.object({
  email: Joi.string().email().required().lowercase().trim().messages({
    "any.required": "Email is required",
    "string.email": "Please provide a valid email",
  }),
});

/**
 * Upload profile image validation
 */
export const uploadProfileImageSchema = Joi.object({
  firstName: Joi.string().max(50).optional(),
  lastName: Joi.string().max(50).optional(),
  bio: Joi.string().max(500).optional(),
});

/**
 * Generic validation function
 * @param {object} data - Data to validate
 * @param {object} schema - Joi schema to validate against
 * @returns {object} { error: details[] | null, value: object }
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
