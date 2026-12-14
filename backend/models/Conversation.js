// Conversation Model Schema
// Represents a chat conversation between two users (or group in future)
// Uses deterministic directKey for unique 1-on-1 conversations

import mongoose from "mongoose";
import logger from "../utils/logger.js";

const conversationSchema = new mongoose.Schema(
  {
    // Participants in conversation
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],

    // Deterministic sorted key "<userId1>:<userId2>" for 1-on-1 direct chats
    directKey: {
      type: String,
      default: undefined,
    },

    // Reference to last message
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },

    // Last message timestamp (for sorting conversations)
    lastMessageTime: {
      type: Date,
      default: Date.now,
    },

    // Conversation name (for group chats)
    name: {
      type: String,
      default: null,
    },

    // Conversation avatar (for group chats)
    avatar: {
      type: String,
      default: null,
    },

    // Conversation type
    type: {
      type: String,
      enum: ["direct", "group"],
      default: "direct",
    },

    // Muted conversations (user won't get notifications)
    mutedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    // Archived conversations
    archivedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    // Conversation metadata
    metadata: {
      messageCount: {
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

// Partial unique index on directKey (only applies to direct chats where directKey is a string)
conversationSchema.index(
  { directKey: 1 },
  {
    unique: true,
    partialFilterExpression: { directKey: { $type: "string" } },
    name: "unique_direct_conversation_key",
  }
);

// Compound index for user conversations sorted by latest message
conversationSchema.index({ participants: 1, lastMessageTime: -1 });
conversationSchema.index({ lastMessageTime: -1 });

// Pre-validate: Ensure direct chat participants are sorted and directKey is computed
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

// Static method: Atomically find or create conversation between two users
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
    // Handle rare race condition on upsert if another request inserted simultaneously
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

// Static method: Get all conversations for user (excluding archived)
conversationSchema.statics.getUserConversations = function (userId) {
  return this.find({
    participants: userId,
    archivedBy: { $ne: userId },
  })
    .populate("participants", "username firstName lastName profileImage status lastSeen")
    .populate("lastMessage")
    .sort({ lastMessageTime: -1 });
};

// Method: Toggle mute for user
conversationSchema.methods.toggleMute = function (userId) {
  const index = this.mutedBy.findIndex((id) => id.toString() === userId.toString());
  if (index > -1) {
    this.mutedBy.splice(index, 1);
  } else {
    this.mutedBy.push(userId);
  }
  return this.save();
};

// Method: Toggle archive for user
conversationSchema.methods.toggleArchive = function (userId) {
  const index = this.archivedBy.findIndex((id) => id.toString() === userId.toString());
  if (index > -1) {
    this.archivedBy.splice(index, 1);
  } else {
    this.archivedBy.push(userId);
  }
  return this.save();
};

// Method: Check if conversation is muted for user
conversationSchema.methods.isMutedFor = function (userId) {
  return this.mutedBy.some((id) => id.toString() === userId.toString());
};

// Method: Check if conversation is archived for user
conversationSchema.methods.isArchivedFor = function (userId) {
  return this.archivedBy.some((id) => id.toString() === userId.toString());
};

// Method: Get other participant for 1-on-1 chat
conversationSchema.methods.getOtherParticipant = function (userId) {
  if (this.type !== "direct") {
    return null;
  }
  return this.participants.find((id) => id.toString() !== userId.toString());
};

const Conversation = mongoose.model("Conversation", conversationSchema);

export default Conversation;
