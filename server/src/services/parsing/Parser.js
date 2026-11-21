// PRODUCT in the Factory Method pattern (abstract).

// A Parser knows how to read ONE file format. CsvParser and XlsxParser extend this class.
// JavaScript has no abstract classes, so the base methods throw if a subclass forgets one.

/**
 * What every parser's parse() returns.
 * @typedef {Object} RawTable
 * @property {string|null} sheetName    Worksheet that was read (null for CSV).
 * @property {string[]} sheetNames      All worksheet names (empty for CSV).
 * @property {Array<Array<*>>} rows     rows[0] is the header row, the rest are data rows.
 *                                      At most options.rowLimit rows are returned.
 */

export class Parser {
  /** 'csv' or 'xlsx'. */
  get fileType() {
    throw new Error(`${this.constructor.name} must implement fileType`);
  }

  /** Checks the actual bytes match this format. Throws an INVALID_CONTENT error if not. */
  verifyContent(buffer) {
    throw new Error(`${this.constructor.name} must implement verifyContent()`);
  }

  /**
   * Reads the file. `options` is { sheet, rowLimit }: parsers must stop after rowLimit rows.
   * @returns {RawTable}
   */
  parse(buffer, options) {
    throw new Error(`${this.constructor.name} must implement parse()`);
  }
}
