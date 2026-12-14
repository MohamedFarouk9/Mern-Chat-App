// Socket Helper Facade
// Convenience wrappers delegating real-time notification/message emissions to socketGateway.

import { SOCKET_EVENTS } from "../config/constants.js";
import { emitToUser } from "./socketGateway.js";

/**
 * Emits a notification payload to all active devices of a target user.
 *
 * @param {import("socket.io").Server | null} io - Socket.IO server instance.
 * @param {string | import("mongoose").Types.ObjectId} userId - Recipient user ID.
 * @param {any} notification - Hydrated notification object.
 * @returns {void}
 */
export const emitNotificationToUser = (io, userId, notification) => {
  emitToUser(io, userId, SOCKET_EVENTS.NOTIFICATION_NEW, notification);
};

/**
 * Emits a persisted message payload to all active devices of the receiver.
 *
 * @param {import("socket.io").Server | null} io - Socket.IO server instance.
 * @param {string | import("mongoose").Types.ObjectId} receiverId - Recipient user ID.
 * @param {any} message - Sanitized message object.
 * @returns {void}
 */
export const emitMessageToReceiver = (io, receiverId, message) => {
  emitToUser(io, receiverId, SOCKET_EVENTS.MESSAGE_RECEIVE, message);
};
