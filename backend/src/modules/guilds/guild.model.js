// Guild (Discord Server) Mongoose Model
// Stores server metadata, invite code, role bitfield masks, and member role assignments.

import mongoose from "mongoose";
import { ROLE_PRESETS, serializePermissions } from "./permissions.js";

const guildRoleSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    color: { type: String, default: "#94a3b8" },
    permissions: {
      type: String,
      default: serializePermissions(ROLE_PRESETS.EVERYONE),
    },
    position: { type: Number, default: 0 },
  },
  { _id: false }
);

const guildMemberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    roles: {
      type: [String],
      default: ["everyone"],
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const guildSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Guild name is required"],
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    shortName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4,
    },
    description: {
      type: String,
      default: "Enterprise community workspace.",
      trim: true,
      maxlength: 300,
    },
    accent: {
      type: String,
      default: "from-indigo-500 to-violet-600",
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    inviteCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    roles: {
      type: [guildRoleSchema],
      default: () => [
        {
          key: "everyone",
          name: "@everyone",
          color: "#94a3b8",
          permissions: serializePermissions(ROLE_PRESETS.EVERYONE),
          position: 0,
        },
        {
          key: "moderator",
          name: "Moderator",
          color: "#38bdf8",
          permissions: serializePermissions(ROLE_PRESETS.MODERATOR),
          position: 10,
        },
        {
          key: "admin",
          name: "Admin",
          color: "#a855f7",
          permissions: serializePermissions(ROLE_PRESETS.ADMIN),
          position: 100,
        },
      ],
    },
    members: {
      type: [guildMemberSchema],
      default: [],
    },
    memberCount: {
      type: Number,
      default: 1,
    },
  },
  { timestamps: true }
);

guildSchema.index({ "members.userId": 1 });

const Guild = mongoose.model("Guild", guildSchema);

export default Guild;
