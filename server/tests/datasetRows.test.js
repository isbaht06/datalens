import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as XLSX from "xlsx";
import { loadDatasetRows } from "../src/services/datasetRows.js";
import { saveOriginalFile } from "../src/services/storage/fileStorage.js";
import { datasetError } from "../src/utils/datasetErrors.js";
import { AppError } from "../src/utils/AppError.js";

// Offline tests for loadDatasetRows: real files in a temporary folder, no MongoDB.

const newId = () => crypto.randomBytes(12).toString("hex"); // same shape as an ObjectId
const DEFAULT_LIMITS = { maxRows: 100000, maxColumns: 200 };

let baseDir;
before(async () => {
  baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-rows-test-"));
});
after(async () => {
  await fs.rm(baseDir, { recursive: true, force: true });
});

// Collects what would be written to the server log, so tests stay quiet and can inspect it.
function makeLogger() {
  const lines = [];
  return { lines, error: (...parts) => lines.push(parts.join(" ")) };
}

// Saves a file in the temporary folder and returns a record shaped like a Dataset.
async function store({ fileType, buffer, ...overrides }) {
  const id = newId();
  const storedFileName = await saveOriginalFile(
    { datasetId: id, fileType, buffer },
    baseDir,
  );
  return {
    _id: id,
    storedFileName,
    fileType,
    sheetName: null,
    limits: DEFAULT_LIMITS,
    ...overrides, // each test states its own rowCount and columnCount
  };
}

// "id,tag" header plus n rows: 1,t1 / 2,t2 / ...
const numberedCsv = (n) =>
  Buffer.from(
    `id,tag\n${Array.from({ length: n }, (_, i) => `${i + 1},t${i + 1}`).join("\n")}\n`,
  );

