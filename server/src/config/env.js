// Loads environment variables once and exposes a validated, read-only config.
import dotenv from 'dotenv';

// quiet: true stops dotenv from printing a log line on every start.
dotenv.config({ quiet: true });

/** Reads a positive number from the environment, or returns the fallback. */
function readPositiveNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    // Fail fast with a clear message instead of running with a bad setting.
    throw new Error(`Invalid environment variable ${name}: "${raw}" must be a positive number.`);
  }
  return value;
}

export const config = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: readPositiveNumber('PORT', 5000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || '', // used from Day 4
  geminiApiKey: process.env.GEMINI_API_KEY || '', // server-only secret, used from Day 9
  maxUploadMb: readPositiveNumber('MAX_UPLOAD_MB', 5),
    // Dataset size limits keep parsing within memory for small and medium datasets.
  maxRows: readPositiveNumber('MAX_ROWS', 100000),
  maxColumns: readPositiveNumber('MAX_COLUMNS', 200),
  allowedExtensions: Object.freeze(['.csv', '.xlsx']),
});