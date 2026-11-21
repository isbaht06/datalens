import { config } from "../../config/env.js";
import { uploadError } from "../../utils/uploadErrors.js";
import { buildColumns, isHeaderRowUsable } from "./columns.js";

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
 * @property {number} rowCount
 * @property {number} columnCount
 */

const defaultLimits = () => ({
  maxRows: config.maxRows,
  maxColumns: config.maxColumns,
});

const isBlankCell = (cell) =>
  cell === null || cell === undefined || String(cell).trim() === "";
const isBlankRow = (row) => row.every(isBlankCell);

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

    // Ask for two rows more than the limit: enough to detect "too many rows"
    // without reading an enormous file completely.
    const table = parser.parse(buffer, { sheet, rowLimit: limits.maxRows + 2 });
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
  if (rawDataRows.length > limits.maxRows) {
    throw uploadError("TOO_MANY_ROWS", { maxRows: limits.maxRows });
  }

  const columns = buildColumns(headerRow);
  const rows = rawDataRows
    .map((row, index) => fitRow(row, columns.length, index + 1, fileType))
    .filter((row) => !isBlankRow(row)); // blank lines are not records

  if (rows.length === 0) {
    throw uploadError("NO_RECORDS");
  }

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
function fitRow(row, columnCount, dataRowNumber, fileType) {
  let fitted = row;

  if (fitted.length > columnCount) {
    if (!fitted.slice(columnCount).every(isBlankCell)) {
      throw uploadError("INVALID_CONTENT", {
        fileType,
        detail: `Data row ${dataRowNumber} has more values than there are column headers.`,
      });
    }
    fitted = fitted.slice(0, columnCount);
  }

  if (fitted.length < columnCount) {
    fitted = [...fitted, ...new Array(columnCount - fitted.length).fill(null)];
  }
  return fitted;
}
