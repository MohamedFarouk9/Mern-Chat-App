// Logger utility - SINGLETON PATTERN (Non-blocking WriteStream)
// Single instance of logger used throughout entire application
// Provides consistent logging format with timestamps, levels, and safe serialization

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

const logsDir = path.join(__dirname, "../logs");
let logStream = null;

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

function getCurrentLevel() {
  const configured = (process.env.LOG_LEVEL || "").toLowerCase();
  if (configured in LOG_LEVELS) {
    return LOG_LEVELS[configured];
  }
  return process.env.NODE_ENV === "development" ? LOG_LEVELS.debug : LOG_LEVELS.info;
}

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
    return JSON.stringify(data, (key, value) => {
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

const logger = {
  info: (message, data = "") => {
    writeLog("info", "ℹ️  INFO", message, data, console.log);
  },

  error: (message, error = "") => {
    writeLog("error", "❌ ERROR", message, error, console.error);
  },

  warn: (message, data = "") => {
    writeLog("warn", "⚠️  WARN", message, data, console.warn);
  },

  debug: (message, data = "") => {
    writeLog("debug", "🐛 DEBUG", message, data, console.log);
  },

  success: (message, data = "") => {
    writeLog("info", "✅ SUCCESS", message, data, console.log);
  },
};

export const flushLogs = () =>
  new Promise((resolve) => {
    if (!logStream || logStream.destroyed || !logStream.writable) {
      return resolve();
    }
    logStream.once("drain", resolve);
    if (!logStream.writableNeedDrain) {
      resolve();
    }
  });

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
