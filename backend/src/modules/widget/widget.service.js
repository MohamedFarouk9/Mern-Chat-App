// Embeddable Chat & Live Widget Domain Service
// Powers external `<script src="/api/widget/sdk.js">` integrations and `/embed` iframes
// with bounded 100-message Redis/memory buffers, `clientMessageId` idempotency, and Socket.IO broadcasts.

import mongoose from "mongoose";
import Channel from "../guilds/channel.model.js";
import ChannelMessage from "../guilds/channelMessage.model.js";
import { SOCKET_EVENTS } from "../../config/constants.js";
import { getRedisClient, isRedisReady } from "../../infra/redis.js";
import {
  getIdempotentRecord,
  saveIdempotentRecord,
} from "../../infra/idempotency.js";
import logger from "../../infra/logger.js";

const MAX_WIDGET_BUFFER = 100;
const WIDGET_TTL_SECONDS = 86400;

const SHOWCASE_WIDGET_ROOMS = {
  "pulsemesh-general": {
    title: "PulseMesh Community Chat",
    topic: "Embeddable real-time chat powered by Socket.IO + Redis",
    seedMessages: [
      {
        _id: "w-seed-1",
        senderName: "PulseMesh Bot",
        guestName: "PulseMesh Bot",
        content:
          "Welcome! This chat is running inside the isolated `/embed` widget synced over WebSockets.",
        createdAt: new Date(Date.now() - 120_000).toISOString(),
      },
    ],
  },
  "pulsemesh-live-stage": {
    title: "PulseMesh Live Stage Q&A",
    topic: "Real-time audience chat synced alongside LiveKit WebRTC streams",
    seedMessages: [
      {
        _id: "w-seed-2",
        senderName: "Mohamed (Host)",
        guestName: "Mohamed (Host)",
        content:
          "Live Stage Q&A is open — embed this feed in any external site with 1 script tag!",
        createdAt: new Date(Date.now() - 60_000).toISOString(),
      },
    ],
  },
};

/** @type {Map<string, Array<Record<string, any>>>} */
const memoryWidgetRooms = new Map();

const widgetMetrics = {
  sdkLoads: 0,
  widgetReads: 0,
  widgetMessagesSent: 0,
};

const widgetRedisKey = (widgetKey) => `widget:room:${widgetKey}:messages`;

export const incrementSdkLoads = () => {
  widgetMetrics.sdkLoads += 1;
};

/**
 * Generates the universal zero-dependency browser SDK script served at `GET /api/widget/sdk.js`.
 * Reads `data-widget-key`, `data-app-url`, `data-theme`, `data-position`, and `data-title`
 * and exposes `window.PulseMeshWidget` (`open`, `close`, `toggle`, `setTheme`, `identify`).
 *
 * @param {string} [defaultAppUrl] - Frontend base URL hosting `/embed`.
 * @returns {string} Valid browser JavaScript SDK source.
 */
