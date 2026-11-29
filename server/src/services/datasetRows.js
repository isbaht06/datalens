import { readOriginalFile } from "./storage/fileStorage.js";
import { getParserCreator } from "./parsing/parserSelector.js";
import { datasetError } from "../utils/datasetErrors.js";
import { paginate } from "../utils/pagination.js";

// Reads one page of a dataset's REAL rows (decisions D29 and D41).
//
// MongoDB keeps only metadata, so the rows are re-read from the stored original file with
// the same Factory Method parsers used at upload time. The worksheet and the limits come
// from the saved record, never from the current .env, so older datasets still reopen if
// the configured limits change later.

/**
 * Re-reads the stored original file of a dataset and checks it still matches its record.
 * Shared by the rows endpoint and the analysis (Day 5), so both see exactly the same data.
 * @returns {Promise<object>} the parsed dataset: { sheetName, rowCount, columnCount, columns, rows, ... }
 * @throws STORED_FILE_MISSING (404) or STORED_FILE_UNREADABLE (500)
 */
export async function parseStoredDataset(record, { baseDir, logger = console } = {}) {
  // Throws STORED_FILE_MISSING (404) when the file is gone. That error passes through as is.
  const buffer = await readOriginalFile(record.storedFileName, baseDir);

  let parsed;
  try {
    const creator = getParserCreator(`.${record.fileType}`); // Factory Method
    parsed = creator.parseFile(
      { buffer, sheet: record.sheetName ?? undefined },
      { maxRows: record.limits.maxRows, maxColumns: record.limits.maxColumns },
    );
  } catch (error) {
    // The file no longer parses (damaged, replaced, or outside its stored limits).
    logger.error(
      `Stored file of dataset ${record._id} could not be re-read: ${error.message}`,
    );
    throw datasetError("STORED_FILE_UNREADABLE");
  }

  // The file must still match what was saved at upload time; otherwise never show its rows.
  if (
    parsed.rowCount !== record.rowCount ||
    parsed.columnCount !== record.columnCount
  ) {
    logger.error(
      `Stored file of dataset ${record._id} does not match its record: ` +
        `record has ${record.rowCount} rows x ${record.columnCount} columns, ` +
        `file has ${parsed.rowCount} x ${parsed.columnCount}.`,
    );
    throw datasetError("STORED_FILE_UNREADABLE");
  }
  return parsed;
}

/**
 * @param {object} record  Dataset record (Mongoose document or plain object) with
 *   _id, storedFileName, fileType, sheetName, limits, rowCount and columnCount.
 * @param {{page: number, limit: number}} paging  Already validated (see utils/pagination.js).
 * @param {{baseDir?: string, logger?: {error: Function}}} [options]  Tests pass a temporary
 *   folder and a quiet logger. Production uses the configured upload folder and console.
 * @returns {Promise<{sheetName: string|null, page: number, limit: number,
 *   totalRows: number, totalPages: number, rows: Array<{rowNumber: number, values: Array}>}>}
 */
export async function loadDatasetRows(
  record,
  { page, limit },
  { baseDir, logger = console } = {},
) {
  const parsed = await parseStoredDataset(record, { baseDir, logger });

  const { totalItems, totalPages, skip } = paginate({
    page,
    limit,
    totalItems: parsed.rowCount,
  });
  const rows = parsed.rows
    .slice(skip, skip + limit) // a page past the end simply gives an empty list
    .map((values, offset) => ({ rowNumber: skip + offset + 1, values }));

  return {
    sheetName: parsed.sheetName,
    page,
    limit,
    totalRows: totalItems,
    totalPages,
    rows,
  };
}
