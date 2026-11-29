import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  columnNote,
  datasetLabel,
  formatUploadDate,
  isDatasetGoneError,
  isMissingCell,
  looksLikeNumericHeaders,
} from "../src/features/datasets/datasetProfile.js";
describe("isMissingCell", () => {
  test("null, undefined, empty and whitespace-only text are missing", () => {
    for (const value of [null, undefined, "", "   ", "\t"]) {
      assert.equal(isMissingCell(value), true, String(value));
    }
  });

  test("zero, false and ordinary text are not missing", () => {
    for (const value of [0, false, "0", "abc"]) {
      assert.equal(isMissingCell(value), false, String(value));
    }
  });
});

describe("looksLikeNumericHeaders", () => {
  test("true when every filled column name is a whole number of up to 4 digits", () => {
    assert.equal(
      looksLikeNumericHeaders([
        { originalName: "2023" },
        { originalName: "2024" },
      ]),
      true,
    );
    assert.equal(looksLikeNumericHeaders([{ originalName: " 7 " }]), true);
    assert.equal(
      looksLikeNumericHeaders([{ originalName: 12 }, { originalName: "" }]),
      true,
    );
  });

  test("false for text, mixed, long numbers, decimals, negatives, blanks and no columns", () => {
    const cases = [
      [{ originalName: "Year" }, { originalName: "2024" }],
      [{ originalName: "12345" }],
      [{ originalName: "1.5" }],
      [{ originalName: "-3" }],
      [{ originalName: "" }],
      [],
    ];
    for (const columns of cases) {
      assert.equal(
        looksLikeNumericHeaders(columns),
        false,
        JSON.stringify(columns),
      );
    }
  });
});

describe("columnNote", () => {
  test("is empty for a column that was not renamed", () => {
    assert.equal(
      columnNote({ renamed: false, reason: null, originalName: "Sales" }),
      "",
    );
  });

  test("explains blank and duplicate headers with the original text", () => {
    assert.equal(
      columnNote({ renamed: true, reason: "blank", originalName: "" }),
      "Renamed (blank header); original: (blank)",
    );
    assert.equal(
      columnNote({ renamed: true, reason: "duplicate", originalName: "Sales" }),
      'Renamed (duplicate header); original: "Sales"',
    );
  });
});

describe("formatUploadDate and isDatasetGoneError", () => {
  test("formats a valid ISO date and returns Unknown for missing or invalid input", () => {
    assert.match(formatUploadDate("2026-06-15T12:00:00Z"), /2026/);
    for (const value of [null, undefined, "", "not a date"]) {
      assert.equal(formatUploadDate(value), "Unknown", String(value));
    }
  });

  test("only DATASET_NOT_FOUND and INVALID_DATASET_ID mean the dataset is gone", () => {
    assert.equal(isDatasetGoneError({ code: "DATASET_NOT_FOUND" }), true);
    assert.equal(isDatasetGoneError({ code: "INVALID_DATASET_ID" }), true);
    for (const error of [
      { code: "STORED_FILE_MISSING" },
      { code: "NETWORK_ERROR" },
      {},
      null,
      undefined,
    ]) {
      assert.equal(isDatasetGoneError(error), false, JSON.stringify(error));
    }
  });
});

describe("datasetLabel", () => {
  test("a CSV dataset shows only its file name", () => {
    assert.equal(
      datasetLabel({
        originalName: "sales.csv",
        fileType: "csv",
        sheetName: null,
      }),
      "sales.csv",
    );
  });

  test("an Excel dataset adds the selected worksheet", () => {
    assert.equal(
      datasetLabel({
        originalName: "months.xlsx",
        fileType: "xlsx",
        sheetName: "Feb",
      }),
      "months.xlsx · Worksheet: Feb",
    );
  });

  test("a blank or missing worksheet is not shown", () => {
    for (const sheetName of [null, undefined, "", "   "]) {
      assert.equal(
        datasetLabel({ originalName: "months.xlsx", sheetName }),
        "months.xlsx",
      );
    }
  });

  test("a missing name falls back to a generic label and a long name is kept whole", () => {
    assert.equal(datasetLabel({}), "Untitled dataset");
    assert.equal(datasetLabel(undefined), "Untitled dataset");
    const long = `${"a".repeat(120)}.csv`;
    assert.equal(datasetLabel({ originalName: long }), long);
  });
});
