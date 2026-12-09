import { describe, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import * as XLSX from "xlsx";
import { createApp } from "../src/app.js";
import { config } from "../src/config/env.js";
import {
  getExtension,
  getParserCreator,
} from "../src/services/parsing/parserSelector.js";
import { CsvParserCreator } from "../src/services/parsing/CsvParserCreator.js";
import { XlsxParserCreator } from "../src/services/parsing/XlsxParserCreator.js";
import { AppError } from "../src/utils/AppError.js";
import { createFakeDatasetService } from "./helpers/fakeDatasetService.js";

const app = createApp({ datasetService: createFakeDatasetService() });
const URL = "/api/datasets/upload";

// Builds a real .xlsx file in memory from a list of [sheetName, rows] pairs.
function workbookBuffer(sheets) {
  const workbook = XLSX.utils.book_new();
  for (const [name, rows] of sheets) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

// Sends a multipart upload: one file, plus an optional "sheet" text field.
function sendFile(buffer, filename, { sheet, fieldName = "file" } = {}) {
  let req = request(app).post(URL);
  if (sheet !== undefined) req = req.field("sheet", sheet);
  return req.attach(fieldName, buffer, filename);
}

// Checks the standard error envelope: { success:false, error:{ code, message } }, no stack trace.
function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(typeof res.body.error.message, "string");
  assert.equal(res.body.error.stack, undefined);
}

const CSV = "Region,Sales\nNorth,100\nSouth,250\n";

describe("parser selector (Factory Method entry point)", () => {
  test("getExtension lower-cases the extension and handles missing ones", () => {
    assert.equal(getExtension("Sales.CSV"), ".csv");
    assert.equal(getExtension("report.final.xlsx"), ".xlsx");
    assert.equal(getExtension("noextension"), "");
    assert.equal(getExtension(undefined), "");
  });

  test("returns the matching creator for each supported extension", () => {
    assert.ok(getParserCreator(".csv") instanceof CsvParserCreator);
    assert.ok(getParserCreator(".xlsx") instanceof XlsxParserCreator);
  });

  test("every extension allowed by the configuration has a creator", () => {
    for (const extension of config.allowedExtensions) {
      assert.doesNotThrow(() => getParserCreator(extension), extension);
    }
  });

  test("an unsupported extension is rejected with UNSUPPORTED_FILE_TYPE (415)", () => {
    for (const extension of [".xls", ".txt", ""]) {
      assert.throws(
        () => getParserCreator(extension),
        (error) => {
          return (
            error instanceof AppError &&
            error.code === "UNSUPPORTED_FILE_TYPE" &&
            error.statusCode === 415
          );
        },
      );
    }
  });
});

test("keeps a non-ASCII file name exactly as the browser sent it", async () => {
  const name = "données-ڈیٹا.csv";
  const res = await sendFile(Buffer.from(CSV), name);

  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.fileName, name);
});

describe("POST /api/datasets/upload: valid files", () => {
  test("accepts a CSV file and returns dimensions, columns and a preview", async () => {
    const res = await sendFile(Buffer.from(CSV), "sales.csv");
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    const data = res.body.data;
    assert.equal(data.fileName, "sales.csv");
    assert.equal(data.fileType, "csv");
    assert.equal(data.sheetName, null);
    assert.deepEqual(data.sheetNames, []);
    assert.equal(data.rowCount, 2);
    assert.equal(data.columnCount, 2);
    assert.deepEqual(
      data.columns.map((c) => c.name),
      ["Region", "Sales"],
    );
    assert.deepEqual(data.preview, [
      ["North", "100"],
      ["South", "250"],
    ]);
  });

  test("the file extension is matched case-insensitively", async () => {
    const res = await sendFile(Buffer.from(CSV), "SALES.CSV");
    assert.equal(res.status, 201, JSON.stringify(res.body));
  });

  test("accepts an XLSX file and uses the first worksheet by default", async () => {
    const buffer = workbookBuffer([
      ["Jan", [["a"], [1]]],
      ["Feb", [["b"], [2]]],
    ]);
    const res = await sendFile(buffer, "months.xlsx");
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.fileType, "xlsx");
    assert.equal(res.body.data.sheetName, "Jan");
    assert.deepEqual(res.body.data.sheetNames, ["Jan", "Feb"]);
    assert.deepEqual(res.body.data.preview, [[1]]);
  });

  test('reads the worksheet named in the "sheet" field', async () => {
    const buffer = workbookBuffer([
      ["Jan", [["a"], [1]]],
      ["Feb", [["b"], [2]]],
    ]);
    const res = await sendFile(buffer, "months.xlsx", { sheet: "Feb" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.sheetName, "Feb");
    assert.deepEqual(res.body.data.preview, [[2]]);
  });

  test("the preview is capped at 10 rows but rowCount covers the whole file", async () => {
    const lines = Array.from({ length: 25 }, (_, i) => `${i + 1},x`);
    const res = await sendFile(
      Buffer.from(`id,tag\n${lines.join("\n")}\n`),
      "big.csv",
    );
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.rowCount, 25);
    assert.equal(res.body.data.preview.length, 10);
  });
});

