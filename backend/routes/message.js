import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { messageLimiter } from "../middleware/rateLimiter.js";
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
} from "../controllers/messageController.js";
import {
  validateEditMessage,
  validateReaction,
  validateSendMessage,
} from "../middleware/validator.js";

const router = express.Router();

// All routes require auth
router.use(authMiddleware);

// Conversation routes
router.get("/conversations", getConversations);
router.get("/conversation/:conversationId", getConversation);
router.put("/conversation/:conversationId/read", markConversationAsRead);

// Messages
router.post("/send", messageLimiter, validateSendMessage, sendMessage);
router.put("/:messageId", validateEditMessage, editMessage);
router.delete("/:messageId", deleteMessage);
router.put("/:messageId/read", markAsRead);

// Reactions
router.post("/:messageId/reaction", validateReaction, addReaction);
router.delete("/:messageId/reaction", validateReaction, removeReaction);

export default router;
