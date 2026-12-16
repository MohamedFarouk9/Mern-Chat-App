// Guild Channel Message Mongoose Model
// Enforces Zero-Drop Delivery via per-channel monotonic `seq` unique indexing and
// deterministic `clientMessageId` partial unique indexing across sender retries.

import mongoose from "mongoose";

const channelMessageSchema = new mongoose.Schema(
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
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    seq: {
      type: Number,
      required: true,
    },
    clientMessageId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: undefined,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ChannelMessage",
      default: null,
    },
    reactions: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        emoji: String,
      },
    ],
    isEdited: {
      type: Boolean,
      default: false,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

channelMessageSchema.index({ channelId: 1, seq: 1 }, { unique: true });
channelMessageSchema.index(
  { senderId: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: "string" } },
    name: "unique_channel_client_message_id",
  }
);

const ChannelMessage = mongoose.model("ChannelMessage", channelMessageSchema);

export default ChannelMessage;