describe("POST /api/datasets/upload: rejected requests", () => {
  test("no file at all gives NO_FILE (400)", async () => {
    assertError(await request(app).post(URL), 400, "NO_FILE");
  });

  test("a file in the wrong form field gives INVALID_UPLOAD (400)", async () => {
    assertError(
      await sendFile(Buffer.from(CSV), "sales.csv", { fieldName: "upload" }),
      400,
      "INVALID_UPLOAD",
    );
  });

  test("more than one file gives INVALID_UPLOAD (400)", async () => {
    const res = await request(app)
      .post(URL)
      .attach("file", Buffer.from(CSV), "a.csv")
      .attach("file", Buffer.from(CSV), "b.csv");
    assertError(res, 400, "INVALID_UPLOAD");
  });

  test("an unsupported type (.txt) gives UNSUPPORTED_FILE_TYPE (415)", async () => {
    assertError(
      await sendFile(Buffer.from("hello"), "notes.txt"),
      415,
      "UNSUPPORTED_FILE_TYPE",
    );
  });

  test("a legacy .xls file gets the specific .xls message (415)", async () => {
    const res = await sendFile(
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0]),
      "old.xls",
    );
    assertError(res, 415, "UNSUPPORTED_FILE_TYPE");
    assert.match(res.body.error.message, /\.xls/);
  });

  test("a zero-byte file gives EMPTY_FILE (400)", async () => {
    assertError(
      await sendFile(Buffer.alloc(0), "empty.csv"),
      400,
      "EMPTY_FILE",
    );
  });

  test("a header with no data rows gives NO_RECORDS (422)", async () => {
    assertError(
      await sendFile(Buffer.from("A,B\n"), "header-only.csv"),
      422,
      "NO_RECORDS",
    );
  });

  test("a ZIP renamed to .csv gives INVALID_CONTENT (422)", async () => {
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
    assertError(await sendFile(zip, "fake.csv"), 422, "INVALID_CONTENT");
  });

  test("text renamed to .xlsx gives INVALID_CONTENT (422)", async () => {
    assertError(
      await sendFile(Buffer.from(CSV), "fake.xlsx"),
      422,
      "INVALID_CONTENT",
    );
  });

  test("a corrupt .xlsx gives INVALID_CONTENT (422)", async () => {
    const corrupt = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from("garbage garbage"),
    ]);
    assertError(await sendFile(corrupt, "broken.xlsx"), 422, "INVALID_CONTENT");
  });

  test("an unknown worksheet name gives SHEET_NOT_FOUND (400)", async () => {
    const buffer = workbookBuffer([["Jan", [["a"], [1]]]]);
    const res = await sendFile(buffer, "months.xlsx", { sheet: "Nope" });
    assertError(res, 400, "SHEET_NOT_FOUND");
    assert.match(res.body.error.message, /Nope/);
  });

  test("a file over the size limit gives FILE_TOO_LARGE (413)", async () => {
    const tooBig = Buffer.alloc(config.maxUploadMb * 1024 * 1024 + 1, "a");
    const res = await sendFile(tooBig, "huge.csv");
    assertError(res, 413, "FILE_TOO_LARGE");
    assert.match(
      res.body.error.message,
      new RegExp(`${config.maxUploadMb} MB`),
    );
  });
});
