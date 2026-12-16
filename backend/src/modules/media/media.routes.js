// Real-Time Media & LiveKit SFU Router

import express from "express";
import { authMiddleware } from "../../shared/middleware/authMiddleware.js";
import {
  validateIssueMediaToken,
  validateLeaveMediaRoom,
  validatePromoteSpeaker,
  validateStageHand,
} from "../../shared/middleware/validator.js";
import {
  getRoomState,
  issueToken,
  leaveRoom,
  promoteSpeaker,
  receiveWebhook,
  toggleStageHand,
} from "./media.controller.js";

const router = express.Router();

// LiveKit server-to-server webhook verified via HS256 + SHA-256 raw-body digest
router.post("/webhook", receiveWebhook);

// User-authenticated WebRTC / LiveKit endpoints
router.use(authMiddleware);

router.post("/token", validateIssueMediaToken, issueToken);
router.post("/leave", validateLeaveMediaRoom, leaveRoom);
router.get("/rooms/:roomName", getRoomState);
router.post("/rooms/:channelId/hand", validateStageHand, toggleStageHand);
router.post("/rooms/:channelId/promote", validatePromoteSpeaker, promoteSpeaker);

export default router;
