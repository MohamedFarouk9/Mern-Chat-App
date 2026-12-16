// Guilds & Channels HTTP Controller (Thin adapter delegating to guild.service.js)

import { HTTP_STATUS } from "../../config/constants.js";
import * as guildService from "./guild.service.js";

/** Handles GET /api/guilds. */
export const getGuilds = async (req, res, next) => {
  try {
    const guilds = await guildService.getUserGuilds(req.user.userId);
    return res.json({ success: true, guilds });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/guilds. */
export const createGuild = async (req, res, next) => {
  try {
    const { name, description, accent } = req.body;
    const result = await guildService.createGuild({
      ownerId: req.user.userId,
      name,
      description,
      accent,
    });
    return res.status(HTTP_STATUS.CREATED).json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/guilds/join. */
export const joinGuild = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const result = await guildService.joinGuildByInvite({
      userId: req.user.userId,
      inviteCode: req.body.inviteCode,
      io,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/guilds/:guildId/channels. */
export const getGuildChannels = async (req, res, next) => {
  try {
    const channels = await guildService.getGuildChannels({
      guildId: req.params.guildId,
      userId: req.user.userId,
    });
    return res.json({ success: true, channels });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/guilds/:guildId/channels. */
export const createChannel = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const channel = await guildService.createGuildChannel({
      guildId: req.params.guildId,
      userId: req.user.userId,
      ...req.body,
      io,
    });
    return res.status(HTTP_STATUS.CREATED).json({ success: true, channel });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/guilds/:guildId/members. */
export const getGuildMembers = async (req, res, next) => {
  try {
    const members = await guildService.getGuildMembers({
      guildId: req.params.guildId,
      userId: req.user.userId,
    });
    return res.json({ success: true, members });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/guilds/channels/:channelId/messages. */
export const getChannelMessages = async (req, res, next) => {
  try {
    const { limit } = req.query;
    const messages = await guildService.getChannelMessages({
      channelId: req.params.channelId,
      userId: req.user.userId,
      limit: Number(limit) || 50,
    });
    return res.json({ success: true, messages });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/guilds/channels/:channelId/sync. */
export const syncChannelMessages = async (req, res, next) => {
  try {
    const { afterSeq, limit } = /** @type {any} */ (req).validatedQuery || req.query;
    const result = await guildService.syncChannelMessages({
      channelId: req.params.channelId,
      userId: req.user.userId,
      afterSeq,
      limit,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/guilds/channels/:channelId/messages. */
export const sendChannelMessage = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const message = await guildService.sendChannelMessage({
      channelId: req.params.channelId,
      senderId: req.user.userId,
      ...req.body,
      io,
    });
    return res.status(HTTP_STATUS.CREATED).json({ success: true, message });
  } catch (error) {
    next(error);
  }
};
