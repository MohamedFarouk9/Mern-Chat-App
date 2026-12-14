// Guild Forum Post Mongoose Model
// Supports structured discussion threads inside Discord `forum` channels with
// tag filtering, upvotes, comment counters, pinning, and `clientPostId` idempotency.

import mongoose from "mongoose";

const forumPostSchema = new mongoose.Schema(
  {
    guildId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Guild",
      required: true,
    },
    channelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Channel",
      required: true,
      index: true,
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 140,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 8000,
    },
    tags: {
      type: [String],
      default: [],
    },
    upvotes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    upvoteCount: {
      type: Number,
      default: 0,
    },
    commentCount: {
      type: Number,
      default: 0,
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    clientPostId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: undefined,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    lastActivityAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

forumPostSchema.index({ channelId: 1, createdAt: -1 });
forumPostSchema.index({ channelId: 1, upvoteCount: -1, createdAt: -1 });
forumPostSchema.index(
  { authorId: 1, clientPostId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientPostId: { $type: "string" } },
    name: "unique_forum_client_post_id",
  }
);

const ForumPost = mongoose.model("ForumPost", forumPostSchema);

export default ForumPost;
