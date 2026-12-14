// Conversation Mongoose Model
// Uses a deterministic sorted `directKey` with a partial unique index to guarantee
// exactly one 1-on-1 conversation per user pair without breaking multi-conversation support.

import mongoose from "mongoose";
import logger from "../../infra/logger.js";

const conversationSchema = new mongoose.Schema(
  {
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],
    directKey: {
      type: String,
      default: undefined,
    },
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    lastMessageTime: {
      type: Date,
      default: Date.now,
    },
    name: {
      type: String,
      default: null,
    },
    avatar: {
      type: String,
      default: null,
    },
    type: {
      type: String,
      enum: ["direct", "group"],
      default: "direct",
    },
    mutedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    archivedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    metadata: {
      messageCount: {
        type: Number,
        default: 0,
      },
      lastSeq: {
        type: Number,
        default: 0,
      },
      createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    },
  },
  {
    timestamps: true,
  }
);

conversationSchema.index(
  { directKey: 1 },
  {
    unique: true,
    partialFilterExpression: { directKey: { $type: "string" } },
    name: "unique_direct_conversation_key",
  }
);

conversationSchema.index({ participants: 1, lastMessageTime: -1 });
conversationSchema.index({ lastMessageTime: -1 });

conversationSchema.pre("validate", function (next) {
  try {
    if (this.type === "direct" && this.participants.length === 2) {
      this.participants.sort((a, b) =>
        a.toString().localeCompare(b.toString())
      );
      this.directKey = this.participants.map((p) => p.toString()).join(":");
    }
    next();
  } catch (error) {
    next(error);
  }
});

/**
 * Atomically finds or creates a 1-on-1 direct conversation between two users.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId1 - First user ID.
 * @param {string | import("mongoose").Types.ObjectId} userId2 - Second user ID.
 * @returns {Promise<import("mongoose").Document>} Conversation document.
 */
conversationSchema.statics.findOrCreateConversation = async function (
  userId1,
  userId2
) {
  try {
    const participants = [userId1, userId2]
      .map((id) => new mongoose.Types.ObjectId(id.toString()))
      .sort((a, b) => a.toString().localeCompare(b.toString()));

    const directKey = participants.map((p) => p.toString()).join(":");

    const conversation = await this.findOneAndUpdate(
      { directKey },
      {
        $setOnInsert: {
          participants,
          directKey,
          type: "direct",
          lastMessageTime: new Date(),
          metadata: {
            createdBy: userId1,
          },
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    return conversation;
  } catch (error) {
    if (error.code === 11000) {
      const sorted = [userId1.toString(), userId2.toString()].sort((a, b) =>
        a.localeCompare(b)
      );
      const directKey = sorted.join(":");
      const existing = await this.findOne({ directKey });
      if (existing) return existing;
    }
    logger.error("Error finding or creating conversation", error);
    throw error;
  }
};

/**
 * Queries all active (non-archived) conversations for `userId` ordered by latest message.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId - User ID.
 * @returns {import("mongoose").Query<any, any>}
 */
conversationSchema.statics.getUserConversations = function (userId) {
  return this.find({
    participants: userId,
    archivedBy: { $ne: userId },
  })
    .populate("participants", "username firstName lastName profileImage status lastSeen")
    .populate("lastMessage")
    .sort({ lastMessageTime: -1 });
};

conversationSchema.methods.toggleMute = function (userId) {
  const index = this.mutedBy.findIndex((id) => id.toString() === userId.toString());
  if (index > -1) {
    this.mutedBy.splice(index, 1);
  } else {
    this.mutedBy.push(userId);
  }
  return this.save();
};

conversationSchema.methods.toggleArchive = function (userId) {
  const index = this.archivedBy.findIndex((id) => id.toString() === userId.toString());
  if (index > -1) {
    this.archivedBy.splice(index, 1);
  } else {
    this.archivedBy.push(userId);
  }
  return this.save();
};

conversationSchema.methods.isMutedFor = function (userId) {
  return this.mutedBy.some((id) => id.toString() === userId.toString());
};

conversationSchema.methods.isArchivedFor = function (userId) {
  return this.archivedBy.some((id) => id.toString() === userId.toString());
};

conversationSchema.methods.getOtherParticipant = function (userId) {
  if (this.type !== "direct") {
    return null;
  }
  return this.participants.find((id) => id.toString() !== userId.toString());
};

const Conversation = mongoose.model("Conversation", conversationSchema);

export default Conversation;
