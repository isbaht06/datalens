import { config } from "../../config/env.js";
import { uploadError } from "../../utils/uploadErrors.js";
import { buildColumns, isHeaderRowUsable } from "./columns.js";
import { isBlankCell, isBlankRow } from "./rowUtils.js";

// CREATOR in the Factory Method pattern (abstract).
//
// - createParser() is the FACTORY METHOD: each subclass returns its own kind of Parser.
// - parseFile() is shared by all formats. It calls createParser(), so the same code
//   validates CSV and Excel files without ever naming a concrete parser.

/**
 * What parseFile() returns once a file has passed every check.
 * @typedef {Object} ParsedDataset
 * @property {string} fileType        'csv' | 'xlsx'
 * @property {string|null} sheetName  Worksheet that was read (null for CSV)
 * @property {string[]} sheetNames    All worksheet names (empty for CSV)
 * @property {Array<Object>} columns  { index, name, originalName, renamed, reason }
 * @property {Array<Array<*>>} rows   Data rows, each exactly columns.length cells wide
 * @property {number} rowCount        Number of real (non-blank) records
 * @property {number} columnCount
 */

// A parser may examine at most this many raw data rows (blank rows included),
// as a multiple of the record limit. It bounds work and memory on blank-heavy files.
const SCAN_ROW_FACTOR = 2;

const defaultLimits = () => ({
  maxRows: config.maxRows,
  maxColumns: config.maxColumns,
});

export class ParserCreator {
  /** The factory method. Subclasses must return a Parser. */
  createParser() {
    throw new Error(`${this.constructor.name} must implement createParser()`);
  }

  /**
   * Validates and parses a file held in memory.
   * @param {{ buffer: Buffer, sheet?: string }} file
   * @param {{ maxRows: number, maxColumns: number }} limits
   * @returns {ParsedDataset}
   */
  parseFile({ buffer, sheet }, limits = defaultLimits()) {
    if (!buffer || buffer.length === 0) {
      throw uploadError("EMPTY_FILE");
    }

    const parser = this.createParser(); // <-- Factory Method call
    parser.verifyContent(buffer);

    const table = parser.parse(buffer, {
      sheet,
      maxRecords: limits.maxRows,
      scanLimit: limits.maxRows * SCAN_ROW_FACTOR,
    });
    return buildDataset(parser.fileType, table, limits);
  }
}

// Checks shared by every format, in a fixed order.
function buildDataset(fileType, table, limits) {
  const [headerRow, ...rawDataRows] = table.rows;

  if (!headerRow || !isHeaderRowUsable(headerRow)) {
    throw uploadError("NO_HEADERS");
  }
  if (headerRow.length > limits.maxColumns) {
    throw uploadError("TOO_MANY_COLUMNS", { maxColumns: limits.maxColumns });
  }

  // Only real records count toward the row limit; blank rows are not records.
  // `position` is the row's place after the header (blank rows included) for error messages.
  const records = [];
  rawDataRows.forEach((row, index) => {
    if (!isBlankRow(row)) records.push({ row, position: index + 1 });
  });

  // A parser that stopped early either saw more records than allowed or hit the scan limit.
  // Either way the file is too big to process safely, and no data is silently dropped.
  if (table.truncated || records.length > limits.maxRows) {
    throw uploadError("TOO_MANY_ROWS", { maxRows: limits.maxRows });
  }
  if (records.length === 0) {
    throw uploadError("NO_RECORDS");
  }

  const columns = buildColumns(headerRow);
  const rows = records.map(({ row, position }) =>
    fitRow(row, columns.length, position, fileType),
  );

  return {
    fileType,
    sheetName: table.sheetName ?? null,
    sheetNames: table.sheetNames ?? [],
    columns,
    rows,
    rowCount: rows.length,
    columnCount: columns.length,
  };
}

// Makes every row exactly `columnCount` cells wide.
// Short rows are padded with null; extra cells are dropped if blank, otherwise it's an error.
function fitRow(row, columnCount, position, fileType) {
  let fitted = row;

  if (fitted.length > columnCount) {
    if (!fitted.slice(columnCount).every(isBlankCell)) {
      throw uploadError("INVALID_CONTENT", {
        fileType,
        detail: `Data row ${position} (counting rows after the headers) has more values than there are column headers.`,
      });
    }
    fitted = fitted.slice(0, columnCount);
  }

  if (fitted.length < columnCount) {
    fitted = [...fitted, ...new Array(columnCount - fitted.length).fill(null)];
  }
  return fitted;
}
