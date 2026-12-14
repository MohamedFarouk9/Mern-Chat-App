// Global Error Handler, AppError & 404 Catcher
// Ensures consistent JSON error payloads across all PulseMesh endpoints.

import { HTTP_STATUS } from "../../config/constants.js";
import logger from "../../infra/logger.js";

/**
 * Operational application error carrying an explicit HTTP status code.
 */
export class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message.
   * @param {number} [statusCode=500] - HTTP status code.
   */
  constructor(message, statusCode = HTTP_STATUS.INTERNAL_SERVER_ERROR) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

/**
 * Global Express error-handling middleware (must be registered last).
 * Translates Mongoose CastError, duplicate key (11000), JWT, and validation errors.
 *
 * @param {any} err - Thrown or forwarded error object.
 * @param {import("express").Request} req - Express request.
 * @param {import("express").Response} res - Express response.
 * @param {import("express").NextFunction} next - Express next callback.
 * @returns {void}
 */
export const errorHandler = (err, req, res, next) => {
  err.statusCode = err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
  err.message = err.message || "Internal Server Error";

  logger.error(`Error: ${err.message}`, { stack: err.stack });

  if (err.name === "CastError") {
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    err.message = "Invalid ID format";
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || "Resource";
    err.statusCode = HTTP_STATUS.CONFLICT;
    err.message = `${field} already exists`;
  }

  if (err.name === "JsonWebTokenError") {
    err.statusCode = HTTP_STATUS.UNAUTHORIZED;
    err.message = "Invalid token";
  }

  if (err.name === "TokenExpiredError") {
    err.statusCode = HTTP_STATUS.UNAUTHORIZED;
    err.message = "Token expired";
  }

  if (err.name === "ValidationError" && err.errors) {
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    err.message = Object.values(err.errors)
      .map((e) => e.message)
      .join(", ");
  }

  /** @type {Record<string, any>} */
  const response = {
    success: false,
    message: err.message,
    statusCode: err.statusCode,
  };

  if (process.env.NODE_ENV === "development") {
    response.error = {
      stack: err.stack,
      name: err.name,
    };
  }

  res.status(err.statusCode).json(response);
};

/**
 * Wraps an async route handler to forward rejected promises to Express `next()`.
 *
 * @param {(req: any, res: any, next: any) => Promise<any>} fn - Async controller handler.
 * @returns {import("express").RequestHandler}
 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/**
 * Express middleware catching unmatched routes and forwarding a 404 AppError.
 *
 * @param {import("express").Request} req - Express request.
 * @param {import("express").Response} res - Express response.
 * @param {import("express").NextFunction} next - Express next callback.
 * @returns {void}
 */
export const notFoundHandler = (req, res, next) => {
  const error = new AppError(
    `Route ${req.originalUrl} not found`,
    HTTP_STATUS.NOT_FOUND
  );
  next(error);
};
