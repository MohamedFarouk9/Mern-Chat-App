import "./config/loadEnv.js";
import express from "express";
import http from "http";
import helmet from "helmet";
import morgan from "morgan";
import validateEnv from "./config/envConfig.js";
import connectDB, { disconnectDB, dropStaleConversationIndex } from "./config/db.js";
import { corsMiddleware } from "./middleware/corsMiddleware.js";
import { generalLimiter } from "./middleware/rateLimiter.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import logger, { closeLogger } from "./utils/logger.js";
import { initSocket } from "./socket/index.js";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/user.js";
import messageRoutes from "./routes/message.js";
import notificationRoutes from "./routes/notification.js";
import friendRoutes from "./routes/friend.js";

// Validate core environment variables before initializing app
validateEnv();

const app = express();
const server = http.createServer(app);

// Trust proxy when deployed behind reverse proxy (Nginx, Render, Vercel, etc.)
app.set("trust proxy", 1);

// Connect to MongoDB and clean up legacy broken conversation index if present
await connectDB();
await dropStaleConversationIndex();

// Security & Core Middleware
app.use(helmet());
app.use(corsMiddleware());
app.use(
  morgan(process.env.NODE_ENV === "production" ? "combined" : "dev", {
    skip: (req) => req.path === "/api/health",
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ limit: "2mb", extended: true }));
app.use(generalLimiter);

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/message", messageRoutes);
app.use("/api/notification", notificationRoutes);
app.use("/api/friend", friendRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// 404 & Error handling (must be registered last)
app.use(notFoundHandler);
app.use(errorHandler);

// Initialize Socket.IO
const io = initSocket(server);
app.set("io", io);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  logger.info(`Server running on port ${PORT}`);
});

// Graceful Shutdown
let isShuttingDown = false;
const shutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  const forceTimer = setTimeout(() => {
    logger.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    await new Promise((resolve) => io.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
    await disconnectDB();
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
