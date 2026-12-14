// Guild Forum Thread Comment Mongoose Model
// Stores chronological replies under a `ForumPost` with fast indexed lookup.

import mongoose from "mongoose";

const forumCommentSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ForumPost",
      required: true,
      index: true,
    },
    channelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Channel",
      required: true,
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 3000,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

forumCommentSchema.index({ postId: 1, createdAt: 1 });

const ForumComment = mongoose.model("ForumComment", forumCommentSchema);

export default ForumComment;
