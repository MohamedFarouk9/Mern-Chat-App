// Unified CORS Policy Middleware
// Shared between Express HTTP routes and Socket.IO WebSocket handshakes.

import cors from "cors";
import logger from "../../infra/logger.js";

/**
 * Builds the normalized list of allowed origins from FRONTEND_URL, CORS_ORIGINS,
 * and standard local development ports in non-production environments.
 *
 * @returns {string[]} Normalized origin URLs without trailing slashes.
 */
function getAllowedOrigins() {
  const origins = new Set();

  if (process.env.FRONTEND_URL) {
    origins.add(process.env.FRONTEND_URL.trim().replace(/\/$/, ""));
  }

  if (process.env.CORS_ORIGINS) {
    process.env.CORS_ORIGINS.split(",")
      .map((o) => o.trim().replace(/\/$/, ""))
      .filter(Boolean)
      .forEach((o) => origins.add(o));
  }

  if (process.env.NODE_ENV !== "production") {
    [
      "http://localhost:3000",
      "http://localhost:5173",
      "http://127.0.0.1:3000",
      "http://127.0.0.1:5173",
    ].forEach((o) => origins.add(o));
  }

  return Array.from(origins);
}

/**
 * Generates CORS options consumed by both Express `cors()` and Socket.IO `Server`.
 *
 * @returns {import("cors").CorsOptions} Configured CORS options object.
 */
export const getCorsOptions = () => {
  return {
    origin(origin, callback) {
      const allowedOrigins = getAllowedOrigins();

      if (!origin) {
        return callback(null, true);
      }

      const normalized = origin.replace(/\/$/, "");
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }

      logger.warn(`CORS blocked request from origin: ${origin}`);
      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "Accept",
      "Origin",
    ],
    credentials: true,
    maxAge: 3600,
    optionsSuccessStatus: 200,
  };
};

/**
 * Express middleware factory applying PulseMesh CORS policy.
 *
 * @returns {import("express").RequestHandler}
 */
export const corsMiddleware = () => {
  logger.info("CORS middleware initialized");
  return cors(getCorsOptions());
};

/** Alias preserved for backward compatibility. */
export const getCorsConfig = getCorsOptions;
