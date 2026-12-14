// Social Forum & Thread Feed HTTP Controller (Thin adapter delegating to forum.service.js)

import { HTTP_STATUS } from "../../config/constants.js";
import * as forumService from "./forum.service.js";

/** Handles GET /api/forum/channels/:channelId/posts. */
export const listPosts = async (req, res, next) => {
  try {
    const { sort, tag, limit, offset } =
      /** @type {any} */ (req).validatedQuery || req.query;
    const result = await forumService.listForumPosts({
      channelId: req.params.channelId,
      userId: req.user.userId,
      sort,
      tag,
      limit,
      offset,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/forum/channels/:channelId/posts. */
export const createPost = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const post = await forumService.createForumPost({
      channelId: req.params.channelId,
      authorId: req.user.userId,
      ...req.body,
      io,
    });
    return res.status(HTTP_STATUS.CREATED).json({ success: true, post });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/forum/posts/:postId. */
export const getPostDetail = async (req, res, next) => {
  try {
    const result = await forumService.getForumPostDetail({
      postId: req.params.postId,
      userId: req.user.userId,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/forum/posts/:postId/upvote. */
export const toggleUpvote = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const result = await forumService.toggleForumUpvote({
      postId: req.params.postId,
      userId: req.user.userId,
      io,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/forum/posts/:postId/comments. */
export const createComment = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const comment = await forumService.addForumComment({
      postId: req.params.postId,
      authorId: req.user.userId,
      content: req.body.content,
      io,
    });
    return res.status(HTTP_STATUS.CREATED).json({ success: true, comment });
  } catch (error) {
    next(error);
  }
};

/** Handles PUT /api/forum/posts/:postId/pin. */
export const togglePin = async (req, res, next) => {
  try {
    const result = await forumService.togglePinForumPost({
      postId: req.params.postId,
      userId: req.user.userId,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};
