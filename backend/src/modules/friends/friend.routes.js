// Friends Router

import express from "express";
import {
  getPendingRequests,
  getMutualFriends,
  getSuggestedFriends,
  removeFriend,
} from "./friend.controller.js";
import { authMiddleware } from "../../shared/middleware/authMiddleware.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/requests/pending", getPendingRequests);
router.get("/mutual/:userId", getMutualFriends);
router.get("/suggestions", getSuggestedFriends);
router.delete("/:userId", removeFriend);

export default router;
