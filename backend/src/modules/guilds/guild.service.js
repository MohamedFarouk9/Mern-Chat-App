// Guilds, Channels & RBAC Domain Service
// Encapsulates server creation, atomic invite joins, bitfield permission resolution,
// Zero-Drop Delta Sync (`afterSeq`), `clientMessageId` idempotency, and 100ms room batching.

import Guild from "./guild.model.js";
import Channel from "./channel.model.js";
import ChannelMessage from "./channelMessage.model.js";
import {
  assertPermission,
  computeEffectivePermissions,
  describePermissions,
  hasPermission,
  PERMISSIONS,
} from "./permissions.js";
import { HTTP_STATUS, SOCKET_EVENTS } from "../../config/constants.js";
import { AppError } from "../../shared/middleware/errorHandler.js";
import {
  getIdempotentRecord,
  saveIdempotentRecord,
} from "../../infra/idempotency.js";
import { del as cacheDel } from "../../infra/cache.js";
import { roomCoalescer } from "../../gateway/backpressureEngine.js";
import * as presenceService from "../../gateway/presenceService.js";

/**
 * Generates an uppercase Guild abbreviation badge (e.g., "Distributed Lab" -> "DL").
 *
 * @param {string} name
 * @returns {string}
 */
function buildShortName(name) {
  const words = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return String(name || "PM").trim().slice(0, 2).toUpperCase();
}

/**
 * Generates an uppercase invite code slug from the server name plus a random hex suffix.
 *
 * @param {string} name
 * @returns {string}
 */
