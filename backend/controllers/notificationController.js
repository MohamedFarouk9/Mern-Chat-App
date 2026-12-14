import { HTTP_STATUS } from "../config/constants.js";
import Notification from "../models/Notification.js";
import { getPagination } from "../utils/paginationHelper.js";

/* --------------------------------------------------------------------------
   get notifications for user (paginated, sorted by newest)
   ------------------------------------------------------------------------- */
export const getNotifications = async (req, res, next) => {
  try {
    const { skip, limit, page } = getPagination(req.query.page, req.query.limit);

    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find({ userId: req.user.userId })
        .populate("senderId", "username firstName lastName profileImage")
        .populate("messageId")
        .sort({ createdAt: -1 })
        .limit(limit)
        .skip(skip),
      Notification.countDocuments({ userId: req.user.userId }),
      Notification.countDocuments({ userId: req.user.userId, isRead: false }),
    ]);

    return res.json({
      success: true,
      notifications,
      pagination: { page, limit, total },
      unreadCount,
    });
  } catch (error) {
    next(error);
  }
};

/* --------------------------------------------------------------------------
   mark single notification as read
   ------------------------------------------------------------------------- */
export const markAsRead = async (req, res, next) => {
  try {
    const { notificationId } = req.params;

    const notification = await Notification.findById(notificationId);
    if (!notification || notification.userId.toString() !== req.user.userId) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: "Notification not found" });
    }

    notification.isRead = true;
    await notification.save();

    return res.json({ success: true, message: "Notification marked as read" });
  } catch (error) {
    next(error);
  }
};

/* --------------------------------------------------------------------------
   mark all notifications as read
   ------------------------------------------------------------------------- */
export const markAllAsRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      { userId: req.user.userId, isRead: false },
      { $set: { isRead: true } }
    );
    return res.json({
      success: true,
      message: "All notifications marked as read",
    });
  } catch (error) {
    next(error);
  }
};

/* --------------------------------------------------------------------------
   delete notification
   ------------------------------------------------------------------------- */
export const deleteNotification = async (req, res, next) => {
  try {
    const { notificationId } = req.params;

    const notification = await Notification.findById(notificationId);
    if (!notification || notification.userId.toString() !== req.user.userId) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({ success: false, message: "Notification not found" });
    }

    await Notification.findByIdAndDelete(notificationId);

    return res.json({ success: true, message: "Notification deleted" });
  } catch (error) {
    next(error);
  }
};
