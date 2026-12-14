// User Mongoose Model
// Stores account credentials, OAuth identity, social graph (friends/blocks),
// and presence metadata with password-hashing hooks.

import mongoose from "mongoose";
import { USER_STATUSES, VALIDATION_RULES } from "../../config/constants.js";
import { hashPassword } from "../../shared/utils/hashUtil.js";
import logger from "../../infra/logger.js";

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/\S+@\S+\.\S+/, "Please use a valid email address"],
    },
    username: {
      type: String,
      required: [true, "Username is required"],
      unique: true,
      trim: true,
      minlength: [3, "Username must be at least 3 characters"],
      maxlength: [30, "Username must be less than 30 characters"],
      match: [
        /^[a-zA-Z0-9_-]+$/,
        "Username can only contain letters, numbers, underscores, and dashes",
      ],
    },
    password: {
      type: String,
      minlength: [8, "Password must be at least 8 characters"],
      required: function () {
        return this.provider === "local";
      },
      select: false,
    },

    firstName: {
      type: String,
      required: [true, "First name is required"],
      trim: true,
      maxlength: [50, "First name must be less than 50 characters"],
    },
    lastName: {
      type: String,
      required: [true, "Last name is required"],
      trim: true,
      maxlength: [50, "Last name must be less than 50 characters"],
    },
    profileImage: {
      type: String,
      default: null,
    },
    bio: {
      type: String,
      default: "",
      maxlength: [500, "Bio must not exceed 500 characters"],
    },

    provider: {
      type: String,
      enum: ["local", "google", "github"],
      default: "local",
    },
    providerId: {
      type: String,
      default: null,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    verificationToken: {
      type: String,
      default: null,
      select: false,
    },
    verificationTokenExpiry: {
      type: Date,
      default: null,
      select: false,
    },

    status: {
      type: String,
      enum: Object.values(USER_STATUSES),
      default: USER_STATUSES.OFFLINE,
    },
    lastSeen: {
      type: Date,
      default: Date.now,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },

    friends: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    blockedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    settings: {
      notificationsEnabled: {
        type: Boolean,
        default: true,
      },
      soundEnabled: {
        type: Boolean,
        default: true,
      },
      darkMode: {
        type: Boolean,
        default: false,
      },
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

userSchema.virtual("fullName").get(function () {
  return `${this.firstName} ${this.lastName}`;
});

userSchema.index({ createdAt: -1 });

userSchema.pre("save", async function (next) {
  try {
    if (!this.isModified("password")) {
      return next();
    }

    this.password = await hashPassword(this.password);
    logger.debug("Password hashed for user", { userId: this._id });
    next();
  } catch (error) {
    logger.error("Error hashing password in pre-save hook", error);
    next(error);
  }
});

userSchema.pre("save", function (next) {
  try {
    if (this.provider === "local" && !this.emailVerified && !this.verificationToken) {
      this.verificationTokenExpiry =
        Date.now() + VALIDATION_RULES.VERIFICATION_TOKEN_EXPIRY;
    }
    next();
  } catch (error) {
    next(error);
  }
});

/**
 * Checks whether `otherUserId` is permitted to view this user's profile.
 *
 * @param {string | import("mongoose").Types.ObjectId} otherUserId - Requesting user ID.
 * @returns {boolean}
 */
userSchema.methods.canAccess = function (otherUserId) {
  if (this._id.toString() === otherUserId.toString()) {
    return true;
  }
  return this.friends.some(
    (friendId) => friendId.toString() === otherUserId.toString()
  );
};

/**
 * Returns a sanitized public-safe projection of the user profile.
 *
 * @returns {Record<string, any>}
 */
userSchema.methods.getPublicProfile = function () {
  return {
    _id: this._id,
    username: this.username,
    firstName: this.firstName,
    lastName: this.lastName,
    fullName: this.fullName,
    profileImage: this.profileImage,
    status: this.status,
    bio: this.bio,
  };
};

userSchema.statics.findByEmailOrUsername = function (emailOrUsername) {
  return this.findOne({
    $or: [{ email: emailOrUsername }, { username: emailOrUsername }],
  });
};

userSchema.statics.findActiveUsers = function () {
  return this.find({ isActive: true });
};

const User = mongoose.model("User", userSchema);

export default User;
