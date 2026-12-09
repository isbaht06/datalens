// Loads environment variables once and exposes a validated, read-only config.
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// quiet: true stops dotenv from printing a log line on every start.
dotenv.config({ quiet: true });

// The server/ folder, found from this file's own location (server/src/config/env.js).
// Using it instead of the terminal's working folder means uploads always land in the same place.
const serverRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

/** Reads a positive number from the environment, or returns the fallback. */
function readPositiveNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    // Fail fast with a clear message instead of running with a bad setting.
    throw new Error(
      `Invalid environment variable ${name}: "${raw}" must be a positive number.`,
    );
  }
  return value;
}

/** Reads a positive integer, with an optional maximum value. */
function readPositiveInteger(name, fallback, max = Infinity) {
  const value = readPositiveNumber(name, fallback);

  if (!Number.isSafeInteger(value) || value > max) {
    throw new Error(
      `Invalid environment variable ${name}: "${process.env[name]}" must be a positive integer${Number.isFinite(max) ? ` between 1 and ${max}` : ""}.`,
    );
  }

  return value;
}

export const config = Object.freeze({
  nodeEnv: process.env.NODE_ENV || "development",
  port: readPositiveInteger("PORT", 5000, 65535),
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  mongodbUri: process.env.MONGODB_URI || "", // used from Day 4
  geminiApiKey: process.env.GEMINI_API_KEY || "", // server-only secret, used from Day 9
  // Gemini model (configurable because Google retires models; check it with `npm run smoke:gemini`).
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
  // Total time allowed for one question, including its server-side calculations.
  geminiTimeoutMs: readPositiveNumber("GEMINI_TIMEOUT_MS", 30000),
  // Hard limit for the dataset context sent to Gemini (characters).
  aiMaxContextChars: readPositiveNumber("AI_MAX_CONTEXT_CHARS", 24000),
  maxUploadMb: readPositiveNumber("MAX_UPLOAD_MB", 5),
  // Dataset size limits keep parsing within memory for small and medium datasets.
  maxRows: readPositiveInteger("MAX_ROWS", 100000),
  maxColumns: readPositiveInteger("MAX_COLUMNS", 200),
  // Where original uploaded files are kept (gitignored). A relative UPLOAD_DIR is resolved
  // from server/; an absolute one is used as written. Default: server/uploads.
  uploadDir: path.resolve(serverRoot, process.env.UPLOAD_DIR || "uploads"),
  // Where generated PDF reports are kept (gitignored, Day 11). Same rules as UPLOAD_DIR; default server/reports.
  reportDir: path.resolve(serverRoot, process.env.REPORT_DIR || "reports"),
  allowedExtensions: Object.freeze([".csv", ".xlsx"]),
});
