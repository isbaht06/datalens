import { datasetError } from "../utils/datasetErrors.js";

// Small database guards shared by datasetService.js and analysisService.js
// (moved out of datasetService.js on Day 5 so both services apply the same rules).

const DATASET_ID_PATTERN = /^[a-f0-9]{24}$/; // an ObjectId in text form

// Error names that mean "the database could not be reached" (not a bug in our data).
const CONNECTION_ERROR_NAMES = new Set([
  "MongoServerSelectionError",
  "MongooseServerSelectionError",
  "MongoNetworkError",
  "MongoNetworkTimeoutError",
]);

export function isConnectionProblem(error) {
  return (
    CONNECTION_ERROR_NAMES.has(error?.name) ||
    /buffering timed out/i.test(error?.message ?? "")
  );
}

/** Runs one database operation and turns "cannot reach the database" into a 503. */
export async function run(operation) {
  try {
    return await operation();
  } catch (error) {
    throw isConnectionProblem(error)
      ? datasetError("DATABASE_UNAVAILABLE")
      : error;
  }
}

/** A bad id is rejected before anything else, so it never reaches the database. */
export function requireValidId(id) {
  if (typeof id !== "string" || !DATASET_ID_PATTERN.test(id)) {
    throw datasetError("INVALID_DATASET_ID");
  }
}
