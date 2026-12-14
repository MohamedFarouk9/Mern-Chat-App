// Message Mongoose Model
// Tracks delivery/read lifecycle, replies, emoji reactions, edits, and soft deletes.

import mongoose from "mongoose";
import { MESSAGE_STATUSES, MESSAGE_TYPES } from "../../config/constants.js";

const messageSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Sender ID is required"],
    },
    receiverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Receiver ID is required"],
    },
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: [true, "Conversation ID is required"],
    },
    seq: {
      type: Number,
      default: 0,
    },
    clientMessageId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: undefined,
    },
    content: {
      type: String,
      required: [
        function () {
          return (
            this.messageType === MESSAGE_TYPES.TEXT &&
            !this.imageUrl &&
            !this.fileUrl
          );
        },
        "Message content is required",
      ],
      default: "",
      maxlength: [5000, "Message cannot exceed 5000 characters"],
      trim: true,
    },
    messageType: {
      type: String,
      enum: Object.values(MESSAGE_TYPES),
      default: MESSAGE_TYPES.TEXT,
    },
    imageUrl: {
      type: String,
      default: null,
    },
    fileUrl: {
      type: String,
      default: null,
    },
    fileMetadata: {
      filename: String,
      size: Number,
      mimeType: String,
    },
    status: {
      type: String,
      enum: Object.values(MESSAGE_STATUSES),
      default: MESSAGE_STATUSES.SENT,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    readAt: {
      type: Date,
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    isEdited: {
      type: Boolean,
      default: false,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    reactions: [
      {
        userId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
        emoji: String,
      },
    ],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

messageSchema.index({ conversationId: 1, createdAt: -1 });
messageSchema.index({ conversationId: 1, seq: 1 });
messageSchema.index(
  { senderId: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: "string" } },
    name: "unique_dm_client_message_id",
  }
);
messageSchema.index({ conversationId: 1, receiverId: 1, status: 1 });
messageSchema.index({ senderId: 1 });
messageSchema.index({ receiverId: 1 });
messageSchema.index({ status: 1 });
messageSchema.index({ conversationId: 1, readAt: 1 });

messageSchema.virtual("isRead").get(function () {
  return this.status === MESSAGE_STATUSES.READ || this.readAt !== null;
});

messageSchema.pre("save", function (next) {
  try {
    if (
      this.isModified("status") &&
      this.status === MESSAGE_STATUSES.DELIVERED
    ) {
      this.deliveredAt = new Date();
    }

    if (this.isModified("status") && this.status === MESSAGE_STATUSES.READ) {
      this.readAt = new Date();
    }

    next();
  } catch (error) {
    next(error);
  }
});

messageSchema.methods.markAsDelivered = function () {
  if (this.status === MESSAGE_STATUSES.SENT) {
    this.status = MESSAGE_STATUSES.DELIVERED;
    this.deliveredAt = new Date();
    return this.save();
  }
  return Promise.resolve();
};

messageSchema.methods.markAsRead = function () {
  if (this.status !== MESSAGE_STATUSES.READ) {
    this.status = MESSAGE_STATUSES.READ;
    this.readAt = new Date();
    return this.save();
  }
  return Promise.resolve();
};

messageSchema.methods.addReaction = function (userId, emoji) {
  const existingReaction = this.reactions.find(
    (r) => r.userId.toString() === userId.toString() && r.emoji === emoji
  );

  if (existingReaction) {
    return Promise.resolve();
  }

  this.reactions.push({ userId, emoji });
  return this.save();
};

messageSchema.methods.removeReaction = function (userId, emoji) {
  this.reactions = this.reactions.filter(
    (r) => !(r.userId.toString() === userId.toString() && r.emoji === emoji)
  );
  return this.save();
};

messageSchema.statics.getUnreadCount = function (userId) {
  return this.countDocuments({
    receiverId: userId,
    status: { $ne: MESSAGE_STATUSES.READ },
    isDeleted: false,
  });
};

messageSchema.statics.markConversationAsRead = function (conversationId, userId) {
  return this.updateMany(
    {
      conversationId,
      receiverId: userId,
      status: { $ne: MESSAGE_STATUSES.READ },
    },
    {
      status: MESSAGE_STATUSES.READ,
      readAt: new Date(),
    }
  );
};

const Message = mongoose.model("Message", messageSchema);

export default Message;
