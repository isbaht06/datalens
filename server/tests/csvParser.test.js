import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { CsvParser } from "../src/services/parsing/CsvParser.js";
import { Parser } from "../src/services/parsing/Parser.js";
import { AppError } from "../src/utils/AppError.js";

const OPTIONS = { maxRecords: 1000, scanLimit: 2000 };
const bytes = (text) => Buffer.from(text, "utf8");
const parse = (text, options = OPTIONS) =>
  new CsvParser().parse(bytes(text), options);

// Returns a validator for assert.throws: checks the error type, code and HTTP status.
const expectError = (code, status) => (error) =>
  error instanceof AppError &&
  error.code === code &&
  error.statusCode === status;

describe("CsvParser basics", () => {
  test("is a Parser and reports the csv file type", () => {
    const parser = new CsvParser();
    assert.ok(parser instanceof Parser);
    assert.equal(parser.fileType, "csv");
  });

  test("reads header and data rows as text, with no worksheet information", () => {
    const table = parse("Name,Age\nAna,30\nBo,25\n");
    assert.deepEqual(table.rows.slice(0, 3), [
      ["Name", "Age"],
      ["Ana", "30"],
      ["Bo", "25"],
    ]);
    assert.equal(table.sheetName, null);
    assert.deepEqual(table.sheetNames, []);
    assert.equal(table.truncated, false);
  });

  test("keeps values exactly as written (leading zeros, spaces, signs)", () => {
    const table = parse("Code,Note\n007, padded \n+5,-3\n");
    assert.deepEqual(table.rows[1], ["007", " padded "]);
    assert.deepEqual(table.rows[2], ["+5", "-3"]);
  });

  test("removes a UTF-8 byte order mark from the first header", () => {
    const withBom = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      bytes("Name,Age\nAna,30\n"),
    ]);
    const table = new CsvParser().parse(withBom, OPTIONS);
    assert.equal(table.rows[0][0], "Name");
  });

  test("detects a semicolon delimiter", () => {
    assert.deepEqual(parse("a;b;c\n1;2;3\n").rows.slice(0, 2), [
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  test("detects a tab delimiter", () => {
    assert.deepEqual(parse("a\tb\n1\t2\n").rows.slice(0, 2), [
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("detects a pipe delimiter", () => {
    assert.deepEqual(parse("a|b\n1|2\n").rows.slice(0, 2), [
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("detects a 2-column delimiter with or without a final line break", () => {
    assert.deepEqual(parse("a;b\n1;2").rows, [
      ["a", "b"],
      ["1", "2"],
    ]);
    assert.deepEqual(parse("a;b\n1;2\n").rows.slice(0, 2), [
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("detects the delimiter even when blank lines come first or sit between rows", () => {
    const table = parse("\n\na;b\n\n1;2\n3;4\n");
    assert.deepEqual(
      table.rows.filter((row) => row.length === 2),
      [
        ["a", "b"],
        ["1", "2"],
        ["3", "4"],
      ],
    );
  });

  test("a single-column file is not split", () => {
    assert.deepEqual(parse("Name\nAna\nBo\n").rows.slice(0, 3), [
      ["Name"],
      ["Ana"],
      ["Bo"],
    ]);
  });

  test("handles quoted fields with commas, escaped quotes and line breaks", () => {
    const table = parse(
      'Name,Note\n"Smith, Ana","She said ""hi"""\n"Bo","two\nlines"\n',
    );
    assert.deepEqual(table.rows[1], ["Smith, Ana", 'She said "hi"']);
    assert.deepEqual(table.rows[2], ["Bo", "two\nlines"]);
  });

  test("handles Windows (CRLF) line endings and a missing final line break", () => {
    const table = parse("A,B\r\n1,2\r\n3,4");
    assert.deepEqual(table.rows, [
      ["A", "B"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  test("falls back to Windows-1252 when the bytes are not valid UTF-8", () => {
    const latin1 = Buffer.from([
      0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x63, 0x61, 0x66, 0xe9, 0x0a,
    ]); // "Name\ncafé\n"
    const table = new CsvParser().parse(latin1, OPTIONS);
    assert.deepEqual(table.rows.slice(0, 2), [["Name"], ["café"]]);
  });

  test("skips blank lines before the header", () => {
    const table = parse("\n\n  \nName,Age\nAna,30\n");
    assert.deepEqual(table.rows.slice(0, 2), [
      ["Name", "Age"],
      ["Ana", "30"],
    ]);
  });

  test("keeps blank lines between records as blank rows (the creator removes them)", () => {
    const table = parse("A\n1\n\n2\n");
    assert.deepEqual(table.rows.slice(0, 4), [["A"], ["1"], [""], ["2"]]);
  });
});

describe("CsvParser content checks", () => {
  const verify = (buffer) => new CsvParser().verifyContent(buffer);

  test("accepts ordinary text", () => {
    assert.doesNotThrow(() => verify(bytes("a,b\n1,2\n")));
  });

  test("rejects binary data (NUL bytes)", () => {
    assert.throws(
      () => verify(Buffer.from([0x61, 0x2c, 0x00, 0x62])),
      expectError("INVALID_CONTENT", 422),
    );
  });

  test("rejects UTF-16 text and tells the user how to fix it", () => {
    const utf16 = Buffer.from([0xff, 0xfe, 0x61, 0x00, 0x2c, 0x00, 0x62, 0x00]);
    assert.throws(
      () => verify(utf16),
      (error) =>
        error.code === "INVALID_CONTENT" && /UTF-8/.test(error.message),
    );
  });

  test("recognises ZIP/Excel, PDF and old Office files renamed to .csv", () => {
    const cases = [
      [[0x50, 0x4b, 0x03, 0x04, 0x14], /Excel|ZIP/],
      [[0x25, 0x50, 0x44, 0x46, 0x2d], /PDF/],
      [[0xd0, 0xcf, 0x11, 0xe0, 0xa1], /\.xls/],
    ];
    for (const [signature, pattern] of cases) {
      assert.throws(
        () => verify(Buffer.from(signature)),
        (error) => {
          return (
            error.code === "INVALID_CONTENT" && pattern.test(error.message)
          );
        },
      );
    }
  });

  test("a file of only spaces and line breaks is reported as empty", () => {
    assert.throws(() => parse("  \n\r\n \t\n"), expectError("EMPTY_FILE", 400));
  });

  test("a quote that is never closed is invalid content", () => {
    assert.throws(
      () => parse('A,B\n1,"never closed\n2,3\n'),
      expectError("INVALID_CONTENT", 422),
    );
  });
});

describe("CsvParser limits (parser contract)", () => {
  test("stops after more than maxRecords records and reports truncated", () => {
    const text = `A\n${"1\n".repeat(50000)}`;
    const table = parse(text, { maxRecords: 10, scanLimit: 20 });
    assert.equal(table.truncated, true);
    assert.ok(table.rows.length <= 1 + 10, `kept ${table.rows.length} rows`);
  });

  test("is not truncated when the file has exactly maxRecords records", () => {
    const table = parse("A\n1\n2\n3\n", { maxRecords: 3, scanLimit: 6 });
    assert.equal(table.truncated, false);
    assert.equal(table.rows.length, 5); // header + 3 records + the empty final line
  });

  test("stops at the scan limit when the file is mostly blank lines", () => {
    const table = parse(`A\n${"\n".repeat(100)}`, {
      maxRecords: 2,
      scanLimit: 4,
    });
    assert.equal(table.truncated, true);
    assert.equal(table.rows.length, 1 + 4); // header + 4 raw rows examined
  });

  test("bounds the search for the header when the file starts with endless blank lines", () => {
    const table = parse(`${"\n".repeat(100)}A\n1\n`, {
      maxRecords: 2,
      scanLimit: 2,
    });
    assert.equal(table.truncated, true);
    assert.equal(table.rows.length, 0);
  });
});
