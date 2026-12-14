// Non-blocking Singleton Logger (WriteStream)
// Uses an asynchronous write stream instead of fs.appendFileSync so heavy logging
// never stalls the Node.js event loop during high-concurrency WebSocket bursts.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOG_LEVELS = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const logsDir = path.join(__dirname, "../../logs");
/** @type {fs.WriteStream | null} */
let logStream = null;

/**
 * Lazily opens and caches the append-only file write stream for application logs.
 * Attaches an error listener so disk/permission failures degrade silently without crashing Node.
 *
 * @returns {fs.WriteStream | null} Active write stream or null if creation failed.
 */
function ensureStream() {
  if (logStream && !logStream.destroyed) {
    return logStream;
  }

  try {
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    const logFile = process.env.LOG_FILE
      ? path.resolve(process.env.LOG_FILE)
      : path.join(logsDir, "app.log");

    logStream = fs.createWriteStream(logFile, { flags: "a" });
    logStream.on("error", (err) => {
      console.error("Logger stream error:", err.message);
    });
  } catch (err) {
    console.error("Failed to initialize log stream:", err.message);
    logStream = null;
  }

  return logStream;
}

/**
 * Resolves the active minimum log severity based on LOG_LEVEL or NODE_ENV.
 *
 * @returns {number} Numeric level threshold.
 */
function getCurrentLevel() {
  const configured = (process.env.LOG_LEVEL || "").toLowerCase();
  if (configured in LOG_LEVELS) {
    return LOG_LEVELS[configured];
  }
  return process.env.NODE_ENV === "development"
    ? LOG_LEVELS.debug
    : LOG_LEVELS.info;
}

/**
 * Safely serializes arbitrary structured metadata (including Error instances and circular graphs).
 *
 * @param {any} data - Value to serialize.
 * @returns {string} JSON string or empty string.
 */
function safeSerialize(data) {
  if (data === undefined || data === null || data === "") return "";

  if (data instanceof Error) {
    return JSON.stringify({
      name: data.name,
      message: data.message,
      stack: data.stack,
    });
  }

  const seen = new WeakSet();
  try {
    return JSON.stringify(data, (_key, value) => {
      if (value instanceof Error) {
        return { name: value.name, message: value.message, stack: value.stack };
      }
      if (typeof value === "object" && value !== null) {
        if (seen.has(value)) return "[Circular]";
        seen.add(value);
      }
      return value;
    });
  } catch {
    return String(data);
  }
}

/**
 * Formats and emits a log entry to console and the async file write stream.
 *
 * @param {"debug"|"info"|"warn"|"error"} levelName - Severity name.
 * @param {string} prefix - Display badge.
 * @param {string} message - Log summary message.
 * @param {any} data - Optional structured context.
 * @param {(...args: any[]) => void} consoleFn - Console output function.
 * @returns {void}
 */
function writeLog(levelName, prefix, message, data, consoleFn) {
  const level = LOG_LEVELS[levelName] ?? LOG_LEVELS.info;
  if (level < getCurrentLevel()) return;

  const timestamp = new Date().toISOString();
  const serialized = safeSerialize(data);
  const logMessage = `[${timestamp}] ${prefix}: ${message}${serialized ? ` ${serialized}` : ""}`;

  consoleFn(logMessage);

  const stream = ensureStream();
  if (stream && stream.writable) {
    stream.write(logMessage + "\n");
  }
}

/**
 * Singleton structured logger for PulseMesh.
 */
const logger = {
  /**
   * Logs informational operational events.
   * @param {string} message - Event summary.
   * @param {any} [data=""] - Optional structured context.
   * @returns {void}
   */
  info: (message, data = "") => {
    writeLog("info", "ℹ️  INFO", message, data, console.log);
  },

  /**
   * Logs operational or unexpected errors.
   * @param {string} message - Error context.
   * @param {any} [error=""] - Error object or metadata.
   * @returns {void}
   */
  error: (message, error = "") => {
    writeLog("error", "❌ ERROR", message, error, console.error);
  },

  /**
   * Logs recoverable warnings and degraded states.
   * @param {string} message - Warning summary.
   * @param {any} [data=""] - Optional metadata.
   * @returns {void}
   */
  warn: (message, data = "") => {
    writeLog("warn", "⚠️  WARN", message, data, console.warn);
  },

  /**
   * Logs verbose debugging diagnostics (suppressed in production unless LOG_LEVEL=debug).
   * @param {string} message - Debug message.
   * @param {any} [data=""] - Optional payload.
   * @returns {void}
   */
  debug: (message, data = "") => {
    writeLog("debug", "🐛 DEBUG", message, data, console.log);
  },

  /**
   * Logs milestone completion events.
   * @param {string} message - Success message.
   * @param {any} [data=""] - Optional payload.
   * @returns {void}
   */
  success: (message, data = "") => {
    writeLog("info", "✅ SUCCESS", message, data, console.log);
  },
};

/**
 * Waits for buffered log bytes to drain to disk.
 *
 * @returns {Promise<void>}
 */
export const flushLogs = () =>
  new Promise((resolve) => {
    if (!logStream || logStream.destroyed || !logStream.writable) {
      return resolve();
    }
    if (!logStream.writableNeedDrain) {
      return resolve();
    }
    logStream.once("drain", resolve);
  });

/**
 * Gracefully ends the log WriteStream during server shutdown.
 *
 * @returns {Promise<void>}
 */
export const closeLogger = () =>
  new Promise((resolve) => {
    if (!logStream || logStream.destroyed) {
      logStream = null;
      return resolve();
    }
    logStream.end(() => {
      logStream = null;
      resolve();
    });
  });

export default logger;
