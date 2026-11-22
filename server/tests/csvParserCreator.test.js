import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { CsvParserCreator } from "../src/services/parsing/CsvParserCreator.js";
import { CsvParser } from "../src/services/parsing/CsvParser.js";
import { ParserCreator } from "../src/services/parsing/ParserCreator.js";
import { AppError } from "../src/utils/AppError.js";

const LIMITS = { maxRows: 100, maxColumns: 10 };
const creator = new CsvParserCreator();
const parse = (text, limits = LIMITS) =>
  creator.parseFile({ buffer: Buffer.from(text, "utf8") }, limits);

// Returns a validator for assert.throws: checks the error type, code and HTTP status.
const expectError = (code, status) => (error) =>
  error instanceof AppError &&
  error.code === code &&
  error.statusCode === status;

describe("CsvParserCreator (Factory Method)", () => {
  test("is a ParserCreator whose factory method returns a CsvParser", () => {
    assert.ok(creator instanceof ParserCreator);
    assert.ok(creator.createParser() instanceof CsvParser);
  });

  test("turns a valid CSV file into a complete dataset", () => {
    const dataset = parse(
      "Region,Sales,Date\nNorth,100,2024-01-05\nSouth,250,2024-01-06\n",
    );
    assert.equal(dataset.fileType, "csv");
    assert.equal(dataset.sheetName, null);
    assert.deepEqual(
      dataset.columns.map((c) => c.name),
      ["Region", "Sales", "Date"],
    );
    assert.deepEqual(dataset.rows, [
      ["North", "100", "2024-01-05"],
      ["South", "250", "2024-01-06"],
    ]);
    assert.equal(dataset.rowCount, 2);
    assert.equal(dataset.columnCount, 3);
  });

  test("reads a semicolon-separated CSV end to end", () => {
    const dataset = parse("a;b\n1;2\n");
    assert.deepEqual(
      dataset.columns.map((c) => c.name),
      ["a", "b"],
    );
    assert.deepEqual(dataset.rows, [["1", "2"]]);
  });

  test("keeps the original header text for blank and duplicate headers", () => {
    const dataset = parse("id,,id\n1,2,3\n");
    assert.deepEqual(
      dataset.columns.map((c) => c.name),
      ["id", "Column 2", "id_2"],
    );
    assert.deepEqual(
      dataset.columns.map((c) => c.originalName),
      ["id", "", "id"],
    );
    assert.deepEqual(
      dataset.columns.map((c) => c.reason),
      [null, "blank", "duplicate"],
    );
  });

  test("accepts numeric year headers", () => {
    const dataset = parse("2023,2024,2025\n10,20,30\n");
    assert.deepEqual(
      dataset.columns.map((c) => c.name),
      ["2023", "2024", "2025"],
    );
    assert.deepEqual(dataset.rows, [["10", "20", "30"]]);
  });

  test("rejects a first row that looks like decimal data (no headers)", () => {
    assert.throws(
      () => parse("1.5,2.5\n3,4\n"),
      expectError("NO_HEADERS", 422),
    );
  });

  test("rejects a header row with no data rows", () => {
    assert.throws(() => parse("A,B\n"), expectError("NO_RECORDS", 422));
  });

  test("rejects a header followed only by blank lines", () => {
    assert.throws(() => parse("A,B\n\n\n,\n"), expectError("NO_RECORDS", 422));
  });

  test("rejects a zero-byte file", () => {
    assert.throws(
      () => creator.parseFile({ buffer: Buffer.alloc(0) }, LIMITS),
      expectError("EMPTY_FILE", 400),
    );
  });

  test("rejects a file of only spaces and line breaks as empty", () => {
    assert.throws(() => parse("   \n\n"), expectError("EMPTY_FILE", 400));
  });

  test("rejects binary content before parsing", () => {
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
    assert.throws(
      () => creator.parseFile({ buffer: zip }, LIMITS),
      expectError("INVALID_CONTENT", 422),
    );
  });

  test("pads short rows and rejects rows with extra values", () => {
    assert.deepEqual(parse("A,B,C\n1\n2,3\n").rows, [
      ["1", null, null],
      ["2", "3", null],
    ]);
    assert.throws(
      () => parse("A,B\n1,2,3\n"),
      expectError("INVALID_CONTENT", 422),
    );
  });

  test("rejects more columns than the limit", () => {
    assert.throws(
      () => parse("a,b,c,d\n1,2,3,4\n", { maxRows: 100, maxColumns: 3 }),
      expectError("TOO_MANY_COLUMNS", 422),
    );
  });

  test("accepts exactly the maximum number of records and rejects one more", () => {
    const limits = { maxRows: 3, maxColumns: 10 };
    assert.equal(parse("A\n1\n2\n3\n", limits).rowCount, 3);
    assert.throws(
      () => parse("A\n1\n2\n3\n4\n", limits),
      expectError("TOO_MANY_ROWS", 422),
    );
  });

  test("blank lines between records do not count toward the row limit", () => {
    const limits = { maxRows: 3, maxColumns: 10 };
    // 5 raw rows after the header (including blanks) but only 3 records, and the limit is 3.
    const dataset = parse("A\n1\n\n2\n3\n", limits);
    assert.equal(dataset.rowCount, 3);
    assert.deepEqual(dataset.rows, [["1"], ["2"], ["3"]]);
  });

  test("rejects a file made mostly of blank lines beyond the scan limit", () => {
    const limits = { maxRows: 3, maxColumns: 10 };
    assert.throws(
      () => parse(`A\n1\n${"\n".repeat(50)}`, limits),
      expectError("TOO_MANY_ROWS", 422),
    );
  });
});
