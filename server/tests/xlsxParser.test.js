import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { XlsxParser } from "../src/services/parsing/XlsxParser.js";
import { Parser } from "../src/services/parsing/Parser.js";
import { AppError } from "../src/utils/AppError.js";

const OPTIONS = { maxRecords: 1000, scanLimit: 2000 };

// Builds a real .xlsx file in memory (no binary fixtures in the repo).
// `sheets` is a list of [name, rows] pairs so the sheet order is exactly as written.
function workbookBuffer(sheets) {
  const workbook = XLSX.utils.book_new();
  for (const [name, rows] of sheets) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

const parse = (sheets, options = OPTIONS) =>
  new XlsxParser().parse(workbookBuffer(sheets), options);

// Returns a validator for assert.throws: checks the error type, code and HTTP status.
const expectError = (code, status) => (error) =>
  error instanceof AppError &&
  error.code === code &&
  error.statusCode === status;

describe("XlsxParser basics", () => {
  test("is a Parser and reports the xlsx file type", () => {
    const parser = new XlsxParser();
    assert.ok(parser instanceof Parser);
    assert.equal(parser.fileType, "xlsx");
  });

  test("reads headers and values, keeping numbers and booleans as they are", () => {
    const table = parse([
      [
        "Data",
        [
          ["Name", "Age", "Active"],
          ["Ana", 30, true],
          ["Bo", 25.5, false],
        ],
      ],
    ]);
    assert.deepEqual(table.rows, [
      ["Name", "Age", "Active"],
      ["Ana", 30, true],
      ["Bo", 25.5, false],
    ]);
    assert.equal(table.sheetName, "Data");
    assert.deepEqual(table.sheetNames, ["Data"]);
    assert.equal(table.truncated, false);
  });

  test("keeps text exactly as written (leading zeros, spaces)", () => {
    const table = parse([
      [
        "S",
        [
          ["Code", "Note"],
          ["007", " padded "],
        ],
      ],
    ]);
    assert.deepEqual(table.rows[1], ["007", " padded "]);
  });

  test("uses the saved result of a formula", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["A", "B"],
      [2, null],
    ]);
    sheet.B2 = { t: "n", v: 4, f: "A2*2" };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "S");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    assert.deepEqual(new XlsxParser().parse(buffer, OPTIONS).rows[1], [2, 4]);
  });

  test("turns date-formatted cells into ISO text, without time zone shifts", () => {
    // 45296 = 2024-01-05 and 45296.5 = 2024-01-05 12:00 in Excel's serial dates.
    const sheet = XLSX.utils.aoa_to_sheet([["Day", "Moment"]]);
    sheet.A2 = { t: "n", v: 45296, z: "yyyy-mm-dd" };
    sheet.B2 = { t: "n", v: 45296.5, z: "yyyy-mm-dd hh:mm:ss" };
    sheet["!ref"] = "A1:B2";
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "S");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    assert.deepEqual(new XlsxParser().parse(buffer, OPTIONS).rows[1], [
      "2024-01-05",
      "2024-01-05T12:00:00",
    ]);
  });

  test("drops empty columns on the left and skips blank rows before the header", () => {
    const table = parse([
      ["S", [[], [null, null, "A", "B"], [null, null, 1, 2]]],
    ]);
    assert.deepEqual(table.rows, [
      ["A", "B"],
      [1, 2],
    ]);
  });

  test("keeps blank rows between records (the creator removes them)", () => {
    const table = parse([["S", [["A"], [1], [], [2]]]]);
    assert.deepEqual(table.rows, [["A"], [1], [], [2]]);
  });
});

