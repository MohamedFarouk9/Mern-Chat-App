import { SOCKET_EVENTS } from "../config/constants.js";
import { emitToUser } from "../socket/index.js";

/**
 * Emit notification to user across all connected devices/tabs
 */
export const emitNotificationToUser = (io, userId, notification) => {
  emitToUser(io, userId, SOCKET_EVENTS.NOTIFICATION_NEW, notification);
};

/**
 * Emit message to receiver across all connected devices/tabs
 */
export const emitMessageToReceiver = (io, receiverId, message) => {
  emitToUser(io, receiverId, SOCKET_EVENTS.MESSAGE_RECEIVE, message);
};
