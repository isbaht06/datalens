import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Parser } from "../src/services/parsing/Parser.js";
import { ParserCreator } from "../src/services/parsing/ParserCreator.js";
import { AppError } from "../src/utils/AppError.js";
import { uploadError } from "../src/utils/uploadErrors.js";

const LIMITS = { maxRows: 100, maxColumns: 10 };
const BUFFER = Buffer.from("placeholder");

// Test doubles: a fake Parser and a fake Creator. They let us test the Factory Method flow
// and the shared validation without any real file format.
function makeCreator({
  rows,
  verifyError = null,
  sheetName = null,
  sheetNames = [],
  truncated = false,
}) {
  const spy = { created: 0, options: null };

  class FakeParser extends Parser {
    get fileType() {
      return "csv";
    }
    verifyContent() {
      if (verifyError) throw verifyError;
    }
    parse(buffer, options) {
      spy.options = options;
      return { sheetName, sheetNames, rows, truncated };
    }
  }

  class FakeCreator extends ParserCreator {
    createParser() {
      spy.created += 1;
      return new FakeParser();
    }
  }

  return { creator: new FakeCreator(), spy };
}

// Returns a validator for assert.throws: checks the error type, code and HTTP status.
const expectError = (code, status) => (error) =>
  error instanceof AppError &&
  error.code === code &&
  error.statusCode === status;

describe("abstract base classes", () => {
  test("Parser methods must be implemented by a subclass", () => {
    const parser = new Parser();
    assert.throws(() => parser.fileType, /must implement/);
    assert.throws(() => parser.verifyContent(BUFFER), /must implement/);
    assert.throws(() => parser.parse(BUFFER, {}), /must implement/);
  });

  test("ParserCreator.createParser (the factory method) must be implemented by a subclass", () => {
    assert.throws(() => new ParserCreator().createParser(), /must implement/);
  });
});

