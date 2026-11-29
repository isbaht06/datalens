import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { AppError } from "../src/utils/AppError.js";
import {
  DATASET_ERROR_CODES,
  datasetError,
} from "../src/utils/datasetErrors.js";

const EXPECTED_STATUS = {
  INVALID_DATASET_ID: 400,
  INVALID_PAGINATION: 400,
  DATASET_NOT_FOUND: 404,
  STORED_FILE_UNREADABLE: 500,
  DATABASE_UNAVAILABLE: 503,
};

describe("datasetError", () => {
  test("every code returns an AppError with the expected HTTP status", () => {
    for (const [code, status] of Object.entries(EXPECTED_STATUS)) {
      const error = datasetError(code);
      assert.ok(error instanceof AppError, code);
      assert.equal(error.code, code);
      assert.equal(error.statusCode, status, code);
      assert.equal(typeof error.message, "string");
      assert.ok(error.message.length > 0, code);
    }
  });

  test("the code list is exactly the codes the dataset API documents", () => {
    assert.deepEqual(
      [...DATASET_ERROR_CODES].sort(),
      Object.keys(EXPECTED_STATUS).sort(),
    );
  });

  test("DATABASE_UNAVAILABLE keeps the message used since Step 7", () => {
    assert.equal(
      datasetError("DATABASE_UNAVAILABLE").message,
      "The database is not available right now. Please try again in a moment.",
    );
  });

  test("INVALID_PAGINATION puts the reason in the message", () => {
    const error = datasetError("INVALID_PAGINATION", {
      detail: "limit must be at most 100.",
    });
    assert.match(error.message, /limit must be at most 100\./);
  });

  test("INVALID_PAGINATION has a useful default message when no reason is given", () => {
    const error = datasetError("INVALID_PAGINATION");
    assert.match(error.message, /page/);
    assert.match(error.message, /limit/);
  });

  test("messages never mention stack traces, file paths or folders", () => {
    for (const code of DATASET_ERROR_CODES) {
      assert.doesNotMatch(
        datasetError(code).message,
        /[\\/]|stack|uploads|node_modules/i,
        code,
      );
    }
  });

  test("an unknown code is a programming error", () => {
    assert.throws(
      () => datasetError("NOT_A_REAL_CODE"),
      /Unknown dataset error code/,
    );
  });
});