export const renderWidgetSdkScript = (
  defaultAppUrl = process.env.FRONTEND_URL || "http://localhost:5173"
) => {
  const safeDefaultUrl = JSON.stringify(String(defaultAppUrl).replace(/\/$/, ""));
  return `/* PulseMesh Universal Embeddable Chat & Live Widget SDK (v1.0) */
(function (global) {
  if (global.__pulsemeshWidgetLoaded) return;
  global.__pulsemeshWidgetLoaded = true;

  var scriptEl = global.document.currentScript;
  var widgetKey = (scriptEl && scriptEl.getAttribute("data-widget-key")) || "pulsemesh-live-stage";
  var appUrl = ((scriptEl && scriptEl.getAttribute("data-app-url")) || ${safeDefaultUrl}).replace(/\\/$/, "");
  var theme = (scriptEl && scriptEl.getAttribute("data-theme")) || "dark";
  var position = (scriptEl && scriptEl.getAttribute("data-position")) || "right";
  var title = (scriptEl && scriptEl.getAttribute("data-title")) || "PulseMesh Live";

  var isOpen = false;
  var iframe = null;
  var container = null;
  var launcher = null;
  var badge = null;
  var unreadCount = 0;

  function buildEmbedUrl() {
    var params = new URLSearchParams({
      key: widgetKey,
      theme: theme,
      title: title,
      parentOrigin: global.location.origin
    });
    return appUrl + "/embed?" + params.toString();
  }

  function postToIframe(type, payload) {
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.postMessage({ source: "pulsemesh-host", type: type, payload: payload || {} }, appUrl);
  }

  function updateBadge(count) {
    unreadCount = Math.max(0, Number(count) || 0);
    if (!badge) return;
    if (unreadCount > 0 && !isOpen) {
      badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
      badge.style.display = "flex";
    } else {
      badge.style.display = "none";
    }
  }

  function ensureMounted() {
    if (container || !global.document.body) return;
    var sideStyle = position === "left" ? "left:20px;" : "right:20px;";

    container = global.document.createElement("div");
    container.id = "pulsemesh-widget-root";
    container.style.cssText = "position:fixed;bottom:84px;" + sideStyle + "width:380px;max-width:calc(100vw - 24px);height:540px;max-height:calc(100vh - 110px);border-radius:18px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.45);border:1px solid rgba(148,163,184,0.22);z-index:2147483000;display:none;background:#0b0f19;";

    iframe = global.document.createElement("iframe");
    iframe.src = buildEmbedUrl();
    iframe.title = title;
    iframe.allow = "microphone; camera; display-capture";
    iframe.style.cssText = "width:100%;height:100%;border:0;";
    container.appendChild(iframe);

    launcher = global.document.createElement("button");
    launcher.type = "button";
    launcher.setAttribute("aria-label", "Toggle " + title);
    launcher.style.cssText = "position:fixed;bottom:20px;" + sideStyle + "width:54px;height:54px;border-radius:9999px;border:none;cursor:pointer;z-index:2147483001;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;font-weight:800;font-family:system-ui,sans-serif;font-size:15px;box-shadow:0 12px 30px rgba(79,70,229,0.45);display:flex;align-items:center;justify-content:center;";
    launcher.textContent = "PM";

    badge = global.document.createElement("span");
    badge.style.cssText = "position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:9999px;background:#ef4444;color:#fff;font-size:11px;font-weight:700;display:none;align-items:center;justify-content:center;";
    launcher.appendChild(badge);

    launcher.addEventListener("click", function () { api.toggle(); });

    global.document.body.appendChild(container);
    global.document.body.appendChild(launcher);
  }

  global.addEventListener("message", function (event) {
    if (event.origin !== appUrl) return;
    var data = event.data || {};
    if (data.source !== "pulsemesh-widget") return;
    if (data.type === "pulsemesh:close") api.close();
    if (data.type === "pulsemesh:unread") updateBadge((data.payload && data.payload.count) || 0);
  });

  var api = {
    open: function () {
      ensureMounted();
      isOpen = true;
      container.style.display = "block";
      updateBadge(0);
      postToIframe("pulsemesh:open", {});
    },
    close: function () {
      isOpen = false;
      if (container) container.style.display = "none";
      postToIframe("pulsemesh:close", {});
    },
    toggle: function () {
      if (isOpen) api.close();
      else api.open();
    },
    setTheme: function (nextTheme) {
      theme = nextTheme === "light" ? "light" : "dark";
      postToIframe("pulsemesh:set-theme", { theme: theme });
    },
    identify: function (guestName) {
      postToIframe("pulsemesh:identify", { guestName: guestName });
    },
    sendMessage: function (content) {
      postToIframe("pulsemesh:send-message", { content: content });
    }
  };

  global.PulseMeshWidget = api;
  if (global.document.readyState === "loading") {
    global.document.addEventListener("DOMContentLoaded", ensureMounted);
  } else {
    ensureMounted();
  }
})(window);
`;
};

/**
 * Retrieves recent messages & room metadata for an embedded `widgetKey`.
 * Supports both built-in showcase rooms (`pulsemesh-general`, `pulsemesh-live-stage`)
 * and live MongoDB Guild channels when MongoDB is connected.
 *
 * @param {string} widgetKey
 * @returns {Promise<{ widgetKey: string, title: string, topic: string, messages: Array<Record<string, any>> }>}
 */
