// PulseMesh Express Application Factory
// Builds and configures middleware, domain module routers, readiness probes,
// and Prometheus/JSON observability endpoints without binding network ports directly.

import os from "os";
import express from "express";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import { APP_NAME, HTTP_STATUS } from "./config/constants.js";
import { corsMiddleware } from "./shared/middleware/corsMiddleware.js";
import { generalLimiter } from "./shared/middleware/rateLimiter.js";
import { errorHandler, notFoundHandler } from "./shared/middleware/errorHandler.js";
import {
  getHttpMetrics,
  metricsMiddleware,
  renderPrometheusMetrics,
} from "./infra/metrics.js";
import { getMongoStatus } from "./infra/mongo.js";
import { isRedisReady } from "./infra/redis.js";
import { getSocketMetrics } from "./gateway/socketGateway.js";
import { getOnlineUsersCount } from "./gateway/presenceService.js";
import { getBackpressureMetrics } from "./gateway/backpressureEngine.js";
import { getQueueMetrics } from "./infra/queue.js";
import { getMediaMetrics } from "./modules/media/mediaRoomState.js";
import { getForumMetrics } from "./modules/forum/forumFeedCache.js";
import { getWidgetMetrics } from "./modules/widget/widget.service.js";
import authRoutes from "./modules/auth/auth.routes.js";
import userRoutes from "./modules/users/user.routes.js";
import messageRoutes from "./modules/messaging/message.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import friendRoutes from "./modules/friends/friend.routes.js";
import guildRoutes from "./modules/guilds/guild.routes.js";
import mediaRoutes from "./modules/media/media.routes.js";
import forumRoutes from "./modules/forum/forum.routes.js";
import widgetRoutes from "./modules/widget/widget.routes.js";

/**
 * Guards `/api/metrics` and `/metrics` in production when `METRICS_TOKEN` is configured.
 *
 * @param {import("express").Request} req - Express request.
 * @param {import("express").Response} res - Express response.
 * @param {import("express").NextFunction} next - Express next callback.
 * @returns {any}
 */
function metricsAccessGuard(req, res, next) {
  const token = process.env.METRICS_TOKEN;
  if (!token || process.env.NODE_ENV !== "production") {
    return next();
  }

  const authHeader = req.headers.authorization || "";
  if (authHeader === `Bearer ${token}`) {
    return next();
  }

  return res.status(HTTP_STATUS.UNAUTHORIZED).json({
    success: false,
    message: "Unauthorized metrics access",
  });
}

let serverDraining = false;

/**
 * Returns the logical cluster node identifier for HTTP response headers,
 * readiness probes, and multi-node failover verification.
 *
 * @returns {string} Explicit `INSTANCE_ID` env var or OS hostname.
 */
export const getInstanceId = () => (process.env.INSTANCE_ID || os.hostname()).trim();

/**
 * Marks the current node as gracefully draining so `/api/ready` fails health
 * checks (`503`) and Nginx / load balancers immediately shift traffic to peers.
 *
 * @param {boolean} draining - Whether this node is shutting down.
 * @returns {void}
 */
export const setServerDraining = (draining) => {
  serverDraining = Boolean(draining);
};

/**
 * Returns whether the global server instance is currently draining.
 *
 * @returns {boolean} True when graceful shutdown is in progress.
 */
export const isServerDraining = () => serverDraining;

/**
 * Constructs and configures the PulseMesh Express 5 application.
 *
 * @param {object} [options] - Optional runtime overrides (used by multi-node tests).
 * @param {string | (() => string)} [options.instanceId] - Per-app instance identifier override.
 * @param {() => boolean} [options.isDraining] - Per-app draining predicate override.
 * @returns {import("express").Express} Configured Express application instance.
 */