function generateInviteCode(name) {
  const prefix =
    String(name || "PULSE")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 6)
      .toUpperCase() || "PULSE";
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${suffix}`;
}

/**
 * Resolves guild + member entry for `userId` and throws 404/403 if inaccessible.
 *
 * @param {string} guildId
 * @param {string} userId
 * @returns {Promise<{ guild: any, member: any, isOwner: boolean }>}
 */
async function requireGuildMembership(guildId, userId) {
  const guild = await Guild.findById(guildId);
  if (!guild) {
    throw new AppError("Guild not found", HTTP_STATUS.NOT_FOUND);
  }

  const member = guild.members.find(
    (m) => m.userId.toString() === userId.toString()
  );
  if (!member) {
    throw new AppError("You are not a member of this guild", HTTP_STATUS.FORBIDDEN);
  }

  return {
    guild,
    member,
    isOwner: guild.ownerId.toString() === userId.toString(),
  };
}

/**
 * Lists all guilds the authenticated user belongs to, along with their effective guild-level permissions.
 *
 * @param {string} userId - Authenticated MongoDB user ID.
 * @returns {Promise<Array<Record<string, any>>>}
 */
export const getUserGuilds = async (userId) => {
  const guilds = await Guild.find({ "members.userId": userId })
    .sort({ createdAt: 1 })
    .lean();

  return guilds.map((g) => {
    const member = g.members.find((m) => m.userId.toString() === userId.toString());
    const mask = computeEffectivePermissions({
      isOwner: g.ownerId.toString() === userId.toString(),
      memberRoleKeys: member?.roles || [],
      guildRoles: g.roles || [],
    });

    return {
      _id: g._id,
      name: g.name,
      shortName: g.shortName,
      description: g.description,
      accent: g.accent,
      inviteCode: g.inviteCode,
      memberCount: g.memberCount,
      ownerId: g.ownerId,
      effectivePermissions: describePermissions(mask),
      createdAt: g.createdAt,
    };
  });
};

/**
 * Creates a new Discord-style Guild Server owned by `ownerId` and seeds 4 starter channels
 * (`general` text, `architecture-forum` forum, `Lounge Voice` voice, and `Live Stage` stage).
 *
 * @param {{ ownerId: string, name: string, description?: string, accent?: string }} params
 * @returns {Promise<{ guild: Record<string, any>, channels: Array<Record<string, any>> }>}
 */
export const createGuild = async ({ ownerId, name, description = "", accent }) => {
  const cleanName = String(name || "").trim();
  const guild = await Guild.create({
    name: cleanName,
    shortName: buildShortName(cleanName),
    description: description.trim() || "Enterprise community workspace.",
    ...(accent ? { accent } : {}),
    ownerId,
    inviteCode: generateInviteCode(cleanName),
    members: [{ userId: ownerId, roles: ["everyone", "admin"] }],
    memberCount: 1,
  });

  const starterChannels = await Channel.insertMany([
    {
      guildId: guild._id,
      name: "general",
      type: "text",
      topic: `General chat inside ${guild.name}`,
      position: 0,
    },
    {
      guildId: guild._id,
      name: "architecture-forum",
      type: "forum",
      topic: "Design docs, RFPs, and load-test notes",
      position: 1,
    },
    {
      guildId: guild._id,
      name: "Lounge Voice",
      type: "voice",
      topic: "Low-latency WebRTC voice room",
      position: 2,
    },
    {
      guildId: guild._id,
      name: "Live Stage",
      type: "stage",
      topic: "1080p60 screen share and community stage",
      position: 3,
    },
  ]);

  return {
    guild: {
      _id: guild._id,
      name: guild.name,
      shortName: guild.shortName,
      description: guild.description,
      accent: guild.accent,
      inviteCode: guild.inviteCode,
      memberCount: guild.memberCount,
      ownerId: guild.ownerId,
      effectivePermissions: describePermissions(
        computeEffectivePermissions({ isOwner: true })
      ),
    },
    channels: starterChannels.map((c) => c.toObject()),
  };
};

/**
 * Atomically joins `userId` into a guild identified by `inviteCode` without duplicating membership.
 *
 * @param {{ userId: string, inviteCode: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<{ guild: Record<string, any>, channels: Array<Record<string, any>>, alreadyMember: boolean }>}
 */
export const joinGuildByInvite = async ({ userId, inviteCode, io = null }) => {
  const normalizedCode = String(inviteCode || "").trim().toUpperCase();
  const target = await Guild.findOne({ inviteCode: normalizedCode });

  if (!target) {
    throw new AppError("Invalid or expired guild invite code", HTTP_STATUS.NOT_FOUND);
  }

  // Atomic check-and-insert avoids duplicate membership even under concurrent clicks
  const updated = await Guild.findOneAndUpdate(
    { _id: target._id, "members.userId": { $ne: userId } },
    {
      $push: { members: { userId, roles: ["everyone"] } },
      $inc: { memberCount: 1 },
    },
    { new: true }
  );

  const alreadyMember = !updated;
  const finalGuild = updated || target;
  const channels = await getGuildChannels({ guildId: finalGuild._id, userId });

  if (!alreadyMember && io) {
    finalGuild.members.forEach((m) => {
      io.to(`user:${m.userId.toString()}`).emit(SOCKET_EVENTS.GUILD_MEMBER_JOINED, {
        guildId: finalGuild._id,
        userId,
        memberCount: finalGuild.memberCount,
      });
    });
  }

  return {
    alreadyMember,
    guild: {
      _id: finalGuild._id,
      name: finalGuild.name,
      shortName: finalGuild.shortName,
      description: finalGuild.description,
      accent: finalGuild.accent,
      inviteCode: finalGuild.inviteCode,
      memberCount: finalGuild.memberCount,
      ownerId: finalGuild.ownerId,
    },
    channels,
  };
};

/**
 * Lists all channels inside `guildId` filtered strictly by the caller's `VIEW_CHANNEL` RBAC mask.
 *
 * @param {{ guildId: string, userId: string }} params
 * @returns {Promise<Array<Record<string, any>>>}
 */
export const getGuildChannels = async ({ guildId, userId }) => {
  const { guild, member, isOwner } = await requireGuildMembership(guildId, userId);

  const channels = await Channel.find({ guildId })
    .sort({ position: 1, createdAt: 1 })
    .lean();

  return channels.filter((ch) => {
    const mask = computeEffectivePermissions({
      isOwner,
      memberRoleKeys: member.roles,
      guildRoles: guild.roles,
      channelOverwrites: ch.permissionOverwrites || [],
    });
    return hasPermission(mask, PERMISSIONS.VIEW_CHANNEL);
  });
};

/**
 * Creates a new channel inside `guildId` after enforcing `PERMISSIONS.MANAGE_CHANNELS`.
 *
 * @param {{ guildId: string, userId: string, name: string, type?: string, topic?: string, permissionOverwrites?: Array<any>, io?: import("socket.io").Server | null }} params
 * @returns {Promise<Record<string, any>>}
 */
export const createGuildChannel = async ({
  guildId,
  userId,
  name,
  type = "text",
  topic = "",
  permissionOverwrites = [],
  io = null,
}) => {
  const { guild, member, isOwner } = await requireGuildMembership(guildId, userId);
  const mask = computeEffectivePermissions({
    isOwner,
    memberRoleKeys: member.roles,
    guildRoles: guild.roles,
  });
  assertPermission(mask, PERMISSIONS.MANAGE_CHANNELS, "MANAGE_CHANNELS");

  const normalizedName =
    type === "text" || type === "forum"
      ? name.trim().toLowerCase().replace(/\s+/g, "-")
      : name.trim();

  const existingCount = await Channel.countDocuments({ guildId });
  const channel = await Channel.create({
    guildId,
    name: normalizedName,
    type,
    topic: topic.trim() || `${type} channel`,
    position: existingCount,
    permissionOverwrites,
  });

  if (io) {
    guild.members.forEach((m) => {
      io.to(`user:${m.userId.toString()}`).emit(SOCKET_EVENTS.GUILD_CHANNEL_CREATED, {
        guildId,
        channel: channel.toObject(),
      });
    });
  }

  return channel.toObject();
};

/**
 * Returns the guild member roster enriched with role labels and live Redis/memory online status.
 *
 * @param {{ guildId: string, userId: string }} params
 * @returns {Promise<Array<{ _id: string, name: string, handle: string, role: string, status: string, profileImage: string | null }>>}
 */
export const getGuildMembers = async ({ guildId, userId }) => {
  await requireGuildMembership(guildId, userId);

  const guild = await Guild.findById(guildId)
    .populate("members.userId", "username firstName lastName profileImage")
    .lean();

  if (!guild) {
    throw new AppError("Guild not found", HTTP_STATUS.NOT_FOUND);
  }

  const memberIds = guild.members
    .map((m) => m.userId?._id?.toString())
    .filter(Boolean);
  const onlineList = await presenceService.filterOnlineUsers(memberIds);
  const onlineSet = new Set(onlineList);

  return guild.members
    .filter((m) => Boolean(m.userId))
    .map((m) => {
      const uid = m.userId._id.toString();
      const topRole =
        guild.ownerId.toString() === uid
          ? "Owner"
          : m.roles.includes("admin")
            ? "Admin"
            : m.roles.includes("moderator")
              ? "Moderator"
              : "Member";

      return {
        _id: uid,
        name: `${m.userId.firstName} ${m.userId.lastName}`.trim(),
        handle: m.userId.username,
        profileImage: m.userId.profileImage || null,
        role: topRole,
        status: onlineSet.has(uid) ? "online" : "offline",
      };
    });
};

/**
 * Verifies channel visibility (`VIEW_CHANNEL`) and returns effective permission mask for `userId`.
 *
 * @param {string} channelId
 * @param {string} userId
 * @returns {Promise<{ channel: any, guild: any, mask: bigint }>}
 */
async function authorizeChannelAccess(channelId, userId) {
  const channel = await Channel.findById(channelId);
  if (!channel) {
    throw new AppError("Channel not found", HTTP_STATUS.NOT_FOUND);
  }

  const { guild, member, isOwner } = await requireGuildMembership(
    channel.guildId.toString(),
    userId
  );

  const mask = computeEffectivePermissions({
    isOwner,
    memberRoleKeys: member.roles,
    guildRoles: guild.roles,
    channelOverwrites: channel.permissionOverwrites || [],
  });

  assertPermission(mask, PERMISSIONS.VIEW_CHANNEL, "VIEW_CHANNEL");
  return { channel, guild, mask };
}

/**
 * Fetches paginated history for a guild channel ordered chronologically.
 *
 * @param {{ channelId: string, userId: string, limit?: number }} params
 * @returns {Promise<Array<Record<string, any>>>}
 */
export const getChannelMessages = async ({ channelId, userId, limit = 50 }) => {
  await authorizeChannelAccess(channelId, userId);

  const safeLimit = Math.min(Math.max(parseInt(String(limit), 10) || 50, 1), 100);
  const docs = await ChannelMessage.find({ channelId })
    .populate("senderId", "username firstName lastName profileImage")
    .sort({ seq: -1 })
    .limit(safeLimit)
    .lean();

  return docs.reverse().map((m) => ({
    ...m,
    senderName: m.senderId
      ? `${m.senderId.firstName} ${m.senderId.lastName}`.trim()
      : "Member",
    senderHandle: m.senderId?.username || "member",
  }));
};

/**
 * Returns missed guild channel messages strictly greater than `afterSeq` (Zero-Drop Delta Sync).
 *
 * @param {{ channelId: string, userId: string, afterSeq?: number | string, limit?: number | string }} params
 * @returns {Promise<{ channelId: string, afterSeq: number, latestSeq: number, hasMore: boolean, messages: Array<Record<string, any>> }>}
 */
export const syncChannelMessages = async ({
  channelId,
  userId,
  afterSeq = 0,
  limit = 100,
}) => {
  const { channel } = await authorizeChannelAccess(channelId, userId);
  const safeAfterSeq = Math.max(0, parseInt(String(afterSeq), 10) || 0);
  const safeLimit = Math.min(Math.max(parseInt(String(limit), 10) || 100, 1), 200);

  const docs = await ChannelMessage.find({
    channelId,
    seq: { $gt: safeAfterSeq },
  })
    .populate("senderId", "username firstName lastName profileImage")
    .sort({ seq: 1 })
    .limit(safeLimit + 1)
    .lean();

  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const messages = pageDocs.map((m) => ({
    ...m,
    senderName: m.senderId
      ? `${m.senderId.firstName} ${m.senderId.lastName}`.trim()
      : "Member",
    senderHandle: m.senderId?.username || "member",
  }));

  const latestSeq =
    messages.length > 0
      ? messages[messages.length - 1].seq
      : channel.lastSeq || safeAfterSeq;

  return {
    channelId,
    afterSeq: safeAfterSeq,
    latestSeq,
    hasMore,
    messages,
  };
};

/**
 * Sends a guild channel message enforcing `SEND_MESSAGES` RBAC, `clientMessageId` idempotency,
 * atomic per-channel `lastSeq` allocation, and 100ms hot-room frame coalescing via `roomCoalescer`.
 *
 * @param {{ channelId: string, senderId: string, content: string, clientMessageId?: string | null, replyTo?: string | null, io?: import("socket.io").Server | null }} params
 * @returns {Promise<Record<string, any>>}
 */
export const sendChannelMessage = async ({
  channelId,
  senderId,
  content,
  clientMessageId = null,
  replyTo = null,
  io = null,
}) => {
  const { channel, guild, mask } = await authorizeChannelAccess(channelId, senderId);
  assertPermission(mask, PERMISSIONS.SEND_MESSAGES, "SEND_MESSAGES");

  if (clientMessageId) {
    const cached = await getIdempotentRecord("channel", senderId, clientMessageId);
    if (cached) {
      return { ...cached, deduplicated: true };
    }

    const existing = await ChannelMessage.findOne({ senderId, clientMessageId })
      .populate("senderId", "username firstName lastName profileImage")
      .lean();
    if (existing) {
      const dto = {
        ...existing,
        senderName: existing.senderId
          ? `${existing.senderId.firstName} ${existing.senderId.lastName}`.trim()
          : "Member",
        senderHandle: existing.senderId?.username || "member",
      };
      await saveIdempotentRecord("channel", senderId, clientMessageId, dto);
      return { ...dto, deduplicated: true };
    }
  }

  const bumpedChannel = await Channel.findByIdAndUpdate(
    channel._id,
    { $inc: { lastSeq: 1 } },
    { new: true }
  );
  const nextSeq = bumpedChannel?.lastSeq || 1;

  let msg;
  try {
    msg = await ChannelMessage.create({
      guildId: guild._id,
      channelId: channel._id,
      senderId,
      seq: nextSeq,
      clientMessageId: clientMessageId || undefined,
      content,
      replyTo: replyTo || null,
    });
  } catch (err) {
    if (err?.code === 11000 && clientMessageId) {
      const winner = await ChannelMessage.findOne({ senderId, clientMessageId })
        .populate("senderId", "username firstName lastName profileImage")
        .lean();
      if (winner) {
        return { ...winner, deduplicated: true };
      }
    }
    throw err;
  }

  await msg.populate("senderId", "username firstName lastName profileImage");
  const obj = msg.toObject();
  const payload = {
    ...obj,
    senderName: obj.senderId
      ? `${obj.senderId.firstName} ${obj.senderId.lastName}`.trim()
      : "Member",
    senderHandle: obj.senderId?.username || "member",
  };

  if (clientMessageId) {
    await saveIdempotentRecord("channel", senderId, clientMessageId, payload);
  }

  if (io) {
    roomCoalescer.enqueue({
      roomKey: `channel:${channel._id.toString()}`,
      item: payload,
      singleEvent: SOCKET_EVENTS.CHANNEL_MESSAGE,
      batchEvent: SOCKET_EVENTS.CHANNEL_MESSAGE_BATCH,
    });
  }

  await cacheDel(`guild:${guild._id.toString()}:channels`).catch(() => {});

  return payload;
};
