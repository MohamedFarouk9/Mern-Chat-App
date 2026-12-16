// Guild Channel Mongoose Model
// Supports Text, Forum, Voice, and Live Stage channels with monotonic `lastSeq`
// counters and per-role RBAC permission overwrites (`allow` / `deny` decimal bitmasks).

import mongoose from "mongoose";

const permissionOverwriteSchema = new mongoose.Schema(
  {
    roleKey: { type: String, required: true, trim: true },
    allow: { type: String, default: "0" },
    deny: { type: String, default: "0" },
  },
  { _id: false }
);

const channelSchema = new mongoose.Schema(
  {
    guildId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Guild",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    type: {
      type: String,
      enum: ["text", "forum", "voice", "stage"],
      default: "text",
    },
    topic: {
      type: String,
      default: "",
      maxlength: 240,
      trim: true,
    },
    position: {
      type: Number,
      default: 0,
    },
    lastSeq: {
      type: Number,
      default: 0,
    },
    permissionOverwrites: {
      type: [permissionOverwriteSchema],
      default: [],
    },
    participants: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

channelSchema.index({ guildId: 1, position: 1 });

const Channel = mongoose.model("Channel", channelSchema);

export default Channel;
