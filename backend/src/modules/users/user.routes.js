// Users Router

import express from "express";
import {
  getProfile,
  updateProfile,
  searchUsers,
  getFriends,
  sendFriendRequest,
  respondToFriendRequest,
  blockUser,
  unblockUser,
} from "./user.controller.js";
import { authMiddleware } from "../../shared/middleware/authMiddleware.js";
import {
  validateRespondFriendRequest,
  validateSearchUsers,
  validateUpdateProfile,
} from "../../shared/middleware/validator.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/profile", getProfile);
router.put("/profile", validateUpdateProfile, updateProfile);

router.get("/search", validateSearchUsers, searchUsers);
router.get("/friends", getFriends);

router.post("/friend-request/:userId", sendFriendRequest);
router.put(
  "/friend-request/:requestId",
  validateRespondFriendRequest,
  respondToFriendRequest
);

router.post("/block/:userId", blockUser);
router.delete("/block/:userId", unblockUser);

export default router;
