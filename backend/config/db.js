// Singleton Pattern Implementation
// Ensures only ONE MongoDB connection exists throughout app lifetime
// Configures pooling, timeouts, and clean shutdown

import mongoose from "mongoose";
import logger from "../utils/logger.js";

let isConnected = false;
let listenersAttached = false;

const connectDB = async () => {
  if (isConnected && mongoose.connection.readyState === 1) {
    logger.info("Using existing MongoDB connection");
    return mongoose.connection;
  }

  const { MONGO_URI, NODE_ENV, MONGO_DB_NAME } = process.env;

  if (!MONGO_URI) {
    throw new Error("MONGO_URI is not defined in environment variables");
  }

  logger.info(`Connecting to MongoDB in ${NODE_ENV || "development"} mode...`);

  const conn = await mongoose.connect(MONGO_URI, {
    dbName: MONGO_DB_NAME || "myDatabase",
    maxPoolSize: 50,
    minPoolSize: 5,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  });

  isConnected = true;
  logger.info(`✅ MongoDB connected successfully on ${conn.connection.host}`);

  if (!listenersAttached) {
    listenersAttached = true;

    mongoose.connection.on("disconnected", () => {
      logger.warn("⚠️ MongoDB disconnected!");
      isConnected = false;
    });

    mongoose.connection.on("reconnected", () => {
      logger.info("✅ MongoDB reconnected");
      isConnected = true;
    });

    mongoose.connection.on("error", (err) => {
      logger.error(`❌ MongoDB connection error: ${err.message}`);
      isConnected = false;
    });
  }

  return conn;
};

/**
 * Drops the legacy broken unique multikey index on conversations.participants if present.
 */
export const dropStaleConversationIndex = async () => {
  try {
    if (mongoose.connection.readyState !== 1) return;
    await mongoose.connection
      .collection("conversations")
      .dropIndex("unique_participants_direct_chat");
    logger.info("Dropped legacy unique_participants_direct_chat index");
  } catch (error) {
    // 27 = IndexNotFound, 26 = NamespaceNotFound
    if (error.code === 27 || error.code === 26 || /index not found|ns not found/i.test(error.message)) {
      return;
    }
    logger.warn("Could not drop legacy conversation index", { message: error.message });
  }
};

export const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    isConnected = false;
    logger.info("MongoDB disconnected cleanly");
  }
};

export default connectDB;