describe("ParserCreator.parseFile", () => {
  test("calls the factory method once and returns a complete ParsedDataset", () => {
    const { creator, spy } = makeCreator({
      rows: [
        ["Name", "Age"],
        ["Ana", "30"],
        ["Bo", "25"],
      ],
      sheetName: "Data",
      sheetNames: ["Data", "Other"],
    });
    const result = creator.parseFile({ buffer: BUFFER, sheet: "Data" }, LIMITS);

    assert.equal(spy.created, 1);
    assert.deepEqual(spy.options, {
      sheet: "Data",
      maxRecords: 100,
      scanLimit: 200,
    });
    assert.equal(result.fileType, "csv");
    assert.equal(result.sheetName, "Data");
    assert.deepEqual(result.sheetNames, ["Data", "Other"]);
    assert.deepEqual(
      result.columns.map((c) => c.name),
      ["Name", "Age"],
    );
    assert.deepEqual(result.rows, [
      ["Ana", "30"],
      ["Bo", "25"],
    ]);
    assert.equal(result.rowCount, 2);
    assert.equal(result.columnCount, 2);
  });

  test("rejects an empty buffer before creating a parser", () => {
    const { creator, spy } = makeCreator({ rows: [] });
    assert.throws(
      () => creator.parseFile({ buffer: Buffer.alloc(0) }, LIMITS),
      expectError("EMPTY_FILE", 400),
    );
    assert.equal(spy.created, 0);
  });

  test("passes content-verification errors through", () => {
    const { creator } = makeCreator({
      rows: [["A"], ["1"]],
      verifyError: uploadError("INVALID_CONTENT", { fileType: "csv" }),
    });
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, LIMITS),
      expectError("INVALID_CONTENT", 422),
    );
  });

  test("rejects a file with no rows at all as having no headers", () => {
    const { creator } = makeCreator({ rows: [] });
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, LIMITS),
      expectError("NO_HEADERS", 422),
    );
  });

  test("rejects a first row that looks like decimal data as having no headers", () => {
    const { creator } = makeCreator({
      rows: [
        ["1.5", "2.5", "3.5"],
        ["4", "5", "6"],
      ],
    });
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, LIMITS),
      expectError("NO_HEADERS", 422),
    );
  });

  test("accepts year-like numeric headers and keeps them as column names", () => {
    const { creator } = makeCreator({
      rows: [
        ["2023", "2024", "2025"],
        ["10", "20", "30"],
      ],
    });
    const result = creator.parseFile({ buffer: BUFFER }, LIMITS);
    assert.deepEqual(
      result.columns.map((c) => c.name),
      ["2023", "2024", "2025"],
    );
    assert.deepEqual(
      result.columns.map((c) => c.originalName),
      ["2023", "2024", "2025"],
    );
    assert.deepEqual(result.rows, [["10", "20", "30"]]);
  });

  test("rejects a header with no data rows", () => {
    const { creator } = makeCreator({ rows: [["A", "B"]] });
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, LIMITS),
      expectError("NO_RECORDS", 422),
    );
  });

  test("rejects a file whose data rows are all blank", () => {
    const { creator } = makeCreator({
      rows: [
        ["A", "B"],
        ["", " "],
        [null, null],
      ],
    });
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, LIMITS),
      expectError("NO_RECORDS", 422),
    );
  });

  test("drops blank rows between records", () => {
    const { creator } = makeCreator({
      rows: [
        ["A", "B"],
        ["1", "2"],
        ["", ""],
        ["3", "4"],
      ],
    });
    const result = creator.parseFile({ buffer: BUFFER }, LIMITS);
    assert.deepEqual(result.rows, [
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  test("pads short rows with null so every row has one cell per column", () => {
    const { creator } = makeCreator({
      rows: [["A", "B", "C"], ["1"], ["2", "3"]],
    });
    const result = creator.parseFile({ buffer: BUFFER }, LIMITS);
    assert.deepEqual(result.rows, [
      ["1", null, null],
      ["2", "3", null],
    ]);
  });

  test("ignores extra blank cells at the end of a row", () => {
    const { creator } = makeCreator({
      rows: [
        ["A", "B"],
        ["1", "2", "", "  "],
      ],
    });
    const result = creator.parseFile({ buffer: BUFFER }, LIMITS);
    assert.deepEqual(result.rows, [["1", "2"]]);
  });

  test("rejects a row with extra values and names the data row", () => {
    const { creator } = makeCreator({
      rows: [
        ["A", "B"],
        ["1", "2"],
        ["3", "4", "oops"],
      ],
    });
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, LIMITS),
      (error) => {
        return (
          error.code === "INVALID_CONTENT" && /Data row 2/.test(error.message)
        );
      },
    );
  });

  test("rejects more columns than the limit", () => {
    const { creator } = makeCreator({
      rows: [
        ["a", "b", "c", "d"],
        ["1", "2", "3", "4"],
      ],
    });
    const limits = { maxRows: 100, maxColumns: 3 };
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, limits),
      expectError("TOO_MANY_COLUMNS", 422),
    );
  });

  test("rejects more data rows than the limit", () => {
    const { creator } = makeCreator({ rows: [["A"], ["1"], ["2"], ["3"]] });
    const limits = { maxRows: 2, maxColumns: 10 };
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, limits),
      expectError("TOO_MANY_ROWS", 422),
    );
  });

  test("accepts exactly the maximum number of data rows", () => {
    const { creator } = makeCreator({ rows: [["A"], ["1"], ["2"]] });
    const limits = { maxRows: 2, maxColumns: 10 };
    assert.equal(creator.parseFile({ buffer: BUFFER }, limits).rowCount, 2);
  });

  test("blank rows do not count toward the row limit", () => {
    // 2 real records and 5 blank rows: 7 raw rows, but only 2 records, and the limit is 2.
    const { creator } = makeCreator({
      rows: [["A"], ["1"], [""], [null], ["2"], ["  "], []],
    });
    const limits = { maxRows: 2, maxColumns: 10 };
    const result = creator.parseFile({ buffer: BUFFER }, limits);
    assert.equal(result.rowCount, 2);
    assert.deepEqual(result.rows, [["1"], ["2"]]);
  });

  test("a parser that stopped early (truncated) is rejected as too many rows, even with few records", () => {
    const { creator } = makeCreator({ rows: [["A"], ["1"]], truncated: true });
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, LIMITS),
      expectError("TOO_MANY_ROWS", 422),
    );
  });

  test("a truncated file with no records is reported as too many (empty) rows, not as no records", () => {
    const { creator } = makeCreator({
      rows: [["A"], [""], [""]],
      truncated: true,
    });
    assert.throws(
      () => creator.parseFile({ buffer: BUFFER }, LIMITS),
      expectError("TOO_MANY_ROWS", 422),
    );
  });

  test("returns the original-name mapping for blank and duplicate headers", () => {
    const { creator } = makeCreator({
      rows: [
        ["id", "", "id", "  "],
        ["1", "a", "b", "c"],
      ],
    });
    const { columns } = creator.parseFile({ buffer: BUFFER }, LIMITS);
    assert.deepEqual(
      columns.map((c) => c.name),
      ["id", "Column 2", "id_2", "Column 4"],
    );
    assert.deepEqual(
      columns.map((c) => c.originalName),
      ["id", "", "id", "  "],
    );
    assert.deepEqual(
      columns.map((c) => c.reason),
      [null, "blank", "duplicate", "blank"],
    );
  });
});
