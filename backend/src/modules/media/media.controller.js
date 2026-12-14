// Real-Time Media HTTP Controller (Thin adapter delegating to media.service.js)

import * as mediaService from "./media.service.js";

/** Handles POST /api/media/token. */
export const issueToken = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const result = await mediaService.issueMediaToken({
      userId: req.user.userId,
      ...req.body,
      io,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/media/rooms/:roomName. */
export const getRoomState = async (req, res, next) => {
  try {
    const roster = await mediaService.getMediaRoomState(req.params.roomName);
    return res.json({ success: true, roster });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/media/rooms/:channelId/hand. */
export const toggleStageHand = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const result = await mediaService.toggleStageHand({
      channelId: req.params.channelId,
      userId: req.user.userId,
      raised: req.body.raised,
      io,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/media/rooms/:channelId/promote. */
export const promoteSpeaker = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const result = await mediaService.promoteSpeaker({
      channelId: req.params.channelId,
      actorId: req.user.userId,
      targetUserId: req.body.targetUserId,
      promoted: req.body.promoted,
      io,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/media/leave. */
export const leaveRoom = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const roster = await mediaService.leaveMediaRoom({
      roomName: req.body.roomName,
      userId: req.user.userId,
      io,
    });
    return res.json({ success: true, roster });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles POST /api/media/webhook (LiveKit SFU signed webhook).
 * Intentionally unauthenticated by user JWT; verified via LiveKit HS256 + SHA-256 signature.
 */
export const receiveWebhook = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const result = await mediaService.handleLiveKitWebhook({
      authHeader: req.headers.authorization,
      rawBody: /** @type {any} */ (req).rawBody,
      body: req.body,
      io,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};
