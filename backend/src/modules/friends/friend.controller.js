// Friends Controller (Pending requests, mutual friends, suggestions, unfriend)

import { ERROR_MESSAGES, HTTP_STATUS } from "../../config/constants.js";
import User from "../users/user.model.js";
import Notification from "../notifications/notification.model.js";
import { CACHE_KEYS, del as cacheDel } from "../../infra/cache.js";

/** Handles GET /api/friend/requests/pending. */
export const getPendingRequests = async (req, res, next) => {
  try {
    const { type = "incoming" } = req.query;
    /** @type {Record<string, any>} */
    const query = { type: "friend_request", isRead: false };

    if (type === "incoming") {
      query.userId = req.user.userId;
    } else if (type === "outgoing") {
      query.senderId = req.user.userId;
    }

    const requests = await Notification.find(query)
      .populate("senderId", "username firstName lastName profileImage status")
      .populate("userId", "username firstName lastName profileImage status")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ success: true, requests, type });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/friend/mutual/:userId. */
export const getMutualFriends = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const [currentUser, otherUser] = await Promise.all([
      User.findById(req.user.userId).select("friends").lean(),
      User.findById(userId).select("friends").lean(),
    ]);

    if (!currentUser || !otherUser) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: ERROR_MESSAGES.USER_NOT_FOUND });
    }

    const currentFriendIds = new Set(currentUser.friends.map((f) => f.toString()));
    const mutualIds = otherUser.friends.filter((f) =>
      currentFriendIds.has(f.toString())
    );

    const mutualFriendsDetails = await User.find({
      _id: { $in: mutualIds },
    })
      .select("username firstName lastName profileImage status")
      .lean();

    return res.json({
      success: true,
      mutualFriends: mutualFriendsDetails,
      count: mutualFriendsDetails.length,
    });
  } catch (error) {
    next(error);
  }
};

/** Handles GET /api/friend/suggestions. */
export const getSuggestedFriends = async (req, res, next) => {
  try {
    const safeLimit = Math.min(Math.max(parseInt(String(req.query.limit || 10), 10) || 10, 1), 50);
    const user = await User.findById(req.user.userId)
      .select("friends blockedUsers")
      .lean();

    if (!user) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: ERROR_MESSAGES.USER_NOT_FOUND });
    }

    const suggestions = await User.find({
      _id: {
        $nin: [req.user.userId, ...user.friends, ...user.blockedUsers],
      },
      isActive: true,
    })
      .select("username firstName lastName profileImage status")
      .limit(safeLimit)
      .lean();

    return res.json({ success: true, suggestions });
  } catch (error) {
    next(error);
  }
};

/** Handles DELETE /api/friend/:userId (bidirectional unfriend + scoped presence cache invalidation). */
export const removeFriend = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const [user, friend] = await Promise.all([
      User.findById(req.user.userId),
      User.findById(userId),
    ]);

    if (!friend) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: ERROR_MESSAGES.USER_NOT_FOUND });
    }

    if (!user.friends.some((id) => id.toString() === userId)) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Not friends" });
    }

    await Promise.all([
      User.findByIdAndUpdate(user._id, { $pull: { friends: userId } }),
      User.findByIdAndUpdate(friend._id, { $pull: { friends: req.user.userId } }),
    ]);

    await cacheDel(
      CACHE_KEYS.userContacts(req.user.userId),
      CACHE_KEYS.userContacts(userId)
    );

    return res.json({ success: true, message: "Friend removed" });
  } catch (error) {
    next(error);
  }
};
