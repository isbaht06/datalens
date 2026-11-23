import { AppError } from "./AppError.js";

// One place for every upload/validation error: a stable code, an HTTP status and a
// human-readable message. Usage:  throw uploadError('EMPTY_FILE');
// It builds the existing Day 1 AppError(statusCode, code, message); nothing else changes.

const formatNumber = (value) => Number(value).toLocaleString("en-US");

// Keeps user-supplied text (such as a sheet name) short inside messages.
const shorten = (text, max = 60) => {
  const value = String(text ?? "");
  return value.length > max ? `${value.slice(0, max)}…` : value;
};

const DEFINITIONS = {
  NO_FILE: {
    status: 400,
    message: () =>
      "No file was received. Choose a .csv or .xlsx file and try again.",
  },
  FILE_TOO_LARGE: {
    status: 413,
    message: ({ maxUploadMb }) =>
      `The file is larger than the ${maxUploadMb} MB limit. Reduce the file size and try again.`,
  },
  UNSUPPORTED_FILE_TYPE: {
    status: 415,
    message: ({ extension }) =>
      extension === ".xls"
        ? "Legacy Excel (.xls) files are not supported. Open the file in Excel, save it as .xlsx, and upload it again."
        : "Unsupported file type. Please upload a CSV (.csv) or Excel (.xlsx) file.",
  },
  EMPTY_FILE: {
    status: 400,
    message: () =>
      "The file is empty. Upload a file with a header row and at least one row of data.",
  },
  INVALID_CONTENT: {
    status: 422,
    message: ({
      fileType = "data",
      detail = "It may be corrupt or saved in a different format.",
    }) =>
      `The file could not be read as a valid ${fileType.toUpperCase()} file. ${detail}`,
  },
  NO_HEADERS: {
    status: 422,
    message: () =>
      "No usable column headers were found. The first row must contain column names (not blanks, and not a row that looks like numeric data).",
  },
  NO_RECORDS: {
    status: 422,
    message: () =>
      "The file has headers but no data rows. Upload a file with at least one row of data.",
  },
  TOO_MANY_ROWS: {
    status: 422,
    message: ({ maxRows }) =>
      `The file has more than ${formatNumber(maxRows)} data rows, or an excessive number of empty rows. Remove empty rows or split the file and try again.`,
  },
  TOO_MANY_COLUMNS: {
    status: 422,
    message: ({ maxColumns }) =>
      `The file has more than ${formatNumber(maxColumns)} columns, which is the maximum.`,
  },
  SHEET_NOT_FOUND: {
    status: 400,
    message: ({ sheet }) =>
      `Worksheet "${shorten(sheet)}" was not found in this workbook.`,
  },
  INVALID_UPLOAD: {
    status: 400,
    message: () =>
      'The upload request was not valid. Send exactly one file in the "file" field.',
  },
};

export const UPLOAD_ERROR_CODES = Object.freeze(Object.keys(DEFINITIONS));

/** Builds an AppError for a known upload error code. `params` fills in the message. */
export function uploadError(code, params = {}) {
  const definition = DEFINITIONS[code];
  if (!definition) {
    throw new Error(`Unknown upload error code: ${code}`);
  }
  return new AppError(definition.status, code, definition.message(params));
}
