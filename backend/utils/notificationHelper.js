import Notification from "../models/Notification.js";
import logger from "./logger.js";

/**
 * Create a notification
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

export const createFriendRequestNotification = async (
  userId,
  senderId,
  content = ""
) => {
  return createNotification(userId, "friend_request", senderId, null, null, content);
};

export const createSystemNotification = async (userId, content = "") => {
  return createNotification(userId, "system", null, null, null, content);
};