export const getWidgetChannelFeed = async (widgetKey) => {
  const cleanKey = String(widgetKey || "pulsemesh-general").trim();
  widgetMetrics.widgetReads += 1;

  if (
    mongoose.connection.readyState === 1 &&
    mongoose.Types.ObjectId.isValid(cleanKey)
  ) {
    const channel = await Channel.findById(cleanKey).select("name topic type").lean();
    if (channel) {
      const docs = await ChannelMessage.find({ channelId: cleanKey })
        .populate("senderId", "username firstName lastName")
        .sort({ seq: -1 })
        .limit(40)
        .lean();

      return {
        widgetKey: cleanKey,
        title: `#${channel.name}`,
        topic: channel.topic || "Embedded PulseMesh Channel",
        messages: docs.reverse().map((m) => ({
          _id: m._id,
          senderName: m.senderId
            ? `${m.senderId.firstName || ""} ${m.senderId.lastName || ""}`.trim() ||
              m.senderId.username
            : "Member",
          content: m.content,
          createdAt: m.createdAt,
        })),
      };
    }
  }

  const preset = SHOWCASE_WIDGET_ROOMS[cleanKey] || {
    title: `PulseMesh Room (${cleanKey})`,
    topic: "Real-time embedded chat feed",
    seedMessages: [],
  };

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const rawList = await redis?.lrange(widgetRedisKey(cleanKey), 0, MAX_WIDGET_BUFFER - 1);
      if (Array.isArray(rawList) && rawList.length > 0) {
        return {
          widgetKey: cleanKey,
          title: preset.title,
          topic: preset.topic,
          messages: rawList.map((item) => JSON.parse(item)).reverse(),
        };
      }
    } catch (error) {
      logger.warn("Widget Redis read error", { widgetKey: cleanKey, message: error.message });
    }
  }

  if (!memoryWidgetRooms.has(cleanKey)) {
    memoryWidgetRooms.set(
      cleanKey,
      preset.seedMessages.map((m) => ({ ...m }))
    );
  }

  return {
    widgetKey: cleanKey,
    title: preset.title,
    topic: preset.topic,
    messages: [...(memoryWidgetRooms.get(cleanKey) || [])],
  };
};

/**
 * Posts a guest message into an embedded `widgetKey` room with `clientMessageId` deduplication
 * and broadcasts `widget:message` to every viewer subscribed to `widget:<widgetKey>`.
 *
 * @param {{ widgetKey: string, guestName?: string, content: string, clientMessageId?: string, io?: import("socket.io").Server | null }} params
 * @returns {Promise<Record<string, any>>}
 */
export const postWidgetMessage = async ({
  widgetKey,
  guestName = "Guest",
  content,
  clientMessageId = undefined,
  io = null,
}) => {
  const cleanKey = String(widgetKey || "pulsemesh-general").trim();
  const safeGuest = String(guestName || "Guest").trim() || "Guest";

  if (clientMessageId) {
    const existing = await getIdempotentRecord("widget", cleanKey, clientMessageId);
    if (existing) {
      return { ...existing, deduplicated: true };
    }
  }

  const msg = {
    _id: `wmsg-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    widgetKey: cleanKey,
    senderName: safeGuest,
    guestName: safeGuest,
    content: String(content).trim(),
    ...(clientMessageId ? { clientMessageId } : {}),
    createdAt: new Date().toISOString(),
  };

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const key = widgetRedisKey(cleanKey);
      await redis?.lpush(key, JSON.stringify(msg));
      await redis?.ltrim(key, 0, MAX_WIDGET_BUFFER - 1);
      await redis?.expire(key, WIDGET_TTL_SECONDS);
    } catch (error) {
      logger.warn("Widget Redis write error", { widgetKey: cleanKey, message: error.message });
    }
  }

  if (!memoryWidgetRooms.has(cleanKey)) {
    const preset = SHOWCASE_WIDGET_ROOMS[cleanKey];
    memoryWidgetRooms.set(
      cleanKey,
      preset ? preset.seedMessages.map((m) => ({ ...m })) : []
    );
  }
  const buf = memoryWidgetRooms.get(cleanKey);
  buf.push(msg);
  if (buf.length > MAX_WIDGET_BUFFER) {
    buf.splice(0, buf.length - MAX_WIDGET_BUFFER);
  }

  widgetMetrics.widgetMessagesSent += 1;
  if (clientMessageId) {
    await saveIdempotentRecord("widget", cleanKey, clientMessageId, msg);
  }

  if (io) {
    io.to(`widget:${cleanKey}`).emit(SOCKET_EVENTS.WIDGET_MESSAGE, msg);
  }

  return msg;
};

/**
 * Returns aggregated widget metrics for `/api/metrics` and Prometheus `/metrics`.
 *
 * @returns {{ activeWidgetRooms: number, sdkLoads: number, widgetReads: number, widgetMessagesSent: number }}
 */
export const getWidgetMetrics = () => ({
  activeWidgetRooms: memoryWidgetRooms.size,
  ...widgetMetrics,
});

/**
 * Resets in-memory widget buffers & metrics (for deterministic isolated tests).
 * @returns {void}
 */
export const resetMemoryWidgetState = () => {
  memoryWidgetRooms.clear();
  widgetMetrics.sdkLoads = 0;
  widgetMetrics.widgetReads = 0;
  widgetMetrics.widgetMessagesSent = 0;
};
