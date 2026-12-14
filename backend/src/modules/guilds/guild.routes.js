// Guilds & Channels Router

import express from "express";
import { authMiddleware } from "../../shared/middleware/authMiddleware.js";
import { messageLimiter } from "../../shared/middleware/rateLimiter.js";
import {
  validateCreateChannel,
  validateCreateGuild,
  validateJoinGuild,
  validateSendChannelMessage,
  validateSyncMessagesQuery,
} from "../../shared/middleware/validator.js";
import {
  createChannel,
  createGuild,
  getChannelMessages,
  getGuildChannels,
  getGuildMembers,
  getGuilds,
  joinGuild,
  sendChannelMessage,
  syncChannelMessages,
} from "./guild.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/", getGuilds);
router.post("/", validateCreateGuild, createGuild);
router.post("/join", validateJoinGuild, joinGuild);

router.get("/:guildId/channels", getGuildChannels);
router.post("/:guildId/channels", validateCreateChannel, createChannel);
router.get("/:guildId/members", getGuildMembers);

router.get("/channels/:channelId/messages", getChannelMessages);
router.get(
  "/channels/:channelId/sync",
  validateSyncMessagesQuery,
  syncChannelMessages
);
router.post(
  "/channels/:channelId/messages",
  messageLimiter,
  validateSendChannelMessage,
  sendChannelMessage
);

export default router;