function workbookBuffer(sheets) {
  const workbook = XLSX.utils.book_new();
  for (const [name, rows] of sheets) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

const isDatasetError = (code, status) => (error) =>
  error instanceof AppError &&
  error.code === code &&
  error.statusCode === status;

const read = (record, paging, logger = makeLogger()) =>
  loadDatasetRows(record, paging, { baseDir, logger });

describe("loadDatasetRows: paging real rows", () => {
  test("first page returns the first rows with row numbers and page info", async () => {
    const record = await store({
      fileType: "csv",
      buffer: numberedCsv(25),
      rowCount: 25,
      columnCount: 2,
    });
    const result = await read(record, { page: 1, limit: 10 });

    assert.equal(result.page, 1);
    assert.equal(result.limit, 10);
    assert.equal(result.totalRows, 25);
    assert.equal(result.totalPages, 3);
    assert.equal(result.sheetName, null);
    assert.deepEqual(
      result.rows.map((row) => row.rowNumber),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    );
    assert.deepEqual(result.rows[0], { rowNumber: 1, values: ["1", "t1"], missing: [] });
    assert.deepEqual(result.rows[9], { rowNumber: 10, values: ["10", "t10"], missing: [] });
  });

  test("a middle page continues the numbering", async () => {
    const record = await store({
      fileType: "csv",
      buffer: numberedCsv(25),
      rowCount: 25,
      columnCount: 2,
    });
    const result = await read(record, { page: 2, limit: 10 });

    assert.equal(result.rows.length, 10);
    assert.equal(result.rows[0].rowNumber, 11);
    assert.deepEqual(result.rows[0].values, ["11", "t11"]);
    assert.equal(result.rows[9].rowNumber, 20);
  });

  test("the last page can be partial", async () => {
    const record = await store({
      fileType: "csv",
      buffer: numberedCsv(25),
      rowCount: 25,
      columnCount: 2,
    });
    const result = await read(record, { page: 3, limit: 10 });

    assert.deepEqual(
      result.rows.map((row) => row.rowNumber),
      [21, 22, 23, 24, 25],
    );
    assert.deepEqual(result.rows[4].values, ["25", "t25"]);
  });

  test("a page past the end gives an empty list, not an error", async () => {
    const record = await store({
      fileType: "csv",
      buffer: numberedCsv(25),
      rowCount: 25,
      columnCount: 2,
    });
    const result = await read(record, { page: 9, limit: 10 });

    assert.deepEqual(result.rows, []);
    assert.equal(result.totalRows, 25);
    assert.equal(result.totalPages, 3);
  });

  test("blank lines are not records: row numbers count real records only", async () => {
    const buffer = Buffer.from("a,b\n1,x\n\n2,y\n\n3,z\n");
    const record = await store({
      fileType: "csv",
      buffer,
      rowCount: 3,
      columnCount: 2,
    });
    const result = await read(record, { page: 1, limit: 10 });

    assert.equal(result.totalRows, 3);
    assert.deepEqual(result.rows, [
      { rowNumber: 1, values: ["1", "x"], missing: [] },
      { rowNumber: 2, values: ["2", "y"], missing: [] },
      { rowNumber: 3, values: ["3", "z"], missing: [] },
    ]);
  });
});

describe("loadDatasetRows: stored worksheet and stored limits", () => {
  test("an XLSX dataset is read from the worksheet saved on its record, with native values", async () => {
    const buffer = workbookBuffer([
      ["Jan", [["a"], [1], [2]]],
      ["Feb", [["b"], [10], [20], [30]]],
    ]);
    const feb = await store({
      fileType: "xlsx",
      buffer,
      sheetName: "Feb",
      rowCount: 3,
      columnCount: 1,
    });
    const jan = await store({
      fileType: "xlsx",
      buffer,
      sheetName: "Jan",
      rowCount: 2,
      columnCount: 1,
    });

    const febResult = await read(feb, { page: 1, limit: 10 });
    assert.equal(febResult.sheetName, "Feb");
    assert.deepEqual(
      febResult.rows.map((row) => row.values),
      [[10], [20], [30]],
    );

    const janResult = await read(jan, { page: 1, limit: 10 });
    assert.equal(janResult.sheetName, "Jan");
    assert.deepEqual(
      janResult.rows.map((row) => row.values),
      [[1], [2]],
    );
  });

  test("the limits saved on the record are used, not the current configuration", async () => {
    const buffer = numberedCsv(25);
    const allowed = await store({
      fileType: "csv",
      buffer,
      rowCount: 25,
      columnCount: 2,
      limits: { maxRows: 25, maxColumns: 200 },
    });
    const tooSmall = await store({
      fileType: "csv",
      buffer,
      rowCount: 25,
      columnCount: 2,
      limits: { maxRows: 20, maxColumns: 200 },
    });

    // The current MAX_ROWS is far above 20, so only the stored limit can cause this failure.
    assert.equal((await read(allowed, { page: 1, limit: 5 })).totalRows, 25);
    await assert.rejects(
      read(tooSmall, { page: 1, limit: 5 }),
      isDatasetError("STORED_FILE_UNREADABLE", 500),
    );
  });

  test("two datasets each read their own file", async () => {
    const first = await store({
      fileType: "csv",
      buffer: Buffer.from("n\nfirst\n"),
      rowCount: 1,
      columnCount: 1,
    });
    const second = await store({
      fileType: "csv",
      buffer: Buffer.from("n\nsecond\n"),
      rowCount: 1,
      columnCount: 1,
    });

    assert.deepEqual(
      (await read(first, { page: 1, limit: 5 })).rows[0].values,
      ["first"],
    );
    assert.deepEqual(
      (await read(second, { page: 1, limit: 5 })).rows[0].values,
      ["second"],
    );
  });
});

describe("loadDatasetRows: damaged or missing files", () => {
  test("a missing stored file gives STORED_FILE_MISSING (404)", async () => {
    const record = {
      _id: newId(),
      storedFileName: `${newId()}.csv`,
      fileType: "csv",
      sheetName: null,
      limits: DEFAULT_LIMITS,
      rowCount: 1,
      columnCount: 1,
    };
    await assert.rejects(
      read(record, { page: 1, limit: 10 }),
      isDatasetError("STORED_FILE_MISSING", 404),
    );
  });

  test("a file with a different row count than the record is STORED_FILE_UNREADABLE", async () => {
    const record = await store({
      fileType: "csv",
      buffer: numberedCsv(24),
      rowCount: 25,
      columnCount: 2,
    });
    await assert.rejects(
      read(record, { page: 1, limit: 10 }),
      isDatasetError("STORED_FILE_UNREADABLE", 500),
    );
  });

  test("a file with a different column count than the record is STORED_FILE_UNREADABLE", async () => {
    const record = await store({
      fileType: "csv",
      buffer: numberedCsv(25),
      rowCount: 25,
      columnCount: 3,
    });
    await assert.rejects(
      read(record, { page: 1, limit: 10 }),
      isDatasetError("STORED_FILE_UNREADABLE", 500),
    );
  });

  test("a stored file that is no longer a valid workbook is STORED_FILE_UNREADABLE", async () => {
    const record = await store({
      fileType: "xlsx",
      buffer: Buffer.from("this is not a workbook"),
      rowCount: 1,
      columnCount: 1,
    });
    await assert.rejects(
      read(record, { page: 1, limit: 10 }),
      isDatasetError("STORED_FILE_UNREADABLE", 500),
    );
  });

  test("technical detail is logged on the server and never put in the error message", async () => {
    const logger = makeLogger();
    const record = await store({
      fileType: "xlsx",
      buffer: Buffer.from("this is not a workbook"),
      rowCount: 1,
      columnCount: 1,
    });

    await assert.rejects(
      read(record, { page: 1, limit: 10 }, logger),
      (error) => {
        assert.equal(
          error.message,
          datasetError("STORED_FILE_UNREADABLE").message,
        );
        assert.doesNotMatch(error.message, /[\\/]|\.xlsx|datalens-rows-test/i);
        return true;
      },
    );
    assert.equal(logger.lines.length, 1);
    assert.ok(
      logger.lines[0].includes(record._id),
      "the log line names the dataset",
    );
  });
});

describe("loadDatasetRows: the original file", () => {
  test("reading never changes the stored file", async () => {
    const original = numberedCsv(25);
    const record = await store({
      fileType: "csv",
      buffer: original,
      rowCount: 25,
      columnCount: 2,
    });

    await read(record, { page: 1, limit: 10 });
    await read(record, { page: 3, limit: 10 });

    const onDisk = await fs.readFile(path.join(baseDir, record.storedFileName));
    assert.ok(
      onDisk.equals(original),
      "the stored bytes must still equal the uploaded bytes",
    );
  });
});