describe("XlsxParser worksheets", () => {
  const sheets = [
    ["Jan", [["a"], [1]]],
    ["Feb", [["b"], [2]]],
    ["Mar", [["c"], [3]]],
  ];

  test("reads the FIRST worksheet by default and lists every worksheet name", () => {
    const table = parse(sheets);
    assert.equal(table.sheetName, "Jan");
    assert.deepEqual(table.sheetNames, ["Jan", "Feb", "Mar"]);
    assert.deepEqual(table.rows, [["a"], [1]]);
  });

  test("reads the requested worksheet", () => {
    const table = parse(sheets, { ...OPTIONS, sheet: "Mar" });
    assert.equal(table.sheetName, "Mar");
    assert.deepEqual(table.rows, [["c"], [3]]);
    assert.deepEqual(table.sheetNames, ["Jan", "Feb", "Mar"]);
  });

  test("a sheet named like a number is found by name, not by position", () => {
    const table = parse(
      [
        ["First", [["a"], [1]]],
        ["2", [["b"], [2]]],
      ],
      { ...OPTIONS, sheet: "2" },
    );
    assert.deepEqual(table.rows, [["b"], [2]]);
  });

  test("an unknown worksheet is rejected and the available names are listed", () => {
    assert.throws(
      () => parse(sheets, { ...OPTIONS, sheet: "Nope" }),
      (error) => {
        return (
          error.code === "INVALID_CONTENT" &&
          /Nope/.test(error.message) &&
          /Jan, Feb, Mar/.test(error.message)
        );
      },
    );
  });

  test("an empty worksheet returns no rows (the creator reports NO_HEADERS)", () => {
    const table = parse([["Empty", []]]);
    assert.deepEqual(table.rows, []);
    assert.equal(table.truncated, false);
  });
});

describe("XlsxParser content checks", () => {
  const verify = (buffer) => new XlsxParser().verifyContent(buffer);

  test("accepts a real .xlsx file", () => {
    assert.doesNotThrow(() => verify(workbookBuffer([["S", [["A"], [1]]]])));
  });

  test("rejects plain text renamed to .xlsx", () => {
    assert.throws(
      () => verify(Buffer.from("a,b\n1,2\n")),
      expectError("INVALID_CONTENT", 422),
    );
  });

  test("rejects old .xls or password-protected files and explains why", () => {
    const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]);
    assert.throws(
      () => verify(ole),
      (error) =>
        error.code === "INVALID_CONTENT" &&
        /\.xls|password/.test(error.message),
    );
  });

  test("a damaged workbook (ZIP signature, garbage inside) is invalid content", () => {
    const corrupt = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from("this is not a real workbook"),
    ]);
    assert.doesNotThrow(() => verify(corrupt)); // the signature alone looks fine
    assert.throws(
      () => new XlsxParser().parse(corrupt, OPTIONS),
      expectError("INVALID_CONTENT", 422),
    );
  });

  test("a ZIP archive that is not a workbook is invalid content", () => {
    // The smallest valid empty ZIP (end-of-central-directory record only): a ZIP with no workbook.
    const emptyZip = Buffer.from([
      0x50,
      0x4b,
      0x05,
      0x06,
      ...new Array(18).fill(0),
    ]);
    assert.throws(
      () => new XlsxParser().parse(emptyZip, OPTIONS),
      expectError("INVALID_CONTENT", 422),
    );
  });
});

describe("XlsxParser limits (parser contract)", () => {
  const rowsOf = (count) => [
    ["A", "B"],
    ...Array.from({ length: count }, (_, i) => [i + 1, "x"]),
  ];

  test("stops after more than maxRecords records and reports truncated", () => {
    const table = parse([["S", rowsOf(50)]], { maxRecords: 5, scanLimit: 10 });
    assert.equal(table.truncated, true);
    assert.ok(table.rows.length <= 1 + 5, `kept ${table.rows.length} rows`);
  });

  test("is not truncated when the sheet has exactly maxRecords records", () => {
    const table = parse([["S", rowsOf(5)]], { maxRecords: 5, scanLimit: 10 });
    assert.equal(table.truncated, false);
    assert.equal(table.rows.length, 6);
  });

  test("is not truncated when the sheet has exactly scanLimit data rows", () => {
    const table = parse([["S", rowsOf(10)]], { maxRecords: 10, scanLimit: 10 });
    assert.equal(table.truncated, false);
  });

  test("a sheet larger than the scan limit is reported as truncated, even if the extra rows are far down", () => {
    const rows = rowsOf(3);
    rows[200] = ["late", "row"]; // data far below the rows the parser will read
    const table = parse([["S", rows]], { maxRecords: 5, scanLimit: 10 });
    assert.equal(table.truncated, true);
  });
});
