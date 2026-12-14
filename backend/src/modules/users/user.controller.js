// Users & Social Graph Controller

import { ERROR_MESSAGES, HTTP_STATUS, SOCKET_EVENTS } from "../../config/constants.js";
import User from "./user.model.js";
import Notification from "../notifications/notification.model.js";
import { emitToUser } from "../../gateway/socketGateway.js";
import { CACHE_KEYS, del as cacheDel } from "../../infra/cache.js";

/**
 * Escapes regex metacharacters to prevent ReDoS on user-supplied search strings.
 * @param {string} value - Raw search input.
 * @returns {string} Escaped regex pattern.
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Detects MongoDB standalone-node transaction errors (code 20 / IllegalOperation)
 * so friend-acceptance can safely fall back to atomic `$addToSet` operations.
 *
 * @param {any} error - Thrown Mongoose/MongoDB error.
 * @returns {boolean}
 */
function isStandaloneTransactionError(error) {
  return (
    error?.code === 20 ||
    error?.codeName === "IllegalOperation" ||
    /Transaction numbers are only allowed/i.test(error?.message || "")
  );
}

/** Handles GET /api/user/profile. */
export const getProfile = async (req, res, next) => {
  try {
    const targetId = req.params.userId || req.user.userId;

    const user = await User.findById(targetId);
    if (!user) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: ERROR_MESSAGES.USER_NOT_FOUND });
    }

    if (targetId !== req.user.userId && !user.canAccess(req.user.userId)) {
      return res
        .status(HTTP_STATUS.FORBIDDEN)
        .json({ success: false, message: ERROR_MESSAGES.ACCESS_DENIED });
    }

    const profile = user.getPublicProfile();
    return res.json({ success: true, profile });
  } catch (error) {
    next(error);
  }
};

/** Handles PUT /api/user/profile. */
export const updateProfile = async (req, res, next) => {
  try {
    const { firstName, lastName, bio, profileImage } = req.body;
    const user = await User.findById(req.user.userId);

    if (!user) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: ERROR_MESSAGES.USER_NOT_FOUND });
    }

    if (firstName !== undefined) user.firstName = firstName;
    if (lastName !== undefined) user.lastName = lastName;
    if (bio !== undefined) user.bio = bio;
    if (profileImage !== undefined) user.profileImage = profileImage;

    await user.save();
    return res.json({
      success: true,
      message: "Profile updated successfully",
      profile: user.getPublicProfile(),
    });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/user/search using Express 5 `req.validatedQuery`. */
export const searchUsers = async (req, res, next) => {
  try {
    const { query, limit = 10, page = 1 } = req.validatedQuery || req.query;
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
    const safePage = Math.max(parseInt(page, 10) || 1, 1);
    const skip = (safePage - 1) * safeLimit;
    const safePattern = escapeRegex(String(query).trim());

    const users = await User.find({
      _id: { $ne: req.user.userId },
      blockedUsers: { $ne: req.user.userId },
      isActive: true,
      $or: [
        { username: { $regex: safePattern, $options: "i" } },
        { firstName: { $regex: safePattern, $options: "i" } },
        { lastName: { $regex: safePattern, $options: "i" } },
      ],
    })
      .select("username firstName lastName profileImage status")
      .limit(safeLimit)
      .skip(skip)
      .lean();

    return res.json({ success: true, users, page: safePage, limit: safeLimit });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/user/friends. */
export const getFriends = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.userId)
      .populate("friends", "username firstName lastName profileImage status lastSeen")
      .lean();
    if (!user) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: ERROR_MESSAGES.USER_NOT_FOUND });
    }

    return res.json({ success: true, friends: user.friends });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/user/friend-request/:userId. */
