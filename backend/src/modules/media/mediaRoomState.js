// Distributed Media Room State Manager (Redis + In-Memory Fallback)
// Synchronizes active Voice/Video/Stage rosters, Stage "Raise Hand" queues, promoted speakers,
// and active screen-share state across nodes with bounded 2-hour TTLs.

import { getRedisClient, isRedisReady } from "../../infra/redis.js";
import logger from "../../infra/logger.js";

const ROOM_TTL_SECONDS = 7200;

/** @type {Map<string, Map<string, any>>} */
const memRooms = new Map();
/** @type {Map<string, Set<string>>} */
const memHands = new Map();
/** @type {Map<string, Set<string>>} */
const memSpeakers = new Map();

const mediaMetrics = {
  tokensMinted: 0,
  webhooksProcessed: 0,
  handRaisesTotal: 0,
  promotionsTotal: 0,
};

const roomParticipantsKey = (roomName) => `media:room:${roomName}:participants`;
const roomHandsKey = (roomName) => `media:room:${roomName}:hands`;
const roomSpeakersKey = (roomName) => `media:room:${roomName}:speakers`;

export const incrementTokensMinted = () => {
  mediaMetrics.tokensMinted += 1;
};

export const incrementWebhooksProcessed = () => {
  mediaMetrics.webhooksProcessed += 1;
};

/**
 * Registers or updates a participant inside `roomName` roster.
 *
 * @param {string} roomName
 * @param {{ userId: string, name: string, handle?: string, role: "speaker" | "audience", isScreenSharing?: boolean, joinedAt?: string }} participant
 * @returns {Promise<Array<Record<string, any>>>} Updated participant roster.
 */
export const joinRoomParticipant = async (roomName, participant) => {
  const uid = String(participant.userId);
  const record = {
    userId: uid,
    name: participant.name || uid,
    handle: participant.handle || "",
    role: participant.role || "audience",
    isScreenSharing: Boolean(participant.isScreenSharing),
    joinedAt: participant.joinedAt || new Date().toISOString(),
  };

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const key = roomParticipantsKey(roomName);
      await redis?.hset(key, uid, JSON.stringify(record));
      await redis?.expire(key, ROOM_TTL_SECONDS);
    } catch (error) {
      logger.warn("Media Redis join error", { roomName, message: error.message });
    }
  }

  if (!memRooms.has(roomName)) {
    memRooms.set(roomName, new Map());
  }
  memRooms.get(roomName).set(uid, record);
  return getRoomParticipants(roomName);
};

/**
 * Removes `userId` from `roomName` roster and clears any pending raised hand.
 *
 * @param {string} roomName
 * @param {string} userId
 * @returns {Promise<Array<Record<string, any>>>} Updated participant roster.
 */
export const leaveRoomParticipant = async (roomName, userId) => {
  const uid = String(userId);

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      await redis?.hdel(roomParticipantsKey(roomName), uid);
      await redis?.srem(roomHandsKey(roomName), uid);
    } catch (error) {
      logger.warn("Media Redis leave error", { roomName, message: error.message });
    }
  }

  memRooms.get(roomName)?.delete(uid);
  memHands.get(roomName)?.delete(uid);
  if (memRooms.get(roomName)?.size === 0) {
    memRooms.delete(roomName);
  }

  return getRoomParticipants(roomName);
};

/**
 * Updates a participant's screen-sharing flag inside `roomName`.
 *
 * @param {string} roomName
 * @param {string} userId
 * @param {boolean} isScreenSharing
 * @returns {Promise<Array<Record<string, any>>>}
 */
export const setParticipantScreenShare = async (roomName, userId, isScreenSharing) => {
  const uid = String(userId);
  const current = await getRoomParticipants(roomName);
  const target = current.find((p) => p.userId === uid);
  if (target) {
    return joinRoomParticipant(roomName, { ...target, isScreenSharing });
  }
  return current;
};

/**
 * Lists all active participants inside `roomName`.
 *
 * @param {string} roomName
 * @returns {Promise<Array<Record<string, any>>>}
 */
export const getRoomParticipants = async (roomName) => {
  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const rawMap = await redis?.hgetall(roomParticipantsKey(roomName));
      if (rawMap && Object.keys(rawMap).length > 0) {
        return Object.values(rawMap).map((v) => JSON.parse(v));
      }
    } catch (error) {
      logger.warn("Media Redis read participants error", { roomName, message: error.message });
    }
  }

  const roomMap = memRooms.get(roomName);
  return roomMap ? Array.from(roomMap.values()) : [];
};

/**
 * Toggles a viewer's raised-hand state on a Go-Live Stage channel.
 *
 * @param {string} roomName
 * @param {string} userId
 * @param {boolean} raised
 * @returns {Promise<string[]>} Current array of raised-hand user IDs.
 */
export const setHandRaised = async (roomName, userId, raised) => {
  const uid = String(userId);
  if (raised) {
    mediaMetrics.handRaisesTotal += 1;
  }

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const key = roomHandsKey(roomName);
      if (raised) {
        await redis?.sadd(key, uid);
        await redis?.expire(key, ROOM_TTL_SECONDS);
      } else {
        await redis?.srem(key, uid);
      }
      return (await redis?.smembers(key)) || [];
    } catch (error) {
      logger.warn("Media Redis hand raise error", { roomName, message: error.message });
    }
  }

  if (!memHands.has(roomName)) {
    memHands.set(roomName, new Set());
  }
  const set = memHands.get(roomName);
  if (raised) {
    set.add(uid);
  } else {
    set.delete(uid);
  }
  return Array.from(set);
};

