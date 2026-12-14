// Central place for all application-wide constants across PulseMesh.
// Eliminates magic strings and keeps HTTP/Socket event contracts synchronized.

/** @type {string} */
export const APP_NAME = "PulseMesh";

/** @type {{ ONLINE: string, OFFLINE: string, AWAY: string }} */
export const USER_STATUSES = {
  ONLINE: "online",
  OFFLINE: "offline",
  AWAY: "away",
};

/** @type {{ TEXT: string, IMAGE: string, VIDEO: string, FILE: string }} */
export const MESSAGE_TYPES = {
  TEXT: "text",
  IMAGE: "image",
  VIDEO: "video",
  FILE: "file",
};

/** @type {{ SENT: string, DELIVERED: string, READ: string }} */
export const MESSAGE_STATUSES = {
  SENT: "sent",
  DELIVERED: "delivered",
  READ: "read",
};

/** @type {Record<string, string>} */
export const ERROR_MESSAGES = {
  INVALID_EMAIL: "Please provide a valid email address",
  WEAK_PASSWORD:
    "Password must be at least 8 characters with uppercase, lowercase, and number",
  USER_NOT_FOUND: "User not found",
  INVALID_CREDENTIALS: "Invalid email or password",
  EMAIL_ALREADY_EXISTS: "Email already registered",
  USERNAME_ALREADY_EXISTS: "Username already taken",
  TOKEN_EXPIRED: "Token has expired",
  INVALID_TOKEN: "Invalid token",
  UNAUTHORIZED: "You are not authorized to perform this action",
  SERVER_ERROR: "An error occurred on the server. Please try again.",
  EMAIL_NOT_VERIFIED: "Please verify your email before logging in",
  INVALID_GOOGLE_TOKEN: "Invalid Google token",
  PASSWORDS_DO_NOT_MATCH: "New password and confirm password do not match",
  FILE_TOO_LARGE: "File size must be less than 5MB",
  ACCESS_DENIED: "Access denied",
  BLOCKED_USER: "Action cannot be completed because one of the users is blocked",
  CONVERSATION_NOT_FOUND: "Conversation not found",
  SELF_ACTION_NOT_ALLOWED: "You cannot perform this action on yourself",
};

/** @type {Record<string, string>} */
export const SUCCESS_MESSAGES = {
  REGISTRATION_SUCCESS:
    "Registration successful! Please check your email to verify your account.",
  EMAIL_VERIFIED: "Email verified successfully! You can now log in.",
  LOGIN_SUCCESS: "Login successful! Welcome back.",
  RESEND_VERIFICATION_SUCCESS:
    "Verification email resent! Please check your inbox.",
  LOGOUT_SUCCESS: "You have been logged out successfully.",
  EMAIL_ALREADY_VERIFIED: "Email is already verified. You can log in.",
  PASSWORD_RESET_EMAIL_SENT:
    "Password reset email sent! Please check your inbox.",
  PASSWORD_RESET_SUCCESS:
    "Password has been reset successfully! You can now log in with your new password.",
};

/** @type {Record<string, any>} */
export const VALIDATION_RULES = {
  MIN_USERNAME_LENGTH: 3,
  MAX_USERNAME_LENGTH: 30,
  MIN_PASSWORD_LENGTH: 8,
  MAX_PASSWORD_LENGTH: 128,
  MAX_MESSAGE_LENGTH: 5000,
  MAX_FILE_SIZE_MB: 5 * 1024 * 1024,
  TOKEN_EXPIRY: "7d",
  VERIFICATION_TOKEN_EXPIRY: 24 * 60 * 60 * 1000,
};

/** @type {Record<string, number>} */
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
};

/** @type {Record<string, { windowMs: number, max: number, message: string }>} */
export const RATE_LIMIT = {
  AUTH_LIMIT: {
    windowMs: 15 * 60 * 1000,
    max: 5,
    message:
      "Too many authentication attempts from this IP, please try again after 15 minutes",
  },
  GENERAL_LIMIT: {
    windowMs: 60 * 1000,
    max: 100,
    message: "Too many requests from this IP, please try again after a minute",
  },
};

/** @type {Record<string, string>} */
export const API_ENDPOINTS = {
  AUTH: "/api/auth",
  USER: "/api/user",
  MESSAGE: "/api/message",
  FRIEND: "/api/friend",
  NOTIFICATION: "/api/notification",
  GUILDS: "/api/guilds",
  MEDIA: "/api/media",
  FORUM: "/api/forum",
  WIDGET: "/api/widget",
};

/** @type {Record<string, string>} */
export const SOCKET_EVENTS = {
  CONNECT: "connect",
  DISCONNECT: "disconnect",

  USER_ONLINE: "user:online",
  USER_OFFLINE: "user:offline",
  USER_STATUS_CHANGED: "user:status-changed",
  ONLINE_USERS_LIST: "users:online",
  PRESENCE_HEARTBEAT: "presence:heartbeat",

  CONVERSATION_JOIN: "conversation:join",
  CONVERSATION_LEAVE: "conversation:leave",

  CHANNEL_JOIN: "channel:join",
  CHANNEL_LEAVE: "channel:leave",
  CHANNEL_MESSAGE: "channel:message",
  CHANNEL_MESSAGE_BATCH: "channel:message-batch",
  CHANNEL_TYPING: "channel:typing",
  CHANNEL_STOPPED_TYPING: "channel:stopped-typing",
  GUILD_CHANNEL_CREATED: "guild:channel-created",
  GUILD_MEMBER_JOINED: "guild:member-joined",

  MEDIA_ROSTER_UPDATED: "media:roster-updated",
  MEDIA_STAGE_HAND_RAISED: "media:stage-hand-raised",
  MEDIA_STAGE_SPEAKER_PROMOTED: "media:stage-speaker-promoted",
  MEDIA_ACTIVE_SPEAKER: "media:active-speaker",
  MEDIA_SCREEN_SHARE_CHANGED: "media:screen-share-changed",
  MEDIA_CALL_INVITE: "media:call-invite",

  FORUM_POST_CREATED: "forum:post-created",
  FORUM_POST_UPVOTED: "forum:post-upvoted",
  FORUM_COMMENT_CREATED: "forum:comment-created",

  WIDGET_JOIN: "widget:join",
  WIDGET_LEAVE: "widget:leave",
  WIDGET_MESSAGE: "widget:message",

  MESSAGE_SEND: "message:send",
  MESSAGE_RECEIVE: "message:receive",
  MESSAGE_DELIVERED: "message:delivered",
  MESSAGE_READ: "message:read",
  MESSAGE_EDITED: "message:edited",
  MESSAGE_DELETED: "message:deleted",
  MESSAGE_REACTION: "message:reaction",
  CONVERSATION_READ: "conversation:read",

  USER_TYPING: "user:typing",
  USER_STOPPED_TYPING: "user:stopped-typing",

  NOTIFICATION_NEW: "notification:new",
  NOTIFICATION_READ: "notification:read",
};