export const sendFriendRequest = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (userId === req.user.userId) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: ERROR_MESSAGES.SELF_ACTION_NOT_ALLOWED });
    }

    const [sender, receiver] = await Promise.all([
      User.findById(req.user.userId),
      User.findById(userId),
    ]);

    if (!receiver || !receiver.isActive) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: ERROR_MESSAGES.USER_NOT_FOUND });
    }

    const isBlocked =
      sender.blockedUsers.some((id) => id.toString() === userId) ||
      receiver.blockedUsers.some((id) => id.toString() === req.user.userId);

    if (isBlocked) {
      return res
        .status(HTTP_STATUS.FORBIDDEN)
        .json({ success: false, message: ERROR_MESSAGES.BLOCKED_USER });
    }

    if (sender.friends.some((id) => id.toString() === userId)) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Already friends" });
    }

    const existingRequest = await Notification.findOne({
      userId: receiver._id,
      senderId: sender._id,
      type: "friend_request",
      isRead: false,
    });
    if (existingRequest) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Friend request already sent" });
    }

    const notification = await Notification.create({
      userId: receiver._id,
      senderId: sender._id,
      type: "friend_request",
      content: `${sender.firstName} ${sender.lastName} sent you a friend request`,
    });

    const io = req.app.get("io");
    if (io) {
      await notification.populate("senderId", "username firstName lastName profileImage");
      emitToUser(io, receiver._id, SOCKET_EVENTS.NOTIFICATION_NEW, notification);
    }

    return res.json({ success: true, message: "Friend request sent" });
  } catch (error) {
    next(error);
  }
};

/** Handles PUT /api/user/friend-request/:requestId (accept/decline + scoped-presence cache invalidation). */
export const respondToFriendRequest = async (req, res, next) => {
  try {
    const { requestId } = req.params;
    const { action } = req.body;

    const user = await User.findById(req.user.userId);
    const notification = await Notification.findById(requestId);

    if (
      !notification ||
      notification.type !== "friend_request" ||
      notification.userId.toString() !== req.user.userId
    ) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: "Friend request not found" });
    }

    if (notification.isRead) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Request already responded to" });
    }

    if (action === "decline") {
      notification.isRead = true;
      await notification.save();
      return res.json({ success: true, message: "Friend request declined" });
    }

    if (user.friends.some((id) => id.toString() === notification.senderId.toString())) {
      notification.isRead = true;
      await notification.save();
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Already friends" });
    }

    const session = await User.startSession();
    try {
      session.startTransaction();

      await User.findByIdAndUpdate(
        user._id,
        { $addToSet: { friends: notification.senderId } },
        { session }
      );
      await User.findByIdAndUpdate(
        notification.senderId,
        { $addToSet: { friends: user._id } },
        { session }
      );

      notification.isRead = true;
      await notification.save({ session });

      await session.commitTransaction();
    } catch (txError) {
      try {
        await session.abortTransaction();
      } catch {
        // Standalone MongoDB fallback below
      }

      if (isStandaloneTransactionError(txError)) {
        await Promise.all([
          User.findByIdAndUpdate(user._id, {
            $addToSet: { friends: notification.senderId },
          }),
          User.findByIdAndUpdate(notification.senderId, {
            $addToSet: { friends: user._id },
          }),
        ]);
        notification.isRead = true;
        await notification.save();
      } else {
        throw txError;
      }
    } finally {
      session.endSession();
    }

    await cacheDel(
      CACHE_KEYS.userContacts(user._id.toString()),
      CACHE_KEYS.userContacts(notification.senderId.toString())
    );

    return res.json({ success: true, message: "Friend request accepted" });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/user/block/:userId. */
export const blockUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (userId === req.user.userId) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: ERROR_MESSAGES.SELF_ACTION_NOT_ALLOWED });
    }

    const user = await User.findById(req.user.userId);

    if (user.blockedUsers.some((id) => id.toString() === userId)) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "User already blocked" });
    }

    user.blockedUsers.push(userId);
    await user.save();

    await cacheDel(
      CACHE_KEYS.userContacts(req.user.userId),
      CACHE_KEYS.userContacts(userId)
    );

    return res.json({ success: true, message: "User blocked successfully" });
  } catch (error) {
    next(error);
  }
};

/** Handles DELETE /api/user/block/:userId. */
export const unblockUser = async (req, res, next) => {
  try {
    const { userId } = req.params;

    await User.findByIdAndUpdate(req.user.userId, {
      $pull: { blockedUsers: userId },
    });

    await cacheDel(
      CACHE_KEYS.userContacts(req.user.userId),
      CACHE_KEYS.userContacts(userId)
    );

    return res.json({ success: true, message: "User unblocked successfully" });
  } catch (error) {
    next(error);
  }
};
