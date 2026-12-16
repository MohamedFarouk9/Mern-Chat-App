// Messaging Domain Service
// Handles conversations, cursor-paginated messages, Redis Cache-Aside invalidation,
// block validation, and real-time Socket.IO room broadcasts.

import {
  ERROR_MESSAGES,
  HTTP_STATUS,
  MESSAGE_STATUSES,
  SOCKET_EVENTS,
} from "../../config/constants.js";
import Conversation from "./conversation.model.js";
import Message from "./message.model.js";
import User from "../users/user.model.js";
import { AppError } from "../../shared/middleware/errorHandler.js";
import { createMessageNotification } from "../notifications/notification.helper.js";
import { emitToUser } from "../../gateway/socketGateway.js";
import { CACHE_KEYS, del as cacheDel, getOrSet } from "../../infra/cache.js";
import {
  getIdempotentRecord,
  saveIdempotentRecord,
} from "../../infra/idempotency.js";

/**
 * Strips content and media URLs from soft-deleted messages before sending to clients.
 *
 * @param {import("mongoose").Document | Record<string, any>} msg - Mongoose doc or plain object.
 * @returns {Record<string, any>} Sanitized message payload.
 */
function sanitizeMessage(msg) {
  const obj = msg.toObject ? msg.toObject() : { ...msg };
  if (obj.isDeleted) {
    obj.content = "";
    obj.imageUrl = null;
    obj.fileUrl = null;
  }
  return obj;
}

/**
 * Retrieves active conversations for `userId` using Redis Cache-Aside (30s TTL)
 * and lean queries to protect MongoDB under high sidebar-reload concurrency.
 *
 * @param {string} userId - Authenticated MongoDB user ID.
 * @returns {Promise<Array<Record<string, any>>>}
 */
export const getUserConversations = async (userId) => {
  return getOrSet(CACHE_KEYS.userConversations(userId), 30, async () => {
    return Conversation.getUserConversations(userId).lean();
  });
};

/**
 * Fetches cursor-paginated messages for a conversation after verifying membership.
 * Queries `limit + 1` rows to compute `hasMore` & `nextCursor` in a single round-trip.
 *
 * @param {{ conversationId: string, userId: string, limit?: number | string, before?: string }} params
 * @returns {Promise<{ conversation: any, messages: Array<Record<string, any>>, pagination: { limit: number, hasMore: boolean, nextCursor: Date | null } }>}
 */
