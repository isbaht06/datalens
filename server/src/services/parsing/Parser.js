// PRODUCT in the Factory Method pattern (abstract).
//
// A Parser knows how to read ONE file format. CsvParser and XlsxParser extend this class.
// JavaScript has no abstract classes, so the base methods throw if a subclass forgets one.

/**
 * Options the ParserCreator passes to parse().
 * @typedef {Object} ParseOptions
 * @property {string} [sheet]     Worksheet to read (Excel only).
 * @property {number} maxRecords  Largest number of NON-BLANK data rows the app accepts.
 * @property {number} scanLimit   Most raw data rows (blank or not, after the header) to examine.
 */

/**
 * What every parser's parse() returns.
 * @typedef {Object} RawTable
 * @property {string|null} sheetName  Worksheet that was read (null for CSV).
 * @property {string[]} sheetNames    All worksheet names (empty for CSV).
 * @property {Array<Array<*>>} rows   rows[0] is the header row; the rest are raw data rows
 *                                    (blank rows may be included; the creator removes them).
 * @property {boolean} truncated      true if the parser stopped before the end of the data.
 */

// RULES FOR EVERY PARSER (this keeps memory and work bounded and never cuts data silently):
//  1. Stop as soon as EITHER more than options.maxRecords non-blank data rows have been
//     collected, OR options.scanLimit raw data rows have been read.
//  2. When you stop before the end of the data, return truncated: true.
//  3. Never drop a non-blank row without setting truncated: true.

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
   * Reads the file following the rules above.
   * @param {Buffer} buffer
   * @param {ParseOptions} options
   * @returns {RawTable}
   */
  parse(buffer, options) {
    throw new Error(`${this.constructor.name} must implement parse()`);
  }
}