export const createApp = (options = {}) => {
  const resolveInstanceId = () => {
    if (typeof options.instanceId === "function") return options.instanceId();
    if (typeof options.instanceId === "string" && options.instanceId.trim()) {
      return options.instanceId.trim();
    }
    return getInstanceId();
  };
  const resolveDraining = () =>
    typeof options.isDraining === "function" ? Boolean(options.isDraining()) : isServerDraining();

  const app = express();

  // Trust proxy headers when behind Nginx/cloud load balancers
  app.set("trust proxy", 1);

  // Observability & Security Middleware
  app.use(metricsMiddleware);
  // Stamp every HTTP response with the serving node ID for sticky routing & chaos verification
  app.use((_req, res, next) => {
    res.setHeader("X-PulseMesh-Instance", resolveInstanceId());
    next();
  });
  app.use(helmet());
  app.use(corsMiddleware());
  app.use(compression({ threshold: 1024 }));
  app.use(
    morgan(process.env.NODE_ENV === "production" ? "combined" : "dev", {
      skip: (req) =>
        req.path === "/api/health" ||
        req.path === "/api/ready" ||
        req.path === "/metrics",
    })
  );
  // Capture raw body bytes specifically for LiveKit SHA-256 webhook verification
  app.use(
    express.json({
      limit: "2mb",
      type: ["application/json", "application/webhook+json"],
      verify: (req, _res, buf) => {
        if (req.originalUrl?.startsWith("/api/media/webhook")) {
          /** @type {any} */ (req).rawBody = buf;
        }
      },
    })
  );
  app.use(express.urlencoded({ limit: "2mb", extended: true }));
  app.use(generalLimiter);

  // Domain Module Routers
  app.use("/api/auth", authRoutes);
  app.use("/api/user", userRoutes);
  app.use("/api/message", messageRoutes);
  app.use("/api/notification", notificationRoutes);
  app.use("/api/friend", friendRoutes);
  app.use("/api/guilds", guildRoutes);
  app.use("/api/media", mediaRoutes);
  app.use("/api/forum", forumRoutes);
  app.use("/api/widget", widgetRoutes);

  // Fast Liveness Probe
  app.get("/api/health", (_req, res) => {
    res.json({
      app: APP_NAME,
      instanceId: resolveInstanceId(),
      draining: resolveDraining(),
      status: "OK",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  });

  // Dependency Readiness Probe (200 when MongoDB is up and not draining, 503 otherwise)
  app.get("/api/ready", async (_req, res) => {
    const mongo = getMongoStatus();
    const redisReady = isRedisReady();
    const socket = getSocketMetrics();
    const queues = getQueueMetrics();
    const media = await getMediaMetrics();
    const draining = resolveDraining();
    const ready = mongo.connected && !draining;

    res
      .status(ready ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE)
      .json({
        app: APP_NAME,
        instanceId: resolveInstanceId(),
        draining,
        status: draining ? "DRAINING" : ready ? "READY" : "NOT_READY",
        dependencies: {
          mongodb: mongo,
          redis: {
            ready: redisReady,
            mode: redisReady ? "redis" : "memory-fallback",
          },
          socketio: {
            adapter: socket.adapterMode,
            activeSockets: socket.activeSockets,
          },
          queues: {
            driver: queues.driver,
            dlqSize: queues.dlqSize,
          },
          media: {
            activeRooms: media.activeRooms,
            activeParticipants: media.activeParticipants,
          },
        },
        timestamp: new Date().toISOString(),
      });
  });

  // Structured JSON Observability Snapshot
  app.get("/api/metrics", metricsAccessGuard, async (_req, res) => {
    const mongo = getMongoStatus();
    const redisReady = isRedisReady();
    const socketMetrics = getSocketMetrics();
    const onlineUsersCount = await getOnlineUsersCount();
    const httpMetrics = getHttpMetrics();
    const backpressure = getBackpressureMetrics();
    const queues = getQueueMetrics();
    const media = await getMediaMetrics();
    const forum = getForumMetrics();
    const widget = getWidgetMetrics();

    res.json({
      app: APP_NAME,
      instanceId: resolveInstanceId(),
      draining: resolveDraining(),
      ...httpMetrics,
      socket: socketMetrics,
      backpressure,
      queues,
      media,
      forum,
      widget,
      presence: {
        onlineUsersCount,
        backend: redisReady ? "redis" : "memory",
      },
      dependencies: {
        mongodbConnected: mongo.connected,
        redisReady,
      },
    });
  });

  // Prometheus Text Exposition Endpoint
  app.get("/metrics", metricsAccessGuard, async (_req, res) => {
    const mongo = getMongoStatus();
    const redisReady = isRedisReady();
    const socketMetrics = getSocketMetrics();
    const onlineUsersCount = await getOnlineUsersCount();
    const backpressureMetrics = getBackpressureMetrics();
    const queueMetrics = getQueueMetrics();
    const mediaMetrics = await getMediaMetrics();
    const forumMetrics = getForumMetrics();
    const widgetMetrics = getWidgetMetrics();

    const body = renderPrometheusMetrics({
      socketMetrics,
      onlineUsersCount,
      redisReady,
      mongoConnected: mongo.connected,
      backpressureMetrics,
      queueMetrics,
      mediaMetrics,
      forumMetrics,
      widgetMetrics,
      nodeDraining: resolveDraining(),
    });

    res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.send(body);
  });

  // 404 & Global Error Handler
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

export default createApp;
