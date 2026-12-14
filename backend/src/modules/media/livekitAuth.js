// LiveKit SFU JWT & Webhook Signature Engine
// Mints RFC 7519 HS256 room-scoped access tokens carrying RBAC `video` capability grants
// (`canPublish`, `canSubscribe`, `canPublishSources`), and verifies incoming LiveKit webhooks
// using HS256 signature verification + constant-time SHA-256 raw-body digest matching.

import crypto from "crypto";
import jwt from "jsonwebtoken";
import { HTTP_STATUS } from "../../config/constants.js";
import { AppError } from "../../shared/middleware/errorHandler.js";

const DEV_KEY = "devkey";
const DEV_SECRET = "pulsemesh_livekit_dev_secret_key_32chars";
const DEV_URL = "ws://127.0.0.1:7880";

/**
 * Lazily reads LiveKit configuration from `process.env` to preserve ESM loadEnv order.
 * Enforces explicit credentials in production while providing seamless dev defaults locally.
 *
 * @returns {{ url: string, apiKey: string, apiSecret: string }}
 */
export const getLiveKitConfig = () => {
  const isProd = process.env.NODE_ENV === "production";
  const url = process.env.LIVEKIT_URL || DEV_URL;
  const apiKey = process.env.LIVEKIT_API_KEY || (isProd ? "" : DEV_KEY);
  const apiSecret = process.env.LIVEKIT_API_SECRET || (isProd ? "" : DEV_SECRET);

  if (!apiKey || !apiSecret) {
    throw new AppError(
      "LiveKit SFU credentials are not configured",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  return { url, apiKey, apiSecret };
};

/**
 * Mints a LiveKit room-scoped HS256 JWT encoding RBAC publish/subscribe grants.
 * Prevents clients from publishing video/screen-share unless permitted by Guild Bitfields
 * or explicitly promoted on a Go-Live Stage.
 *
 * @param {object} params
 * @param {string} params.identity - Authenticated MongoDB user ID.
 * @param {string} params.name - Display name rendered inside room tiles.
 * @param {string} params.roomName - Target LiveKit room identifier.
 * @param {boolean} [params.canPublish=false] - Whether audio/video track publishing is allowed.
 * @param {boolean} [params.canSubscribe=true] - Whether remote tracks can be received.
 * @param {boolean} [params.canPublishData=true] - Whether data-channel signaling is allowed.
 * @param {string[]} [params.canPublishSources] - Explicit media sources (e.g. microphone, camera, screen_share).
 * @param {Record<string, any>} [params.metadata={}] - Optional JSON participant metadata.
 * @param {number} [params.ttlSeconds=7200] - Token lifetime in seconds.
 * @returns {{ token: string, livekitUrl: string, roomName: string, expiresAt: string }}
 */
export const mintLiveKitRoomToken = ({
  identity,
  name,
  roomName,
  canPublish = false,
  canSubscribe = true,
  canPublishData = true,
  canPublishSources,
  metadata = {},
  ttlSeconds = 7200,
}) => {
  const { url, apiKey, apiSecret } = getLiveKitConfig();
  const safeIdentity = String(identity);

  const videoGrant = {
    roomJoin: true,
    room: roomName,
    canPublish: Boolean(canPublish),
    canSubscribe: Boolean(canSubscribe),
    canPublishData: Boolean(canPublishData),
    ...(Array.isArray(canPublishSources) && canPublishSources.length > 0
      ? { canPublishSources }
      : {}),
  };

  const payload = {
    name: String(name || safeIdentity),
    metadata: JSON.stringify(metadata || {}),
    video: videoGrant,
    jti: `${safeIdentity}-${crypto.randomUUID()}`,
  };

  const token = jwt.sign(payload, apiSecret, {
    algorithm: "HS256",
    issuer: apiKey,
    subject: safeIdentity,
    expiresIn: ttlSeconds,
  });

  return {
    token,
    livekitUrl: url,
    roomName,
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
  };
};

/**
 * Performs constant-time string equality check on two equal-length buffers.
 *
 * @param {string} actual
 * @param {string} expected
 * @returns {boolean}
 */
function safeEqualString(actual, expected) {
  if (typeof actual !== "string" || typeof expected !== "string") return false;
  const a = Buffer.from(actual, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies an incoming LiveKit webhook request (`Authorization: Bearer <jwt>` + SHA-256 of raw HTTP body).
 * Prevents spoofed participant join/leave events or tampered stream state mutations.
 *
 * @param {{ authHeader?: string, rawBody?: Buffer | string }} params
 * @returns {{ event: string, room?: any, participant?: any, track?: any }}
 */
export const verifyLiveKitWebhook = ({ authHeader = "", rawBody }) => {
  const { apiKey, apiSecret } = getLiveKitConfig();

  const token = String(authHeader || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    throw new AppError("Missing LiveKit webhook Authorization header", HTTP_STATUS.UNAUTHORIZED);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, apiSecret, {
      algorithms: ["HS256"],
      issuer: apiKey,
    });
  } catch (error) {
    throw new AppError(
      `Invalid LiveKit webhook signature: ${error.message}`,
      HTTP_STATUS.UNAUTHORIZED
    );
  }

  const bodyBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody || {}), "utf8");

  const digestBase64 = crypto.createHash("sha256").update(bodyBuffer).digest("base64");
  const digestBase64Url = crypto.createHash("sha256").update(bodyBuffer).digest("base64url");
  const digestHex = crypto.createHash("sha256").update(bodyBuffer).digest("hex");

  const claimedSha = String(/** @type {any} */ (decoded)?.sha256 || "");
  const matches =
    safeEqualString(claimedSha, digestBase64) ||
    safeEqualString(claimedSha, digestBase64Url) ||
    safeEqualString(claimedSha, digestHex);

  if (!matches) {
    throw new AppError(
      "LiveKit webhook SHA-256 body integrity verification failed",
      HTTP_STATUS.UNAUTHORIZED
    );
  }

  try {
    return JSON.parse(bodyBuffer.toString("utf8"));
  } catch {
    throw new AppError("Malformed JSON webhook body", HTTP_STATUS.BAD_REQUEST);
  }
};
