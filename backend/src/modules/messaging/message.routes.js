// Messaging Router

import express from "express";
import { authMiddleware } from "../../shared/middleware/authMiddleware.js";
import { messageLimiter } from "../../shared/middleware/rateLimiter.js";
import {
  addReaction,
  deleteMessage,
  editMessage,
  getConversation,
  getConversations,
  markAsRead,
  markConversationAsRead,
  removeReaction,
  sendMessage,
  syncConversation,
} from "./message.controller.js";
import {
  validateEditMessage,
  validateReaction,
  validateSendMessage,
  validateSyncMessagesQuery,
} from "../../shared/middleware/validator.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/conversations", getConversations);
router.get("/conversation/:conversationId", getConversation);
router.get(
  "/conversation/:conversationId/sync",
  validateSyncMessagesQuery,
  syncConversation
);
router.put("/conversation/:conversationId/read", markConversationAsRead);

router.post("/send", messageLimiter, validateSendMessage, sendMessage);
router.put("/:messageId", validateEditMessage, editMessage);
router.delete("/:messageId", deleteMessage);
router.put("/:messageId/read", markAsRead);

router.post("/:messageId/reaction", validateReaction, addReaction);
router.delete("/:messageId/reaction", validateReaction, removeReaction);

export default router;
