/**
 * Real-Time Media & LiveKit SFU API Repository (DIP)
 * Requests RBAC-scoped LiveKit room JWTs, coordinates Stage hand raises & speaker promotions,
 * and signals clean room departures.
 */

import api from '../../api/axios';

/**
 * Mints a scoped LiveKit SFU room JWT for a Guild Voice/Stage channel or 1-on-1 DM Call.
 *
 * @param {{ scope: 'channel' | 'dm', channelId?: string, conversationId?: string, mode?: 'voice' | 'video' | 'stage' }} payload
 * @returns {Promise<{ token: string, livekitUrl: string, roomName: string, role: string, capabilities: object, roster: object }>}
 */
export const requestMediaToken = async (payload) => {
  const { data } = await api.post('/api/media/token', payload);
  return data;
};

/**
 * Toggles raised-hand status for the current viewer in a Live Stage channel.
 *
 * @param {string} channelId
 * @param {boolean} raised
 * @returns {Promise<{ roomName: string, raisedHands: string[], roster: object }>}
 */
export const raiseStageHand = async (channelId, raised) => {
  const { data } = await api.post(`/api/media/rooms/${channelId}/hand`, {
    raised,
  });
  return data;
};

/**
 * Promotes or demotes a Stage viewer to Speaker (requires MANAGE_CHANNELS RBAC).
 *
 * @param {string} channelId
 * @param {string} targetUserId
 * @param {boolean} [promoted=true]
 * @returns {Promise<{ roomName: string, promotedSpeakers: string[], roster: object }>}
 */
export const promoteStageSpeaker = async (
  channelId,
  targetUserId,
  promoted = true
) => {
  const { data } = await api.post(`/api/media/rooms/${channelId}/promote`, {
    targetUserId,
    promoted,
  });
  return data;
};

/**
 * Leaves an active LiveKit room and cleans up server-side roster presence.
 *
 * @param {string} roomName
 * @returns {Promise<{ roster: object }>}
 */
export const leaveMediaRoom = async (roomName) => {
  const { data } = await api.post('/api/media/leave', { roomName });
  return data;
};
