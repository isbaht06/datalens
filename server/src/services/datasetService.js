import mongoose from "mongoose";
import { config } from "../config/env.js";
import { isDatabaseConnected } from "../config/database.js";
import { Dataset } from "../models/Dataset.js";
import { AppError } from "../utils/AppError.js";
import { deleteOriginalFile, saveOriginalFile } from "./storage/fileStorage.js";

// Dataset service: saves an uploaded, already-parsed dataset (decisions D29, D30, D31).
// The model, the storage folder and the connection check can be replaced, so tests run
// without MongoDB. In production the defaults are used.

const MAX_ORIGINAL_NAME_LENGTH = 255; // same limit as the Dataset model

// Error names that mean "the database could not be reached" (not a bug in our data).
const CONNECTION_ERROR_NAMES = new Set([
  "MongoServerSelectionError",
  "MongooseServerSelectionError",
  "MongoNetworkError",
  "MongoNetworkTimeoutError",
]);

function isConnectionProblem(error) {
  return (
    CONNECTION_ERROR_NAMES.has(error?.name) ||
    /buffering timed out/i.test(error?.message ?? "")
  );
}

function databaseUnavailable() {
  return new AppError(
    503,
    "DATABASE_UNAVAILABLE",
    "The database is not available right now. Please try again in a moment.",
  );
}

// Cleanup must never hide the real error, so a failed cleanup is only logged.
async function removeStoredFile(storedFileName, baseDir) {
  try {
    await deleteOriginalFile(storedFileName, baseDir);
  } catch (cleanupError) {
    console.error(
      `Could not remove stored file ${storedFileName}: ${cleanupError.message}`,
    );
  }
}

export function createDatasetService({
  model = Dataset,
  baseDir = config.uploadDir,
  isConnected = isDatabaseConnected,
} = {}) {
  return {
    /**
     * Saves the original file unchanged, then the Dataset record.
     * If the record cannot be saved, the file is deleted again.
     * @returns {Promise<{datasetId: string, status: string, createdAt: Date}>}
     */
    async createDataset({ originalName, sizeBytes, buffer, parsed, limits }) {
      // Fail early, before anything is written, when the database is down.
      if (!isConnected()) throw databaseUnavailable();

      const id = new mongoose.Types.ObjectId(); // becomes the dataset ID everywhere
      const storedFileName = await saveOriginalFile(
        { datasetId: id, fileType: parsed.fileType, buffer },
        baseDir,
      );

      try {
        const record = new model({
          _id: id,
          // Display text only; the stored file name never comes from it (D30).
          originalName: String(originalName)
            .trim()
            .slice(0, MAX_ORIGINAL_NAME_LENGTH),
          storedFileName,
          fileType: parsed.fileType,
          sheetName: parsed.sheetName,
          sheetNames: parsed.sheetNames,
          sizeBytes,
          rowCount: parsed.rowCount,
          columnCount: parsed.columnCount,
          columns: parsed.columns,
          limits: { maxRows: limits.maxRows, maxColumns: limits.maxColumns },
        });
        await record.save();
        return {
          datasetId: String(record._id),
          status: record.status,
          createdAt: record.createdAt,
        };
      } catch (error) {
        await removeStoredFile(storedFileName, baseDir); // no orphan file after a failed save
        throw isConnectionProblem(error) ? databaseUnavailable() : error;
      }
    },
  };
}
