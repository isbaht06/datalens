import mongoose from "mongoose";
import { config } from "./env.js";

// Database connection for DataLens (MongoDB Atlas through Mongoose).
// Kept out of app.js on purpose: tests build the app without a database

// Fail within 10 seconds instead of Mongoose's default of 30 when Atlas is unreachable
// (wrong password, IP not allowed, no internet).
const SERVER_SELECTION_TIMEOUT_MS = 10000;

/**
 * Connects to MongoDB Atlas using MONGODB_URI from server/.env.
 * Throws a readable Error if the URI is missing or the connection fails.
 */
export async function connectDatabase() {
  if (!config.mongodbUri) {
    throw new Error(
      "MONGODB_URI is empty. Set it in server/.env (see server/.env.example).",
    );
  }

  try {
    await mongoose.connect(config.mongodbUri, {
      serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
    });
  } catch (error) {
    // Never print the URI: it contains the database password.
    throw new Error(`Could not connect to MongoDB: ${error.message}`);
  }

  return mongoose.connection;
}

/** Closes the connection (used on shutdown). Safe to call when not connected. */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

/** True while the connection is open (readyState 1 = connected). */
export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

/** Human-readable connection state for the health endpoint. */
export function getDatabaseState() {
  // Mongoose readyState: 0 disconnected, 1 connected, 2 connecting, 3 disconnecting.
  const states = ["disconnected", "connected", "connecting", "disconnecting"];
  return states[mongoose.connection.readyState] ?? "unknown";
}
