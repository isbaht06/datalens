import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { AppError } from "../src/utils/AppError.js";
import { uploadError, UPLOAD_ERROR_CODES } from "../src/utils/uploadErrors.js";

const EXPECTED_STATUS = {
  NO_FILE: 400,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_FILE_TYPE: 415,
  EMPTY_FILE: 400,
  INVALID_CONTENT: 422,
  NO_HEADERS: 422,
  NO_RECORDS: 422,
  TOO_MANY_ROWS: 422,
  TOO_MANY_COLUMNS: 422,
  SHEET_NOT_FOUND: 400,
  INVALID_UPLOAD: 400,
};

describe("uploadError", () => {
  test("every code returns an AppError with the expected HTTP status", () => {
    assert.deepEqual(
      [...UPLOAD_ERROR_CODES].sort(),
      Object.keys(EXPECTED_STATUS).sort(),
    );
    for (const [code, status] of Object.entries(EXPECTED_STATUS)) {
      const error = uploadError(code, {
        maxUploadMb: 5,
        maxRows: 100,
        maxColumns: 10,
        sheet: "S",
      });
      assert.ok(error instanceof AppError);
      assert.equal(error.code, code);
      assert.equal(error.statusCode, status);
      assert.ok(error.message.length > 10);
    }
  });

  test("the size message states the configured limit", () => {
    assert.match(
      uploadError("FILE_TOO_LARGE", { maxUploadMb: 5 }).message,
      /5 MB/,
    );
  });

  test("legacy .xls files get a specific message", () => {
    assert.match(
      uploadError("UNSUPPORTED_FILE_TYPE", { extension: ".xls" }).message,
      /save it as \.xlsx/,
    );
  });

  test("other unsupported extensions get the generic message", () => {
    const message = uploadError("UNSUPPORTED_FILE_TYPE", {
      extension: ".pdf",
    }).message;
    assert.match(message, /CSV \(\.csv\) or Excel \(\.xlsx\)/);
  });

  test("the row limit message uses thousands separators", () => {
    assert.match(
      uploadError("TOO_MANY_ROWS", { maxRows: 100000 }).message,
      /100,000/,
    );
  });

  test("long sheet names are shortened inside the message", () => {
    const message = uploadError("SHEET_NOT_FOUND", {
      sheet: "x".repeat(500),
    }).message;
    assert.ok(message.length < 150);
  });

  test("an unknown code is a programming error", () => {
    assert.throws(() => uploadError("NOT_A_CODE"), /Unknown upload error code/);
  });
});
