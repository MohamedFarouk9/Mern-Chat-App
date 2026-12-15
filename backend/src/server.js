// PulseMesh Server Entrypoint
// Boots environment config, MongoDB pool, Redis backbone, rate limiters,
// Express 5 HTTP app, Socket.IO gateway, and graceful SIGINT/SIGTERM shutdown.

import "./config/loadEnv.js";
import http from "http";
import validateEnv from "./config/envConfig.js";
import connectDB, { disconnectDB, dropStaleConversationIndex } from "./infra/mongo.js";
import { closeRedis, initRedis } from "./infra/redis.js";
import { closeQueues, initQueues } from "./infra/queue.js";
import { configureRateLimitersWithRedis } from "./shared/middleware/rateLimiter.js";
import { stopMetricsMonitor } from "./infra/metrics.js";
import logger, { closeLogger } from "./infra/logger.js";
import { flushAllCoalescers } from "./gateway/backpressureEngine.js";
import { initSocket } from "./gateway/socketGateway.js";
import { createApp, getInstanceId, setServerDraining } from "./app.js";

validateEnv();

await connectDB();
await dropStaleConversationIndex();
await initRedis();
await initQueues();
configureRateLimitersWithRedis();

const app = createApp();
const server = http.createServer(app);
const io = await initSocket(server);
app.set("io", io);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  logger.info(`🚀 PulseMesh server [${getInstanceId()}] running on port ${PORT}`);
});

let isShuttingDown = false;

/**
 * Gracefully drains active HTTP/WebSocket connections and closes DB/Redis/log handles.
 * Marks readiness draining first so Nginx stops routing new requests immediately.
 *
 * @param {string} signal - OS termination signal ('SIGINT' | 'SIGTERM').
 * @returns {Promise<void>}
 */
const shutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  setServerDraining(true);

  logger.info(`[${getInstanceId()}] Received ${signal}. Starting graceful drain & shutdown...`);

  const forceTimer = setTimeout(() => {
    logger.error("Forced shutdown after 10s timeout");
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    stopMetricsMonitor();
    flushAllCoalescers();
    await new Promise((resolve) => io.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
    await closeQueues();
    await disconnectDB();
    await closeRedis();
    await closeLogger();
    clearTimeout(forceTimer);
    process.exit(0);
  } catch (error) {
    logger.error("Error during graceful shutdown", error);
    process.exit(1);
  }
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
