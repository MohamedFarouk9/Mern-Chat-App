// CORS Middleware Configuration
// Controls which origins can access the API and Socket.IO

import cors from "cors";
import logger from "../utils/logger.js";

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

export const getCorsOptions = () => {
  return {
    origin(origin, callback) {
      const allowedOrigins = getAllowedOrigins();

      // Allow requests with no origin (curl, mobile apps, server-to-server)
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

export const corsMiddleware = () => {
  logger.info("CORS middleware initialized");
  return cors(getCorsOptions());
};

export const getCorsConfig = getCorsOptions;
