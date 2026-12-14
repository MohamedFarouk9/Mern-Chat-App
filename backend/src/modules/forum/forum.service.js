// Social Forum & Thread Feed Domain Service
// Combines Guild Bitfield RBAC enforcement with Redis ZSET Hybrid Ranking (`hot` vs `latest`),
// tag filtering, idempotent post creation, atomic upvote toggles, and Socket.IO broadcasts.

import Guild from "../guilds/guild.model.js";
import Channel from "../guilds/channel.model.js";
import ForumPost from "./forumPost.model.js";
import ForumComment from "./forumComment.model.js";
import {
  assertPermission,
  computeEffectivePermissions,
  PERMISSIONS,
} from "../guilds/permissions.js";
import { HTTP_STATUS, SOCKET_EVENTS } from "../../config/constants.js";
import { AppError } from "../../shared/middleware/errorHandler.js";
import {
  getRankedPostIds,
  incrementForumMetric,
  indexForumPost,
} from "./forumFeedCache.js";

/**
 * Normalizes tags into unique trimmed lowercase labels (max 5 tags).
 *
 * @param {string[]} [tags=[]]
 * @returns {string[]}
 */
function normalizeTags(tags = []) {
  const seen = new Set();
  for (const t of Array.isArray(tags) ? tags : []) {
    const clean = String(t || "").trim().toLowerCase().slice(0, 24);
    if (clean) seen.add(clean);
    if (seen.size >= 5) break;
  }
  return Array.from(seen);
}

/**
 * Formats a populated ForumPost document cleanly for HTTP & Socket responses.
 *
 * @param {Record<string, any>} post
 * @param {string | null} [viewerId=null]
 * @returns {Record<string, any>}
 */
function formatForumPost(post, viewerId = null) {
  const obj = post.toObject ? post.toObject() : { ...post };
  const upvotes = Array.isArray(obj.upvotes) ? obj.upvotes : [];
  return {
    ...obj,
    authorName: obj.authorId
      ? `${obj.authorId.firstName || ""} ${obj.authorId.lastName || ""}`.trim() ||
        obj.authorId.username
      : "Member",
    authorHandle: obj.authorId?.username || "member",
    authorAvatar: obj.authorId?.profileImage || null,
    hasUpvoted: viewerId
      ? upvotes.some((id) => id.toString() === viewerId.toString())
      : false,
  };
}

/**
 * Authorizes caller access to a Guild forum channel against Bitfield RBAC permissions.
 *
 * @param {string} channelId
 * @param {string} userId
 * @param {bigint} [requiredPerm=PERMISSIONS.VIEW_CHANNEL]
 * @returns {Promise<{ channel: any, guild: any, mask: bigint }>}
 */
async function authorizeForumChannel(
  channelId,
  userId,
  requiredPerm = PERMISSIONS.VIEW_CHANNEL
) {
  const channel = await Channel.findById(channelId).lean();
  if (!channel) {
    throw new AppError("Forum channel not found", HTTP_STATUS.NOT_FOUND);
  }

  const guild = await Guild.findById(channel.guildId).lean();
  if (!guild) {
    throw new AppError("Guild not found", HTTP_STATUS.NOT_FOUND);
  }

  const member = guild.members.find(
    (m) => m.userId.toString() === userId.toString()
  );
  if (!member) {
    throw new AppError("Guild membership required", HTTP_STATUS.FORBIDDEN);
  }

  const mask = computeEffectivePermissions({
    isOwner: guild.ownerId.toString() === userId.toString(),
    memberRoleKeys: member.roles,
    guildRoles: guild.roles,
    channelOverwrites: channel.permissionOverwrites || [],
  });

  assertPermission(mask, PERMISSIONS.VIEW_CHANNEL, "VIEW_CHANNEL");
  if (requiredPerm !== PERMISSIONS.VIEW_CHANNEL) {
    assertPermission(mask, requiredPerm, "FORUM_ACTION");
  }

  return { channel, guild, mask };
}

/**
 * Lists forum posts inside `channelId` ranked via Redis `ZSET` (`hot` or `latest`).
 * Falls back cleanly to MongoDB sort and backfills the ZSET index if cache is cold.
 *
 * @param {{ channelId: string, userId: string, sort?: "hot" | "latest", tag?: string, limit?: number, offset?: number }} params
 * @returns {Promise<{ posts: Array<Record<string, any>>, sort: string, total: number }>}
 */
