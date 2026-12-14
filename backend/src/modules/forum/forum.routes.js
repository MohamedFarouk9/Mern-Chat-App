// Social Forum & Thread Feed Router

import express from "express";
import { authMiddleware } from "../../shared/middleware/authMiddleware.js";
import { messageLimiter } from "../../shared/middleware/rateLimiter.js";
import {
  validateCreateForumComment,
  validateCreateForumPost,
  validateListForumPostsQuery,
} from "../../shared/middleware/validator.js";
import {
  createComment,
  createPost,
  getPostDetail,
  listPosts,
  togglePin,
  toggleUpvote,
} from "./forum.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.get(
  "/channels/:channelId/posts",
  validateListForumPostsQuery,
  listPosts
);
router.post(
  "/channels/:channelId/posts",
  messageLimiter,
  validateCreateForumPost,
  createPost
);

router.get("/posts/:postId", getPostDetail);
router.post("/posts/:postId/upvote", toggleUpvote);
router.post(
  "/posts/:postId/comments",
  messageLimiter,
  validateCreateForumComment,
  createComment
);
router.put("/posts/:postId/pin", togglePin);

export default router;
