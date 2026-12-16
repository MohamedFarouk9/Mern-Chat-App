// Real-Time Media Domain Service (WebRTC + LiveKit SFU)
// Evaluates Bitfield RBAC / Stage speaker promotion grants, mints scoped LiveKit room JWTs,
// coordinates Stage "Raise Hand" queues, and synchronizes LiveKit webhook events to Socket.IO.

import mongoose from "mongoose";
import User from "../users/user.model.js";
import Conversation from "../messaging/conversation.model.js";
import Guild from "../guilds/guild.model.js";
import Channel from "../guilds/channel.model.js";
import {
  assertPermission,
  computeEffectivePermissions,
  hasPermission,
  PERMISSIONS,
} from "../guilds/permissions.js";
import { HTTP_STATUS, SOCKET_EVENTS } from "../../config/constants.js";
import { AppError } from "../../shared/middleware/errorHandler.js";
import { emitToUser } from "../../gateway/socketGateway.js";
import { mintLiveKitRoomToken, verifyLiveKitWebhook } from "./livekitAuth.js";
import {
  clearRoom,
  getRoomSnapshot,
  incrementTokensMinted,
  incrementWebhooksProcessed,
  isPromotedSpeaker,
  joinRoomParticipant,
  leaveRoomParticipant,
  promoteStageSpeaker,
  setHandRaised,
  setParticipantScreenShare,
} from "./mediaRoomState.js";

/**
 * Formats deterministic LiveKit room names (`guild:<gid>:channel:<cid>` or `dm:<convId>`).
 *
 * @param {{ guildId?: string, channelId?: string, conversationId?: string }} params
 * @returns {string}
 */
export function buildLiveKitRoomName({ guildId, channelId, conversationId }) {
  if (conversationId) return `dm:${conversationId}`;
  return `guild:${guildId}:channel:${channelId}`;
}

/**
 * Extracts channel ID if `roomName` follows `guild:<guildId>:channel:<channelId>`.
 *
 * @param {string} roomName
 * @returns {string | null}
 */
function parseChannelIdFromRoom(roomName) {
  const match = /^guild:[^:]+:channel:([^:]+)$/.exec(String(roomName || ""));
  return match ? match[1] : null;
}

/**
 * Broadcasts live room roster/hands snapshot to connected participants & room listeners.
 *
 * @param {import("socket.io").Server | null} io
 * @param {string} roomName
 * @param {Record<string, any>} snapshot
 * @returns {void}
 */
function broadcastRoomSnapshot(io, roomName, snapshot) {
  if (!io) return;
  const channelId = parseChannelIdFromRoom(roomName);
  if (channelId) {
    io.to(`channel:${channelId}`).emit(SOCKET_EVENTS.MEDIA_ROSTER_UPDATED, snapshot);
  }
  snapshot.participants?.forEach((p) => {
    emitToUser(io, p.userId, SOCKET_EVENTS.MEDIA_ROSTER_UPDATED, snapshot);
  });
}

/**
 * Computes RBAC-backed capabilities and mints a LiveKit SFU room JWT for either
 * a Discord Guild Voice/Stage channel or a 1-on-1 Direct Call.
 *
 * @param {{ userId: string, scope: "channel" | "dm", channelId?: string, conversationId?: string, mode?: "voice" | "video" | "stage", io?: import("socket.io").Server | null }} params
 * @returns {Promise<{ token: string, livekitUrl: string, roomName: string, expiresAt: string, role: "speaker" | "audience", capabilities: { canPublish: boolean, canSubscribe: boolean, canStream: boolean, canPublishSources: string[] }, roster: any }>}
 */