export const listForumPosts = async ({
  channelId,
  userId,
  sort = "hot",
  tag = "",
  limit = 20,
  offset = 0,
}) => {
  await authorizeForumChannel(channelId, userId, PERMISSIONS.VIEW_CHANNEL);

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const safeOffset = Math.max(0, Number(offset) || 0);
  const normalizedTag = String(tag || "").trim().toLowerCase();

  // When unfiltered by tag, check Redis/memory ZSET cache first for O(log N) top ranking
  if (!normalizedTag) {
    const rankedIds = await getRankedPostIds({
      channelId,
      sort,
      offset: safeOffset,
      limit: safeLimit,
    });

    if (rankedIds.length > 0) {
      const docs = await ForumPost.find({
        _id: { $in: rankedIds },
        isDeleted: false,
      })
        .populate("authorId", "username firstName lastName profileImage")
        .lean();

      const byId = new Map(docs.map((d) => [d._id.toString(), d]));
      const ordered = rankedIds
        .map((id) => byId.get(id))
        .filter(Boolean)
        .map((d) => formatForumPost(d, userId));

      if (ordered.length > 0) {
        ordered.sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
        return { posts: ordered, sort, total: ordered.length };
      }
    }
  }

  // Cold cache or tag filter: query MongoDB directly and warm ZSET index
  const filter = {
    channelId,
    isDeleted: false,
    ...(normalizedTag ? { tags: normalizedTag } : {}),
  };

  const sortOrder =
    sort === "latest"
      ? { isPinned: -1, createdAt: -1 }
      : { isPinned: -1, upvoteCount: -1, commentCount: -1, createdAt: -1 };

  const [docs, total] = await Promise.all([
    ForumPost.find(filter)
      .populate("authorId", "username firstName lastName profileImage")
      .sort(sortOrder)
      .skip(safeOffset)
      .limit(safeLimit)
      .lean(),
    ForumPost.countDocuments(filter),
  ]);

  if (!normalizedTag && docs.length > 0) {
    await Promise.all(
      docs.map((d) =>
        indexForumPost({
          channelId,
          postId: d._id.toString(),
          upvoteCount: d.upvoteCount,
          commentCount: d.commentCount,
          createdAt: d.createdAt,
        })
      )
    );
  }

  return {
    posts: docs.map((d) => formatForumPost(d, userId)),
    sort,
    total,
  };
};

/**
 * Creates a new forum thread post with `clientPostId` idempotency, indexes it in `ZSET`,
 * and emits `forum:post-created` to connected room clients.
 *
 * @param {{ channelId: string, authorId: string, title: string, content: string, tags?: string[], clientPostId?: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<Record<string, any>>}
 */
export const createForumPost = async ({
  channelId,
  authorId,
  title,
  content,
  tags = [],
  clientPostId = undefined,
  io = null,
}) => {
  const { channel } = await authorizeForumChannel(
    channelId,
    authorId,
    PERMISSIONS.SEND_MESSAGES
  );

  if (clientPostId) {
    const existing = await ForumPost.findOne({ authorId, clientPostId })
      .populate("authorId", "username firstName lastName profileImage")
      .lean();
    if (existing) {
      return { ...formatForumPost(existing, authorId), deduplicated: true };
    }
  }

  const post = await ForumPost.create({
    guildId: channel.guildId,
    channelId: channel._id,
    authorId,
    title: String(title).trim(),
    content: String(content).trim(),
    tags: normalizeTags(tags),
    ...(clientPostId ? { clientPostId } : {}),
  });

  await post.populate("authorId", "username firstName lastName profileImage");
  await indexForumPost({
    channelId: channel._id.toString(),
    postId: post._id.toString(),
    upvoteCount: 0,
    commentCount: 0,
    createdAt: post.createdAt,
  });

  incrementForumMetric("postsCreated");
  const dto = formatForumPost(post, authorId);

  if (io) {
    io.to(`channel:${channel._id.toString()}`).emit(
      SOCKET_EVENTS.FORUM_POST_CREATED,
      dto
    );
  }

  return dto;
};

/**
 * Fetches a single forum post along with its chronological thread comments.
 *
 * @param {{ postId: string, userId: string }} params
 * @returns {Promise<{ post: Record<string, any>, comments: Array<Record<string, any>> }>}
 */
export const getForumPostDetail = async ({ postId, userId }) => {
  const post = await ForumPost.findById(postId)
    .populate("authorId", "username firstName lastName profileImage")
    .lean();

  if (!post || post.isDeleted) {
    throw new AppError("Forum post not found", HTTP_STATUS.NOT_FOUND);
  }

  await authorizeForumChannel(post.channelId.toString(), userId, PERMISSIONS.VIEW_CHANNEL);

  const comments = await ForumComment.find({ postId, isDeleted: false })
    .populate("authorId", "username firstName lastName profileImage")
    .sort({ createdAt: 1 })
    .lean();

  return {
    post: formatForumPost(post, userId),
    comments: comments.map((c) => ({
      ...c,
      authorName: c.authorId
        ? `${c.authorId.firstName || ""} ${c.authorId.lastName || ""}`.trim() ||
          c.authorId.username
        : "Member",
      authorHandle: c.authorId?.username || "member",
    })),
  };
};

