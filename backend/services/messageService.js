import {
  ERROR_MESSAGES,
  HTTP_STATUS,
  MESSAGE_STATUSES,
  SOCKET_EVENTS,
} from "../config/constants.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import { AppError } from "../middleware/errorHandler.js";
import { createMessageNotification } from "../utils/notificationHelper.js";
import { emitToUser } from "../socket/index.js";

function sanitizeMessage(msg) {
  const obj = msg.toObject ? msg.toObject() : { ...msg };
  if (obj.isDeleted) {
    obj.content = "";
    obj.imageUrl = null;
    obj.fileUrl = null;
  }
  return obj;
}

export const getUserConversations = async (userId) => {
  return Conversation.getUserConversations(userId);
};

export const getConversationMessages = async ({
  conversationId,
  userId,
  limit = 50,
  before,
}) => {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);

  const conversation = await Conversation.findById(conversationId).populate(
    "participants",
    "username firstName lastName profileImage status lastSeen"
  );

  if (
    !conversation ||
    !conversation.participants.some((p) => p._id.toString() === userId.toString())
  ) {
    throw new AppError(ERROR_MESSAGES.CONVERSATION_NOT_FOUND, HTTP_STATUS.NOT_FOUND);
  }

  const query = { conversationId };
  if (before) {
    const beforeDate = new Date(before);
    if (!Number.isNaN(beforeDate.getTime())) {
      query.createdAt = { $lt: beforeDate };
    }
  }

  const docs = await Message.find(query)
    .populate("senderId", "username firstName lastName profileImage")
    .populate("replyTo", "content senderId messageType isDeleted")
    .sort({ createdAt: -1 })
    .limit(safeLimit + 1);

  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const chronological = pageDocs.reverse().map(sanitizeMessage);
  const nextCursor = chronological.length > 0 ? chronological[0].createdAt : null;

  return {
    conversation,
    messages: chronological,
    pagination: {
      limit: safeLimit,
      hasMore,
      nextCursor,
    },
  };
};

export const createAndSendMessage = async ({
  senderId,
  receiverId,
  conversationId,
  content = "",
  messageType = "text",
  imageUrl = null,
  fileUrl = null,
  fileMetadata = undefined,
  replyTo = null,
  io = null,
}) => {
  let conversation = null;
  let targetReceiverId = receiverId;

  if (conversationId) {
    conversation = await Conversation.findById(conversationId);
    if (
      !conversation ||
      !conversation.participants.some((p) => p.toString() === senderId.toString())
    ) {
      throw new AppError(ERROR_MESSAGES.CONVERSATION_NOT_FOUND, HTTP_STATUS.NOT_FOUND);
    }

    if (!targetReceiverId) {
      const other = conversation.getOtherParticipant(senderId);
      if (!other) {
        throw new AppError("Receiver ID is required", HTTP_STATUS.BAD_REQUEST);
      }
      targetReceiverId = other.toString();
    }
  }

  if (!targetReceiverId) {
    throw new AppError("Receiver ID is required", HTTP_STATUS.BAD_REQUEST);
  }

  if (targetReceiverId.toString() === senderId.toString()) {
    throw new AppError(ERROR_MESSAGES.SELF_ACTION_NOT_ALLOWED, HTTP_STATUS.BAD_REQUEST);
  }

  const [sender, receiver] = await Promise.all([
    User.findById(senderId).select("blockedUsers isActive"),
    User.findById(targetReceiverId).select("blockedUsers isActive"),
  ]);

  if (!receiver || !receiver.isActive) {
    throw new AppError(ERROR_MESSAGES.USER_NOT_FOUND, HTTP_STATUS.NOT_FOUND);
  }

  const senderBlockedReceiver = sender?.blockedUsers?.some(
    (id) => id.toString() === targetReceiverId.toString()
  );
  const receiverBlockedSender = receiver.blockedUsers?.some(
    (id) => id.toString() === senderId.toString()
  );

  if (senderBlockedReceiver || receiverBlockedSender) {
    throw new AppError(ERROR_MESSAGES.BLOCKED_USER, HTTP_STATUS.FORBIDDEN);
  }

  if (!conversation) {
    conversation = await Conversation.findOrCreateConversation(
      senderId,
      targetReceiverId
    );
  }

  const message = await Message.create({
    senderId,
    receiverId: targetReceiverId,
    conversationId: conversation._id,
    content,
    messageType,
    imageUrl: imageUrl || null,
    fileUrl: fileUrl || null,
    fileMetadata,
    replyTo: replyTo || null,
  });

  await Conversation.findByIdAndUpdate(conversation._id, {
    lastMessage: message._id,
    lastMessageTime: message.createdAt,
    $inc: { "metadata.messageCount": 1 },
  });

  await message.populate("senderId", "username firstName lastName profileImage");
  if (message.replyTo) {
    await message.populate("replyTo", "content senderId messageType isDeleted");
  }

  const payload = sanitizeMessage(message);

  // Real-time delivery to receiver and sender's other tabs/devices
  if (io) {
    emitToUser(io, targetReceiverId, SOCKET_EVENTS.MESSAGE_RECEIVE, payload);
    emitToUser(io, senderId, SOCKET_EVENTS.MESSAGE_RECEIVE, payload);
  }

  // Create notification unless receiver muted the conversation
  if (!conversation.isMutedFor(targetReceiverId)) {
    const notification = await createMessageNotification(
      targetReceiverId,
      senderId,
      message._id,
      conversation._id,
      content ? content.slice(0, 120) : "Sent an attachment"
    );

    if (io && notification) {
      await notification.populate("senderId", "username firstName lastName profileImage");
      emitToUser(io, targetReceiverId, SOCKET_EVENTS.NOTIFICATION_NEW, notification);
    }
  }

  return payload;
};