/**
 * Promotes or demotes a Stage audience member to/from Speaker status and clears their raised hand.
 *
 * @param {string} roomName
 * @param {string} targetUserId
 * @param {boolean} [promoted=true]
 * @returns {Promise<{ promotedSpeakers: string[], participants: Array<Record<string, any>> }>}
 */
export const promoteStageSpeaker = async (roomName, targetUserId, promoted = true) => {
  const uid = String(targetUserId);
  if (promoted) {
    mediaMetrics.promotionsTotal += 1;
  }

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const sKey = roomSpeakersKey(roomName);
      if (promoted) {
        await redis?.sadd(sKey, uid);
        await redis?.expire(sKey, ROOM_TTL_SECONDS);
        await redis?.srem(roomHandsKey(roomName), uid);
      } else {
        await redis?.srem(sKey, uid);
      }
    } catch (error) {
      logger.warn("Media Redis promote speaker error", { roomName, message: error.message });
    }
  }

  if (!memSpeakers.has(roomName)) {
    memSpeakers.set(roomName, new Set());
  }
  const speakers = memSpeakers.get(roomName);
  if (promoted) {
    speakers.add(uid);
    memHands.get(roomName)?.delete(uid);
  } else {
    speakers.delete(uid);
  }

  const participants = await getRoomParticipants(roomName);
  const existing = participants.find((p) => p.userId === uid);
  if (existing) {
    await joinRoomParticipant(roomName, {
      ...existing,
      role: promoted ? "speaker" : "audience",
    });
  }

  return {
    promotedSpeakers: await getPromotedSpeakers(roomName),
    participants: await getRoomParticipants(roomName),
  };
};

/**
 * Checks whether `userId` holds an active promoted speaker grant in `roomName`.
 *
 * @param {string} roomName
 * @param {string} userId
 * @returns {Promise<boolean>}
 */
export const isPromotedSpeaker = async (roomName, userId) => {
  const uid = String(userId);
  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const isMem = await redis?.sismember(roomSpeakersKey(roomName), uid);
      if (isMem === 1) return true;
    } catch {
      // Fall through cleanly
    }
  }
  return memSpeakers.get(roomName)?.has(uid) || false;
};

/**
 * Lists all promoted Stage speaker IDs in `roomName`.
 *
 * @param {string} roomName
 * @returns {Promise<string[]>}
 */
export const getPromotedSpeakers = async (roomName) => {
  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const members = await redis?.smembers(roomSpeakersKey(roomName));
      if (Array.isArray(members) && members.length > 0) {
        return members;
      }
    } catch {
      // Fall through cleanly
    }
  }
  return memSpeakers.get(roomName) ? Array.from(memSpeakers.get(roomName)) : [];
};

/**
 * Clears all ephemeral roster/hand/speaker keys when LiveKit reports `room_finished`.
 *
 * @param {string} roomName
 * @returns {Promise<void>}
 */
export const clearRoom = async (roomName) => {
  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      await redis?.del(
        roomParticipantsKey(roomName),
        roomHandsKey(roomName),
        roomSpeakersKey(roomName)
      );
    } catch {
      // Ignore Redis cleanup error
    }
  }
  memRooms.delete(roomName);
  memHands.delete(roomName);
  memSpeakers.delete(roomName);
};

/**
 * Returns full snapshot of a Voice/Stage room (`participants`, `raisedHands`, `promotedSpeakers`).
 *
 * @param {string} roomName
 * @returns {Promise<{ roomName: string, participants: Array<Record<string, any>>, raisedHands: string[], promotedSpeakers: string[] }>}
 */
export const getRoomSnapshot = async (roomName) => {
  const [participants, promotedSpeakers] = await Promise.all([
    getRoomParticipants(roomName),
    getPromotedSpeakers(roomName),
  ]);

  let raisedHands = [];
  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      raisedHands = (await redis?.smembers(roomHandsKey(roomName))) || [];
    } catch {
      raisedHands = memHands.get(roomName) ? Array.from(memHands.get(roomName)) : [];
    }
  } else {
    raisedHands = memHands.get(roomName) ? Array.from(memHands.get(roomName)) : [];
  }

  return {
    roomName,
    participants,
    raisedHands,
    promotedSpeakers,
  };
};

/**
 * Aggregates live SFU room/participant metrics for `/api/metrics` and Prometheus `/metrics`.
 *
 * @returns {Promise<{ activeRooms: number, activeParticipants: number, tokensMinted: number, webhooksProcessed: number, handRaisesTotal: number, promotionsTotal: number }>}
 */
export const getMediaMetrics = async () => {
  let activeRooms = memRooms.size;
  let activeParticipants = 0;
  for (const map of memRooms.values()) {
    activeParticipants += map.size;
  }

  return {
    activeRooms,
    activeParticipants,
    ...mediaMetrics,
  };
};

/**
 * Clears in-memory media state (for deterministic isolated unit tests).
 * @returns {void}
 */
export const resetMemoryMediaState = () => {
  memRooms.clear();
  memHands.clear();
  memSpeakers.clear();
  mediaMetrics.tokensMinted = 0;
  mediaMetrics.webhooksProcessed = 0;
  mediaMetrics.handRaisesTotal = 0;
  mediaMetrics.promotionsTotal = 0;
};