export const getConversationMessages = async ({
  conversationId,
  userId,
  limit = 50,
  before,
}) => {
  const safeLimit = Math.min(Math.max(parseInt(String(limit), 10) || 50, 1), 100);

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

  /** @type {Record<string, any>} */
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

/**
 * Retrieves missed messages strictly greater than `afterSeq` for Zero-Drop Delta Sync
 * after WebSocket reconnects or app reloads.
 *
 * @param {{ conversationId: string, userId: string, afterSeq?: number | string, limit?: number | string }} params
 * @returns {Promise<{ conversationId: string, afterSeq: number, latestSeq: number, hasMore: boolean, messages: Array<Record<string, any>> }>}
 */
export const syncConversationMessages = async ({
  conversationId,
  userId,
  afterSeq = 0,
  limit = 100,
}) => {
  const safeAfterSeq = Math.max(0, parseInt(String(afterSeq), 10) || 0);
  const safeLimit = Math.min(Math.max(parseInt(String(limit), 10) || 100, 1), 200);

  const conversation = await Conversation.findById(conversationId)
    .select("participants metadata.lastSeq")
    .lean();

  if (
    !conversation ||
    !conversation.participants.some((p) => p.toString() === userId.toString())
  ) {
    throw new AppError(ERROR_MESSAGES.CONVERSATION_NOT_FOUND, HTTP_STATUS.NOT_FOUND);
  }

  const docs = await Message.find({
    conversationId,
    seq: { $gt: safeAfterSeq },
  })
    .populate("senderId", "username firstName lastName profileImage")
    .populate("replyTo", "content senderId messageType isDeleted")
    .sort({ seq: 1 })
    .limit(safeLimit + 1);

  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const messages = pageDocs.map(sanitizeMessage);
  const latestSeq =
    messages.length > 0
      ? messages[messages.length - 1].seq
      : conversation.metadata?.lastSeq || safeAfterSeq;

  return {
    conversationId,
    afterSeq: safeAfterSeq,
    latestSeq,
    hasMore,
    messages,
  };
};

/**
 * Persists a message with `clientMessageId` idempotency protection and monotonic per-conversation `seq`,
 * updates conversation metadata atomically, invalidates Redis caches, and broadcasts real-time events.
 *
 * @param {object} params
 * @param {string} params.senderId
 * @param {string} [params.receiverId]
 * @param {string} [params.conversationId]
 * @param {string} [params.content=""]
 * @param {string} [params.messageType="text"]
 * @param {string | null} [params.imageUrl=null]
 * @param {string | null} [params.fileUrl=null]
 * @param {object} [params.fileMetadata]
 * @param {string | null} [params.replyTo=null]
 * @param {string | null} [params.clientMessageId=null]
 * @param {import("socket.io").Server | null} [params.io=null]
 * @returns {Promise<Record<string, any>>}
 */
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
  clientMessageId = null,
  io = null,
}) => {
  // Fast Idempotency Check #1: Redis / memory look-aside cache
  if (clientMessageId) {
    const cachedDuplicate = await getIdempotentRecord("dm", senderId, clientMessageId);
    if (cachedDuplicate) {
      return { ...cachedDuplicate, deduplicated: true };
    }

    // Check #2: MongoDB partial unique fallback in case Redis restarted mid-retry
    const existingMsg = await Message.findOne({ senderId, clientMessageId })
      .populate("senderId", "username firstName lastName profileImage")
      .populate("replyTo", "content senderId messageType isDeleted");
    if (existingMsg) {
      const dto = sanitizeMessage(existingMsg);
      await saveIdempotentRecord("dm", senderId, clientMessageId, dto);
      return { ...dto, deduplicated: true };
    }
  }

  let conversation = null;
  let targetReceiverId = receiverId;
  let isNewConversation = false;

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
    isNewConversation = true;
  }

  // Atomically allocate strict monotonic per-conversation sequence number (`lastSeq`)
  const bumpedConv = await Conversation.findByIdAndUpdate(
    conversation._id,
    {
      $inc: { "metadata.lastSeq": 1, "metadata.messageCount": 1 },
      $set: { lastMessageTime: new Date() },
    },
    { new: true }
  );
  const nextSeq = bumpedConv?.metadata?.lastSeq || 1;

  let message;
  try {
    message = await Message.create({
      senderId,
      receiverId: targetReceiverId,
      conversationId: conversation._id,
      seq: nextSeq,
      clientMessageId: clientMessageId || undefined,
      content,
      messageType,
      imageUrl: imageUrl || null,
      fileUrl: fileUrl || null,
      fileMetadata,
      replyTo: replyTo || null,
    });
  } catch (err) {
    // Handle concurrent duplicate race via MongoDB partial unique index (E11000)
    if (err?.code === 11000 && clientMessageId) {
      const winner = await Message.findOne({ senderId, clientMessageId })
        .populate("senderId", "username firstName lastName profileImage")
        .populate("replyTo", "content senderId messageType isDeleted");
      if (winner) {
        return { ...sanitizeMessage(winner), deduplicated: true };
      }
    }
    throw err;
  }

  await Conversation.findByIdAndUpdate(conversation._id, {
    lastMessage: message._id,
    lastMessageTime: message.createdAt,
  });

  const keysToInvalidate = [
    CACHE_KEYS.userConversations(senderId),
    CACHE_KEYS.userConversations(targetReceiverId),
  ];
  if (isNewConversation) {
    keysToInvalidate.push(
      CACHE_KEYS.userContacts(senderId),
      CACHE_KEYS.userContacts(targetReceiverId)
    );
  }
  await cacheDel(...keysToInvalidate);

  await message.populate("senderId", "username firstName lastName profileImage");
  if (message.replyTo) {
    await message.populate("replyTo", "content senderId messageType isDeleted");
  }

  const payload = sanitizeMessage(message);

  if (clientMessageId) {
    await saveIdempotentRecord("dm", senderId, clientMessageId, payload);
  }

  if (io) {
    emitToUser(io, targetReceiverId, SOCKET_EVENTS.MESSAGE_RECEIVE, payload);
    emitToUser(io, senderId, SOCKET_EVENTS.MESSAGE_RECEIVE, payload);
  }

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

/**
 * Edits a non-deleted message owned by `userId` and emits `message:edited`.
 *
 * @param {{ messageId: string, userId: string, content: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<Record<string, any>>}
 */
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

  await cacheDel(
    CACHE_KEYS.userConversations(message.senderId._id || message.senderId),
    CACHE_KEYS.userConversations(message.receiverId)
  );

  const payload = sanitizeMessage(message);

  if (io) {
    emitToUser(io, message.receiverId, SOCKET_EVENTS.MESSAGE_EDITED, payload);
    emitToUser(io, message.senderId._id || message.senderId, SOCKET_EVENTS.MESSAGE_EDITED, payload);
  }

  return payload;
};

/**
 * Soft-deletes a message owned by `userId` and emits `message:deleted`.
 *
 * @param {{ messageId: string, userId: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<{ messageId: any, conversationId: any }>}
 */
export const softDeleteMessage = async ({ messageId, userId, io = null }) => {
  const message = await Message.findById(messageId);
  if (!message || message.senderId.toString() !== userId.toString()) {
    throw new AppError("Message not found or unauthorized", HTTP_STATUS.NOT_FOUND);
  }

  message.isDeleted = true;
  await message.save();

  await cacheDel(
    CACHE_KEYS.userConversations(message.senderId),
    CACHE_KEYS.userConversations(message.receiverId)
  );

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

/**
 * Marks a single received message as read and notifies the sender.
 *
 * @param {{ messageId: string, userId: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<import("mongoose").Document>}
 */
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

/**
 * Marks all unread messages addressed to `userId` in a conversation as read.
 *
 * @param {{ conversationId: string, userId: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<{ modifiedCount: number, readAt: Date }>}
 */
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

/**
 * Adds or removes an emoji reaction after verifying conversation participation (blocks IDOR).
 *
 * @param {{ messageId: string, userId: string, emoji: string, action: "add" | "remove", io?: import("socket.io").Server | null }} params
 * @returns {Promise<Array<{ userId: any, emoji: string }>>}
 */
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