export const editUserMessage = async ({ messageId, userId, content, io = null }) => {
  const message = await Message.findById(messageId);
  if (!message || message.senderId.toString() !== userId.toString()) {
    throw new AppError("Message not found or unauthorized", HTTP_STATUS.NOT_FOUND);
  }

  if (message.isDeleted) {
    throw new AppError("Cannot edit a deleted message", HTTP_STATUS.BAD_REQUEST);
  }

  message.content = content;
  message.isEdited = true;
  message.editedAt = new Date();
  await message.save();
  await message.populate("senderId", "username firstName lastName profileImage");

  const payload = sanitizeMessage(message);

  if (io) {
    emitToUser(io, message.receiverId, SOCKET_EVENTS.MESSAGE_EDITED, payload);
    emitToUser(io, message.senderId._id || message.senderId, SOCKET_EVENTS.MESSAGE_EDITED, payload);
  }

  return payload;
};

export const softDeleteMessage = async ({ messageId, userId, io = null }) => {
  const message = await Message.findById(messageId);
  if (!message || message.senderId.toString() !== userId.toString()) {
    throw new AppError("Message not found or unauthorized", HTTP_STATUS.NOT_FOUND);
  }

  message.isDeleted = true;
  await message.save();

  if (io) {
    const eventData = {
      messageId: message._id,
      conversationId: message.conversationId,
    };
    emitToUser(io, message.receiverId, SOCKET_EVENTS.MESSAGE_DELETED, eventData);
    emitToUser(io, message.senderId, SOCKET_EVENTS.MESSAGE_DELETED, eventData);
  }

  return { messageId: message._id, conversationId: message.conversationId };
};

export const markMessageAsRead = async ({ messageId, userId, io = null }) => {
  const message = await Message.findById(messageId);
  if (!message || message.receiverId.toString() !== userId.toString()) {
    throw new AppError("Message not found or unauthorized", HTTP_STATUS.NOT_FOUND);
  }

  await message.markAsRead();

  if (io) {
    emitToUser(io, message.senderId, SOCKET_EVENTS.MESSAGE_READ, {
      messageId: message._id,
      conversationId: message.conversationId,
      readAt: message.readAt,
    });
  }

  return message;
};

export const markConversationMessagesAsRead = async ({
  conversationId,
  userId,
  io = null,
}) => {
  const conversation = await Conversation.findById(conversationId);
  if (
    !conversation ||
    !conversation.participants.some((p) => p.toString() === userId.toString())
  ) {
    throw new AppError(ERROR_MESSAGES.CONVERSATION_NOT_FOUND, HTTP_STATUS.NOT_FOUND);
  }

  const readAt = new Date();
  const result = await Message.updateMany(
    {
      conversationId,
      receiverId: userId,
      status: { $ne: MESSAGE_STATUSES.READ },
    },
    {
      $set: {
        status: MESSAGE_STATUSES.READ,
        readAt,
      },
    }
  );

  if (io && result.modifiedCount > 0) {
    const otherUserId = conversation.getOtherParticipant(userId);
    if (otherUserId) {
      emitToUser(io, otherUserId, SOCKET_EVENTS.CONVERSATION_READ, {
        conversationId,
        readerId: userId,
        readAt,
      });
    }
  }

  return { modifiedCount: result.modifiedCount, readAt };
};

export const toggleMessageReaction = async ({
  messageId,
  userId,
  emoji,
  action,
  io = null,
}) => {
  const message = await Message.findById(messageId);
  if (!message) {
    throw new AppError("Message not found", HTTP_STATUS.NOT_FOUND);
  }

  // Verify user is a participant (prevents IDOR)
  const isParticipant =
    message.senderId.toString() === userId.toString() ||
    message.receiverId.toString() === userId.toString();

  if (!isParticipant) {
    throw new AppError(ERROR_MESSAGES.UNAUTHORIZED, HTTP_STATUS.FORBIDDEN);
  }

  if (action === "add") {
    await message.addReaction(userId, emoji);
  } else {
    await message.removeReaction(userId, emoji);
  }

  if (io) {
    const eventData = {
      messageId: message._id,
      conversationId: message.conversationId,
      reactions: message.reactions,
    };
    emitToUser(io, message.senderId, SOCKET_EVENTS.MESSAGE_REACTION, eventData);
    emitToUser(io, message.receiverId, SOCKET_EVENTS.MESSAGE_REACTION, eventData);
  }

  return message.reactions;
};
