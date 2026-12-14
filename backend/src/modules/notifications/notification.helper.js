// Notification Helper Facade
// Creates persisted Notification documents with safe logging on failure.

import Notification from "./notification.model.js";
import logger from "../../infra/logger.js";

/**
 * Creates a persisted notification record in MongoDB.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId - Recipient user ID.
 * @param {"message" | "friend_request" | "system"} type - Notification category.
 * @param {string | import("mongoose").Types.ObjectId | null} [senderId=null] - Triggering user ID.
 * @param {string | import("mongoose").Types.ObjectId | null} [messageId=null] - Related message ID.
 * @param {string | import("mongoose").Types.ObjectId | null} [conversationId=null] - Related conversation ID.
 * @param {string} [content=""] - Short notification preview text.
 * @returns {Promise<import("mongoose").Document>} Created notification document.
 */
export const createNotification = async (
  userId,
  type,
  senderId = null,
  messageId = null,
  conversationId = null,
  content = ""
) => {
  try {
    return await Notification.create({
      userId,
      type,
      senderId,
      messageId,
      conversationId,
      content,
    });
  } catch (error) {
    logger.error("Error creating notification", error);
    throw error;
  }
};

/**
 * Creates a chat message notification record.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId - Recipient user ID.
 * @param {string | import("mongoose").Types.ObjectId} senderId - Message sender ID.
 * @param {string | import("mongoose").Types.ObjectId} messageId - Persisted message ID.
 * @param {string | import("mongoose").Types.ObjectId | null} [conversationId=null] - Conversation ID.
 * @param {string} [content=""] - Preview snippet.
 * @returns {Promise<import("mongoose").Document>}
 */
export const createMessageNotification = async (
  userId,
  senderId,
  messageId,
  conversationId = null,
  content = ""
) => {
  return createNotification(
    userId,
    "message",
    senderId,
    messageId,
    conversationId,
    content
  );
};

/**
 * Creates a friend request notification record.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId - Target user ID.
 * @param {string | import("mongoose").Types.ObjectId} senderId - Requester user ID.
 * @param {string} [content=""] - Request summary.
 * @returns {Promise<import("mongoose").Document>}
 */
export const createFriendRequestNotification = async (
  userId,
  senderId,
  content = ""
) => {
  return createNotification(userId, "friend_request", senderId, null, null, content);
};

/**
 * Creates a system-level notification record.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId - Recipient user ID.
 * @param {string} [content=""] - Alert text.
 * @returns {Promise<import("mongoose").Document>}
 */
export const createSystemNotification = async (userId, content = "") => {
  return createNotification(userId, "system", null, null, null, content);
};