/**
 * Toggles the caller's upvote on `postId`, updates `ZSET` hot score immediately,
 * and broadcasts `forum:post-upvoted`.
 *
 * @param {{ postId: string, userId: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<{ postId: string, upvoteCount: number, hasUpvoted: boolean }>}
 */
export const toggleForumUpvote = async ({ postId, userId, io = null }) => {
  const post = await ForumPost.findById(postId);
  if (!post || post.isDeleted) {
    throw new AppError("Forum post not found", HTTP_STATUS.NOT_FOUND);
  }

  await authorizeForumChannel(
    post.channelId.toString(),
    userId,
    PERMISSIONS.ADD_REACTIONS
  );

  const uidStr = userId.toString();
  const alreadyUpvoted = post.upvotes.some((id) => id.toString() === uidStr);

  const updated = await ForumPost.findByIdAndUpdate(
    post._id,
    alreadyUpvoted
      ? { $pull: { upvotes: userId }, $inc: { upvoteCount: -1 } }
      : { $addToSet: { upvotes: userId }, $inc: { upvoteCount: 1 } },
    { new: true }
  ).lean();

  const upvoteCount = Math.max(0, updated?.upvoteCount || 0);
  await indexForumPost({
    channelId: post.channelId.toString(),
    postId: post._id.toString(),
    upvoteCount,
    commentCount: updated?.commentCount || 0,
    createdAt: post.createdAt,
  });

  incrementForumMetric("upvotesToggled");
  const payload = {
    postId: post._id.toString(),
    channelId: post.channelId.toString(),
    upvoteCount,
    hasUpvoted: !alreadyUpvoted,
  };

  if (io) {
    io.to(`channel:${post.channelId.toString()}`).emit(
      SOCKET_EVENTS.FORUM_POST_UPVOTED,
      payload
    );
  }

  return payload;
};

/**
 * Adds a reply comment to a forum thread post and bumps `commentCount` + `ZSET` hot score.
 *
 * @param {{ postId: string, authorId: string, content: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<Record<string, any>>}
 */
export const addForumComment = async ({ postId, authorId, content, io = null }) => {
  const post = await ForumPost.findById(postId);
  if (!post || post.isDeleted) {
    throw new AppError("Forum post not found", HTTP_STATUS.NOT_FOUND);
  }

  await authorizeForumChannel(
    post.channelId.toString(),
    authorId,
    PERMISSIONS.SEND_MESSAGES
  );

  const comment = await ForumComment.create({
    postId: post._id,
    channelId: post.channelId,
    authorId,
    content: String(content).trim(),
  });
  await comment.populate("authorId", "username firstName lastName profileImage");

  const updatedPost = await ForumPost.findByIdAndUpdate(
    post._id,
    {
      $inc: { commentCount: 1 },
      $set: { lastActivityAt: new Date() },
    },
    { new: true }
  ).lean();

  await indexForumPost({
    channelId: post.channelId.toString(),
    postId: post._id.toString(),
    upvoteCount: updatedPost?.upvoteCount || 0,
    commentCount: updatedPost?.commentCount || 0,
    createdAt: post.createdAt,
  });

  incrementForumMetric("commentsCreated");
  const obj = comment.toObject();
  const dto = {
    ...obj,
    authorName: obj.authorId
      ? `${obj.authorId.firstName || ""} ${obj.authorId.lastName || ""}`.trim() ||
        obj.authorId.username
      : "Member",
    authorHandle: obj.authorId?.username || "member",
  };

  if (io) {
    io.to(`channel:${post.channelId.toString()}`).emit(
      SOCKET_EVENTS.FORUM_COMMENT_CREATED,
      {
        postId: post._id.toString(),
        channelId: post.channelId.toString(),
        commentCount: updatedPost?.commentCount || 0,
        comment: dto,
      }
    );
  }

  return dto;
};

/**
 * Toggles pinned status on a forum post (requires `MANAGE_MESSAGES` RBAC).
 *
 * @param {{ postId: string, userId: string }} params
 * @returns {Promise<{ postId: string, isPinned: boolean }>}
 */
export const togglePinForumPost = async ({ postId, userId }) => {
  const post = await ForumPost.findById(postId);
  if (!post || post.isDeleted) {
    throw new AppError("Forum post not found", HTTP_STATUS.NOT_FOUND);
  }

  await authorizeForumChannel(
    post.channelId.toString(),
    userId,
    PERMISSIONS.MANAGE_MESSAGES
  );

  post.isPinned = !post.isPinned;
  await post.save();
  return { postId: post._id.toString(), isPinned: post.isPinned };
};
