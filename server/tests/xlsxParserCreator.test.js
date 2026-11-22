import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { XlsxParserCreator } from "../src/services/parsing/XlsxParserCreator.js";
import { XlsxParser } from "../src/services/parsing/XlsxParser.js";
import { ParserCreator } from "../src/services/parsing/ParserCreator.js";
import { AppError } from "../src/utils/AppError.js";

const LIMITS = { maxRows: 100, maxColumns: 10 };
const creator = new XlsxParserCreator();

function workbookBuffer(sheets) {
  const workbook = XLSX.utils.book_new();
  for (const [name, rows] of sheets) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

const parse = (sheets, { sheet, limits = LIMITS } = {}) =>
  creator.parseFile({ buffer: workbookBuffer(sheets), sheet }, limits);

// Returns a validator for assert.throws: checks the error type, code and HTTP status.
const expectError = (code, status) => (error) =>
  error instanceof AppError &&
  error.code === code &&
  error.statusCode === status;

describe("XlsxParserCreator (Factory Method)", () => {
  test("is a ParserCreator whose factory method returns an XlsxParser", () => {
    assert.ok(creator instanceof ParserCreator);
    assert.ok(creator.createParser() instanceof XlsxParser);
  });

  test("turns a valid workbook into a complete dataset", () => {
    const dataset = parse([
      [
        "Sales",
        [
          ["Region", "Sales"],
          ["North", 100],
          ["South", 250],
        ],
      ],
    ]);
    assert.equal(dataset.fileType, "xlsx");
    assert.equal(dataset.sheetName, "Sales");
    assert.deepEqual(dataset.sheetNames, ["Sales"]);
    assert.deepEqual(
      dataset.columns.map((c) => c.name),
      ["Region", "Sales"],
    );
    assert.deepEqual(dataset.rows, [
      ["North", 100],
      ["South", 250],
    ]);
    assert.equal(dataset.rowCount, 2);
    assert.equal(dataset.columnCount, 2);
  });

  test("multi-sheet workbook: first sheet by default, chosen sheet on request, names always listed", () => {
    const sheets = [
      ["Jan", [["a"], [1]]],
      ["Feb", [["b"], [2]]],
    ];
    assert.equal(parse(sheets).sheetName, "Jan");
    const feb = parse(sheets, { sheet: "Feb" });
    assert.equal(feb.sheetName, "Feb");
    assert.deepEqual(feb.rows, [[2]]);
    assert.deepEqual(feb.sheetNames, ["Jan", "Feb"]);
  });

  test("pads short rows and removes blank rows", () => {
    const dataset = parse([["S", [["A", "B", "C"], [1], [], [2, 3]]]]);
    assert.deepEqual(dataset.rows, [
      [1, null, null],
      [2, 3, null],
    ]);
  });

  test("keeps the original header text for blank and duplicate headers", () => {
    const dataset = parse([
      [
        "S",
        [
          ["id", null, "id"],
          [1, 2, 3],
        ],
      ],
    ]);
    assert.deepEqual(
      dataset.columns.map((c) => c.name),
      ["id", "Column 2", "id_2"],
    );
  });

  test("an empty worksheet is rejected as having no headers", () => {
    assert.throws(() => parse([["Empty", []]]), expectError("NO_HEADERS", 422));
  });

  test("a header row with no data rows is rejected", () => {
    assert.throws(
      () => parse([["S", [["A", "B"]]]]),
      expectError("NO_RECORDS", 422),
    );
  });

  test("rejects a zero-byte file", () => {
    assert.throws(
      () => creator.parseFile({ buffer: Buffer.alloc(0) }, LIMITS),
      expectError("EMPTY_FILE", 400),
    );
  });

  test("rejects text and corrupt files as invalid content", () => {
    assert.throws(
      () => creator.parseFile({ buffer: Buffer.from("a,b\n1,2\n") }, LIMITS),
      expectError("INVALID_CONTENT", 422),
    );
    const corrupt = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from("garbage garbage"),
    ]);
    assert.throws(
      () => creator.parseFile({ buffer: corrupt }, LIMITS),
      expectError("INVALID_CONTENT", 422),
    );
  });

  test("rejects an unknown worksheet name", () => {
    assert.throws(
      () => parse([["S", [["A"], [1]]]], { sheet: "Missing" }),
      expectError("INVALID_CONTENT", 422),
    );
  });

  test("rejects more columns than the limit", () => {
    const wide = [
      ["a", "b", "c", "d"],
      [1, 2, 3, 4],
    ];
    assert.throws(
      () => parse([["S", wide]], { limits: { maxRows: 100, maxColumns: 3 } }),
      expectError("TOO_MANY_COLUMNS", 422),
    );
  });

  test("accepts exactly the maximum number of records and rejects one more", () => {
    const limits = { maxRows: 3, maxColumns: 10 };
    const rows = (n) => [
      ["A"],
      ...Array.from({ length: n }, (_, i) => [i + 1]),
    ];
    assert.equal(parse([["S", rows(3)]], { limits }).rowCount, 3);
    assert.throws(
      () => parse([["S", rows(4)]], { limits }),
      expectError("TOO_MANY_ROWS", 422),
    );
  });

  test("an oversized worksheet is rejected, never silently cut", () => {
    const limits = { maxRows: 3, maxColumns: 10 }; // scan limit = 6 rows
    const rows = [["A"], ...Array.from({ length: 40 }, (_, i) => [i + 1])];
    assert.throws(
      () => parse([["S", rows]], { limits }),
      expectError("TOO_MANY_ROWS", 422),
    );
  });

  test("blank rows between records do not count toward the row limit", () => {
    const limits = { maxRows: 3, maxColumns: 10 };
    const dataset = parse([["S", [["A"], [1], [], [2], [3]]]], { limits });
    assert.equal(dataset.rowCount, 3);
  });
});
