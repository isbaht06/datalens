import { AppError } from "./AppError.js";

// Errors for the dataset endpoints (list, get, rows, delete), in the same style as
// uploadErrors.js: a stable code, an HTTP status and a human-readable message.
// Usage:  throw datasetError('DATASET_NOT_FOUND');
// uploadErrors.js stays dedicated to upload validation.
//
// STORED_FILE_MISSING (404) is built by services/storage/fileStorage.js (Step 6)
// and is intentionally not repeated here.

const DEFINITIONS = {
  INVALID_DATASET_ID: {
    status: 400,
    message: () => "The dataset id is not valid.",
  },
  INVALID_PAGINATION: {
    status: 400,
    // `detail` says which rule failed, e.g. "limit must be at most 100."
    message: ({ detail = "Use whole numbers for page and limit." } = {}) =>
      `Invalid pagination parameters. ${detail}`,
  },
  DATASET_NOT_FOUND: {
    status: 404,
    message: () =>
      "No dataset was found with that id. It may have been deleted.",
  },
  STORED_FILE_UNREADABLE: {
    status: 500,
    // Friendly text only: the technical detail is logged on the server, never sent.
    message: () =>
      "The stored file for this dataset could not be read. Try uploading the file again.",
  },
  DATABASE_UNAVAILABLE: {
    status: 503,
    // Same text datasetService.js has used since Step 7.
    message: () =>
      "The database is not available right now. Please try again in a moment.",
  },
};

export const DATASET_ERROR_CODES = Object.freeze(Object.keys(DEFINITIONS));

/** Builds an AppError for a known dataset error code. `params` fills in the message. */
export function datasetError(code, params = {}) {
  const definition = DEFINITIONS[code];
  if (!definition) {
    throw new Error(`Unknown dataset error code: ${code}`);
  }
  return new AppError(definition.status, code, definition.message(params));
}