export const issueMediaToken = async ({
  userId,
  scope,
  channelId,
  conversationId,
  mode = "voice",
  io = null,
}) => {
  const user = await User.findById(userId)
    .select("username firstName lastName profileImage blockedUsers isActive")
    .lean();

  if (!user || !user.isActive) {
    throw new AppError("User not found or inactive", HTTP_STATUS.NOT_FOUND);
  }

  const displayName = `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.username;

  if (scope === "channel") {
    const channel = await Channel.findById(channelId);
    if (!channel) {
      throw new AppError("Channel not found", HTTP_STATUS.NOT_FOUND);
    }

    if (channel.type !== "voice" && channel.type !== "stage") {
      throw new AppError(
        "Media SFU tokens can only be issued for voice or stage channels",
        HTTP_STATUS.BAD_REQUEST
      );
    }

    const guild = await Guild.findById(channel.guildId).lean();
    if (!guild) {
      throw new AppError("Guild not found", HTTP_STATUS.NOT_FOUND);
    }

    const member = guild.members.find(
      (m) => m.userId.toString() === userId.toString()
    );
    if (!member) {
      throw new AppError("You are not a member of this guild", HTTP_STATUS.FORBIDDEN);
    }

    const isOwner = guild.ownerId.toString() === userId.toString();
    const mask = computeEffectivePermissions({
      isOwner,
      memberRoleKeys: member.roles,
      guildRoles: guild.roles,
      channelOverwrites: channel.permissionOverwrites || [],
    });

    assertPermission(mask, PERMISSIONS.VIEW_CHANNEL, "VIEW_CHANNEL");

    const roomName = buildLiveKitRoomName({
      guildId: guild._id.toString(),
      channelId: channel._id.toString(),
    });

    const isModerator = hasPermission(mask, PERMISSIONS.MANAGE_CHANNELS);
    const hasPromotedGrant =
      channel.type === "stage" ? await isPromotedSpeaker(roomName, userId) : false;

    const canSpeak =
      channel.type === "voice"
        ? hasPermission(mask, PERMISSIONS.SPEAK)
        : isModerator || hasPromotedGrant;

    const canStream = canSpeak && hasPermission(mask, PERMISSIONS.STREAM);
    const role = canSpeak ? "speaker" : "audience";

    const canPublishSources = canSpeak
      ? canStream
        ? ["microphone", "camera", "screen_share", "screen_share_audio"]
        : ["microphone"]
      : [];

    const tokenData = mintLiveKitRoomToken({
      identity: userId,
      name: displayName,
      roomName,
      canPublish: canSpeak,
      canSubscribe: true,
      canPublishData: true,
      canPublishSources,
      metadata: {
        username: user.username,
        role,
        channelId: channel._id.toString(),
      },
    });

    incrementTokensMinted();
    await joinRoomParticipant(roomName, {
      userId,
      name: displayName,
      handle: user.username,
      role,
    });

    const roster = await getRoomSnapshot(roomName);
    await Channel.findByIdAndUpdate(channel._id, {
      participants: roster.participants.map((p) => p.name),
    });
    broadcastRoomSnapshot(io, roomName, roster);

    return {
      ...tokenData,
      role,
      capabilities: {
        canPublish: canSpeak,
        canSubscribe: true,
        canStream,
        canPublishSources,
      },
      roster,
    };
  }

  // Direct Message (1-on-1 Voice / Video / Screen Share Call)
  const conversation = await Conversation.findById(conversationId).lean();
  if (
    !conversation ||
    !conversation.participants.some((p) => p.toString() === userId.toString())
  ) {
    throw new AppError("Conversation not found", HTTP_STATUS.NOT_FOUND);
  }

  const otherParticipantId = conversation.participants
    .find((p) => p.toString() !== userId.toString())
    ?.toString();

  if (otherParticipantId) {
    const otherUser = await User.findById(otherParticipantId)
      .select("blockedUsers")
      .lean();
    const blockedByMe = user.blockedUsers?.some(
      (id) => id.toString() === otherParticipantId
    );
    const blockedByOther = otherUser?.blockedUsers?.some(
      (id) => id.toString() === userId.toString()
    );
    if (blockedByMe || blockedByOther) {
      throw new AppError(
        "Calls are blocked between these users",
        HTTP_STATUS.FORBIDDEN
      );
    }
  }

  const roomName = buildLiveKitRoomName({ conversationId: conversation._id.toString() });
  const canPublishSources = ["microphone", "camera", "screen_share", "screen_share_audio"];

  const tokenData = mintLiveKitRoomToken({
    identity: userId,
    name: displayName,
    roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canPublishSources,
    metadata: { username: user.username, role: "speaker", mode },
  });

  incrementTokensMinted();
  await joinRoomParticipant(roomName, {
    userId,
    name: displayName,
    handle: user.username,
    role: "speaker",
  });

  const roster = await getRoomSnapshot(roomName);
  if (io && otherParticipantId) {
    emitToUser(io, otherParticipantId, SOCKET_EVENTS.MEDIA_CALL_INVITE, {
      roomName,
      conversationId: conversation._id.toString(),
      mode,
      caller: {
        _id: userId,
        name: displayName,
        username: user.username,
      },
    });
  }

  return {
    ...tokenData,
    role: "speaker",
    capabilities: {
      canPublish: true,
      canSubscribe: true,
      canStream: true,
      canPublishSources,
    },
    roster,
  };
};

/**
 * Allows a Stage audience member to raise or lower their hand.
 *
 * @param {{ channelId: string, userId: string, raised: boolean, io?: import("socket.io").Server | null }} params
 * @returns {Promise<{ roomName: string, raisedHands: string[], roster: any }>}
 */
export const toggleStageHand = async ({ channelId, userId, raised, io = null }) => {
  const channel = await Channel.findById(channelId).lean();
  if (!channel) {
    throw new AppError("Channel not found", HTTP_STATUS.NOT_FOUND);
  }

  const roomName = buildLiveKitRoomName({
    guildId: channel.guildId.toString(),
    channelId: channel._id.toString(),
  });

  const raisedHands = await setHandRaised(roomName, userId, Boolean(raised));
  const roster = await getRoomSnapshot(roomName);

  if (io) {
    io.to(`channel:${channelId}`).emit(SOCKET_EVENTS.MEDIA_STAGE_HAND_RAISED, {
      channelId,
      roomName,
      userId,
      raised: Boolean(raised),
      raisedHands,
    });
  }

  return { roomName, raisedHands, roster };
};

/**
 * Promotes or demotes a Stage viewer to Speaker after verifying `MANAGE_CHANNELS` permission.
 *
 * @param {{ channelId: string, actorId: string, targetUserId: string, promoted?: boolean, io?: import("socket.io").Server | null }} params
 * @returns {Promise<{ roomName: string, promotedSpeakers: string[], roster: any }>}
 */
export const promoteSpeaker = async ({
  channelId,
  actorId,
  targetUserId,
  promoted = true,
  io = null,
}) => {
  const channel = await Channel.findById(channelId).lean();
  if (!channel) {
    throw new AppError("Channel not found", HTTP_STATUS.NOT_FOUND);
  }

  const guild = await Guild.findById(channel.guildId).lean();
  if (!guild) {
    throw new AppError("Guild not found", HTTP_STATUS.NOT_FOUND);
  }

  const actorMember = guild.members.find(
    (m) => m.userId.toString() === actorId.toString()
  );
  if (!actorMember) {
    throw new AppError("Guild membership required", HTTP_STATUS.FORBIDDEN);
  }

  const mask = computeEffectivePermissions({
    isOwner: guild.ownerId.toString() === actorId.toString(),
    memberRoleKeys: actorMember.roles,
    guildRoles: guild.roles,
    channelOverwrites: channel.permissionOverwrites || [],
  });
  assertPermission(mask, PERMISSIONS.MANAGE_CHANNELS, "MANAGE_CHANNELS");

  const roomName = buildLiveKitRoomName({
    guildId: guild._id.toString(),
    channelId: channel._id.toString(),
  });

  const { promotedSpeakers } = await promoteStageSpeaker(
    roomName,
    targetUserId,
    Boolean(promoted)
  );
  const roster = await getRoomSnapshot(roomName);

  if (io) {
    const payload = {
      channelId,
      roomName,
      targetUserId,
      promoted: Boolean(promoted),
      promotedSpeakers,
      roster,
    };
    io.to(`channel:${channelId}`).emit(
      SOCKET_EVENTS.MEDIA_STAGE_SPEAKER_PROMOTED,
      payload
    );
    emitToUser(io, targetUserId, SOCKET_EVENTS.MEDIA_STAGE_SPEAKER_PROMOTED, payload);
  }

  return { roomName, promotedSpeakers, roster };
};

/**
 * Removes `userId` cleanly from a Voice/Stage/DM media room roster.
 *
 * @param {{ roomName: string, userId: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<any>}
 */
export const leaveMediaRoom = async ({ roomName, userId, io = null }) => {
  await leaveRoomParticipant(roomName, userId);
  const roster = await getRoomSnapshot(roomName);

  const channelId = parseChannelIdFromRoom(roomName);
  if (channelId && mongoose.connection.readyState === 1) {
    await Channel.findByIdAndUpdate(channelId, {
      participants: roster.participants.map((p) => p.name),
    }).catch(() => {});
  }

  broadcastRoomSnapshot(io, roomName, roster);
  return roster;
};

/**
 * Fetches live room roster & raised-hand state.
 *
 * @param {string} roomName
 * @returns {Promise<any>}
 */
export const getMediaRoomState = (roomName) => getRoomSnapshot(roomName);

/**
 * Verifies & applies LiveKit SFU webhook events (`participant_joined`, `participant_left`,
 * `track_published`, `track_unpublished`, `room_finished`) so MongoDB rosters and
 * connected Socket.IO clients stay consistent even when tabs close abruptly.
 *
 * @param {{ authHeader?: string, rawBody?: Buffer | string, body?: any, io?: import("socket.io").Server | null }} params
 * @returns {Promise<{ event: string, roomName: string, roster: any }>}
 */
export const handleLiveKitWebhook = async ({
  authHeader,
  rawBody,
  body,
  io = null,
}) => {
  const payload = verifyLiveKitWebhook({
    authHeader,
    rawBody: rawBody || JSON.stringify(body || {}),
  });

  incrementWebhooksProcessed();

  const event = payload.event || "unknown";
  const roomName = payload.room?.name || "";
  const participantIdentity = payload.participant?.identity;
  const participantName = payload.participant?.name || participantIdentity;
  const channelId = parseChannelIdFromRoom(roomName);

  if (event === "participant_joined" && roomName && participantIdentity) {
    let parsedMeta = {};
    try {
      parsedMeta = payload.participant?.metadata
        ? JSON.parse(payload.participant.metadata)
        : {};
    } catch {
      parsedMeta = {};
    }
    await joinRoomParticipant(roomName, {
      userId: participantIdentity,
      name: participantName,
      handle: parsedMeta.username || "",
      role: parsedMeta.role || "speaker",
    });
  } else if (event === "participant_left" && roomName && participantIdentity) {
    await leaveRoomParticipant(roomName, participantIdentity);
  } else if (
    (event === "track_published" || event === "track_unpublished") &&
    roomName &&
    participantIdentity
  ) {
    const isScreenTrack =
      payload.track?.source === "SCREEN_SHARE" ||
      payload.track?.source === 3;
    if (isScreenTrack) {
      const sharing = event === "track_published";
      await setParticipantScreenShare(roomName, participantIdentity, sharing);
      if (io && channelId) {
        io.to(`channel:${channelId}`).emit(
          SOCKET_EVENTS.MEDIA_SCREEN_SHARE_CHANGED,
          {
            channelId,
            roomName,
            userId: participantIdentity,
            isScreenSharing: sharing,
          }
        );
      }
    }
  } else if (event === "room_finished" && roomName) {
    await clearRoom(roomName);
  }

  const roster = roomName ? await getRoomSnapshot(roomName) : null;
  if (channelId && roster && mongoose.connection.readyState === 1) {
    await Channel.findByIdAndUpdate(channelId, {
      participants: roster.participants.map((p) => p.name),
    }).catch(() => {});
  }
  if (roomName && roster) {
    broadcastRoomSnapshot(io, roomName, roster);
  }

  return { event, roomName, roster };
};
