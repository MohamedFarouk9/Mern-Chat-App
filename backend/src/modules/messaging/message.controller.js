// Messaging HTTP Controller (Thin adapter delegating to message.service.js)

import { HTTP_STATUS } from "../../config/constants.js";
import * as messageService from "./message.service.js";

/** Handles GET /api/message/conversations. */
export const getConversations = async (req, res, next) => {
  try {
    const conversations = await messageService.getUserConversations(req.user.userId);
    return res.json({ success: true, conversations });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/message/conversation/:conversationId. */
export const getConversation = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    const { limit, before } = req.query;

    const result = await messageService.getConversationMessages({
      conversationId,
      userId: req.user.userId,
      limit,
      before,
    });

    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/message/conversation/:conversationId/sync. */
export const syncConversation = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    const { afterSeq, limit } = /** @type {any} */ (req).validatedQuery || req.query;

    const result = await messageService.syncConversationMessages({
      conversationId,
      userId: req.user.userId,
      afterSeq,
      limit,
    });

    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/message/send. */
export const sendMessage = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const message = await messageService.createAndSendMessage({
      senderId: req.user.userId,
      ...req.body,
      io,
    });

    return res.status(HTTP_STATUS.CREATED).json({ success: true, message });
  } catch (error) {
    next(error);
  }
};

/** Handles PUT /api/message/:messageId. */
export const editMessage = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const message = await messageService.editUserMessage({
      messageId: req.params.messageId,
      userId: req.user.userId,
      content: req.body.content,
      io,
    });

    return res.json({ success: true, message });
  } catch (error) {
    next(error);
  }
};

/** Handles DELETE /api/message/:messageId. */
export const deleteMessage = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const result = await messageService.softDeleteMessage({
      messageId: req.params.messageId,
      userId: req.user.userId,
      io,
    });

    return res.json({ success: true, message: "Message deleted", ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles PUT /api/message/:messageId/read. */
export const markAsRead = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    await messageService.markMessageAsRead({
      messageId: req.params.messageId,
      userId: req.user.userId,
      io,
    });

    return res.json({ success: true, message: "Message marked as read" });
  } catch (error) {
    next(error);
  }
};

/** Handles PUT /api/message/conversation/:conversationId/read. */
export const markConversationAsRead = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const result = await messageService.markConversationMessagesAsRead({
      conversationId: req.params.conversationId,
      userId: req.user.userId,
      io,
    });

    return res.json({
      success: true,
      message: "Conversation marked as read",
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/message/:messageId/reaction. */
export const addReaction = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const reactions = await messageService.toggleMessageReaction({
      messageId: req.params.messageId,
      userId: req.user.userId,
      emoji: req.body.emoji,
      action: "add",
      io,
    });

    return res.json({ success: true, message: "Reaction added", reactions });
  } catch (error) {
    next(error);
  }
};

/** Handles DELETE /api/message/:messageId/reaction. */
export const removeReaction = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const reactions = await messageService.toggleMessageReaction({
      messageId: req.params.messageId,
      userId: req.user.userId,
      emoji: req.body.emoji,
      action: "remove",
      io,
    });

    return res.json({ success: true, message: "Reaction removed", reactions });
  } catch (error) {
    next(error);
  }
};
