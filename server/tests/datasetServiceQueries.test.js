import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as XLSX from "xlsx";
import { createDatasetService } from "../src/services/datasetService.js";
import { saveOriginalFile } from "../src/services/storage/fileStorage.js";
import { getParserCreator } from "../src/services/parsing/parserSelector.js";
import { AppError } from "../src/utils/AppError.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";

// Offline tests for list, get, rows and delete (decisions D38 to D41): a fake model replaces
// Mongoose and real files live in a temporary folder. Real Atlas checks come in Step 8e.

let rootDir;
before(async () => {
  rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-queries-test-"));
});
after(async () => {
  await fs.rm(rootDir, { recursive: true, force: true });
});

const newId = () => crypto.randomBytes(12).toString("hex"); // same shape as an ObjectId
const at = (seconds) => new Date(Date.UTC(2026, 10, 26, 10, 0, seconds));
const LIMITS = { maxRows: 100000, maxColumns: 200 };
const dbDown = (call) => ({
  [call]: Object.assign(new Error("connection lost"), {
    name: "MongoNetworkError",
  }),
});

// A fresh service, fake model and storage folder for every test.
async function setup({ connected = true } = {}) {
  const baseDir = await fs.mkdtemp(path.join(rootDir, "t-"));
  const model = createFakeDatasetModel();
  const state = { connected };
  const logLines = [];
  const logger = { error: (...parts) => logLines.push(parts.join(" ")) };
  const service = createDatasetService({
    model,
    baseDir,
    isConnected: () => state.connected,
    logger,
  });
  return { baseDir, model, state, logLines, service };
}

// "id,tag" header plus n rows: 1,t1 / 2,t2 / ...
const csvBuffer = (n = 3) =>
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

const COLUMNS = [
  {
    index: 0,
    name: "id",
    originalName: "id",
    renamed: false,
    reason: null,
    type: null,
  },
  {
    index: 1,
    name: "tag",
    originalName: "tag",
    renamed: false,
    reason: null,
    type: null,
  },
];

// Stores a REAL file in the temporary folder and puts a matching record in the fake model.
async function seed(env, options = {}) {
  const {
    id = newId(),
    fileType = "csv",
    buffer = csvBuffer(3),
    rowCount = 3,
    columnCount = 2,
    sheetName = null,
    originalName = "sales.csv",
    ...rest
  } = options;
  const storedFileName = await saveOriginalFile(
    { datasetId: id, fileType, buffer },
    env.baseDir,
  );
  return env.model.add({
    _id: id,
    originalName,
    storedFileName,
    fileType,
    sheetName,
    sheetNames: [],
    sizeBytes: buffer.length,
    rowCount,
    columnCount,
    columns: COLUMNS,
    limits: LIMITS,
    status: "uploaded",
    ...rest,
  });
}

const exists = (filePath) =>
  fs.access(filePath).then(
    () => true,
    () => false,
  );
const fileOf = (env, record) =>
  path.join(env.baseDir, `${record._id}.${record.fileType}`);

const isAppError = (code, status) => (error) =>
  error instanceof AppError &&
  error.code === code &&
  error.statusCode === status;

describe("listDatasets", () => {
  test("lists newest first, pages through the history and returns summaries only", async () => {
    const env = await setup();
    for (let i = 1; i <= 5; i += 1) {
      await seed(env, { originalName: `file${i}.csv`, createdAt: at(i) });
    }

    const page1 = await env.service.listDatasets({ page: 1, limit: 2 });
    const page2 = await env.service.listDatasets({ page: 2, limit: 2 });
    const page3 = await env.service.listDatasets({ page: 3, limit: 2 });

    assert.deepEqual(
      page1.datasets.map((d) => d.originalName),
      ["file5.csv", "file4.csv"],
    );
    assert.deepEqual(
      page2.datasets.map((d) => d.originalName),
      ["file3.csv", "file2.csv"],
    );
    assert.deepEqual(
      page3.datasets.map((d) => d.originalName),
      ["file1.csv"],
    );
    assert.equal(page1.totalDatasets, 5);
    assert.equal(page1.totalPages, 3);
    assert.equal(page1.page, 1);
    assert.equal(page1.limit, 2);

    const summary = page1.datasets[0];
    assert.deepEqual(Object.keys(summary).sort(), [
      "columnCount",
      "createdAt",
      "datasetId",
      "fileType",
      "originalName",
      "rowCount",
      "sheetName",
      "sizeBytes",
      "status",
      "updatedAt",
    ]);
    assert.match(summary.datasetId, /^[a-f0-9]{24}$/);
  });

  test("datasets created at the same moment are ordered by id, so pages never overlap", async () => {
    const env = await setup();
    const idOne = `${"0".repeat(23)}1`;
    const idTwo = `${"0".repeat(23)}2`;
    await seed(env, { id: idOne, createdAt: at(1) });
    await seed(env, { id: idTwo, createdAt: at(1) });

    const first = await env.service.listDatasets({ page: 1, limit: 1 });
    const second = await env.service.listDatasets({ page: 2, limit: 1 });

    assert.equal(first.datasets[0].datasetId, idTwo);
    assert.equal(second.datasets[0].datasetId, idOne);
  });

  test("an empty history gives an empty list and zero pages", async () => {
    const env = await setup();
    const result = await env.service.listDatasets({ page: 1, limit: 10 });
    assert.deepEqual(result.datasets, []);
    assert.equal(result.totalDatasets, 0);
    assert.equal(result.totalPages, 0);
  });

  test("a page past the end gives an empty list while the totals stay true", async () => {
    const env = await setup();
    await seed(env, { createdAt: at(1) });
    await seed(env, { createdAt: at(2) });

    const result = await env.service.listDatasets({ page: 9, limit: 10 });

    assert.deepEqual(result.datasets, []);
    assert.equal(result.totalDatasets, 2);
    assert.equal(result.totalPages, 1);
  });

  test("when the database is not connected it fails fast with 503 and calls nothing", async () => {
    const env = await setup({ connected: false });
    await assert.rejects(
      env.service.listDatasets({ page: 1, limit: 10 }),
      isAppError("DATABASE_UNAVAILABLE", 503),
    );
    assert.equal(env.model.calls.countDocuments, 0);
    assert.equal(env.model.calls.find, 0);
  });

  test("a connection error from the database becomes 503", async () => {
    const env = await setup();
    Object.assign(env.model.failures, dbDown("countDocuments"));
    await assert.rejects(
      env.service.listDatasets({ page: 1, limit: 10 }),
      isAppError("DATABASE_UNAVAILABLE", 503),
    );
  });
});

describe("getDataset", () => {
  test("returns the metadata, worksheet names and column profile without internal fields", async () => {
    const env = await setup();
    const record = await seed(env, {
      fileType: "xlsx",
      buffer: workbookBuffer([
        [
          "Jan",
          [
            ["id", "tag"],
            [1, "a"],
          ],
        ],
        [
          "Feb",
          [
            ["id", "tag"],
            [2, "b"],
          ],
        ],
      ]),
      sheetName: "Feb",
      sheetNames: ["Jan", "Feb"],
      rowCount: 1,
      originalName: "months.xlsx",
    });

    const detail = await env.service.getDataset(String(record._id));

    assert.equal(detail.datasetId, String(record._id));
    assert.equal(detail.originalName, "months.xlsx");
    assert.equal(detail.fileType, "xlsx");
    assert.equal(detail.sheetName, "Feb");
    assert.deepEqual(detail.sheetNames, ["Jan", "Feb"]);
    assert.deepEqual(detail.columns, COLUMNS);
    assert.equal(detail.storedFileName, undefined);
    assert.equal(detail.limits, undefined);
  });

  test("an unknown id gives DATASET_NOT_FOUND (404)", async () => {
    const env = await setup();
    await assert.rejects(
      env.service.getDataset(newId()),
      isAppError("DATASET_NOT_FOUND", 404),
    );
  });

  test("an invalid id gives INVALID_DATASET_ID (400) before the database is used", async () => {
    const env = await setup({ connected: false }); // even with the database down
    const badIds = [
      "",
      "abc",
      "../secret",
      "G".repeat(24),
      "A".repeat(24),
      "a".repeat(23),
      "a".repeat(25),
      undefined,
      42,
    ];
    for (const id of badIds) {
      await assert.rejects(
        env.service.getDataset(id),
        isAppError("INVALID_DATASET_ID", 400),
        String(id),
      );
    }
    assert.equal(env.model.calls.findById, 0);
  });

  test("when the database is not connected it fails fast with 503", async () => {
    const env = await setup({ connected: false });
    await assert.rejects(
      env.service.getDataset(newId()),
      isAppError("DATABASE_UNAVAILABLE", 503),
    );
    assert.equal(env.model.calls.findById, 0);
  });
});

describe("getDatasetRows", () => {
  test("returns the dataset id and one page of real rows from the stored file", async () => {
    const env = await setup();
    const record = await seed(env, { buffer: csvBuffer(25), rowCount: 25 });

    const result = await env.service.getDatasetRows(String(record._id), {
      page: 2,
      limit: 10,
    });

    assert.equal(result.datasetId, String(record._id));
    assert.equal(result.totalRows, 25);
    assert.equal(result.totalPages, 3);
    assert.equal(result.rows.length, 10);
    assert.deepEqual(result.rows[0], { rowNumber: 11, values: ["11", "t11"], missing: [] });
  });

  test("an unknown id gives 404 and an invalid id gives 400", async () => {
    const env = await setup();
    await assert.rejects(
      env.service.getDatasetRows(newId(), { page: 1, limit: 10 }),
      isAppError("DATASET_NOT_FOUND", 404),
    );
    await assert.rejects(
      env.service.getDatasetRows("not-an-id", { page: 1, limit: 10 }),
      isAppError("INVALID_DATASET_ID", 400),
    );
  });

  test("a deleted stored file gives STORED_FILE_MISSING (404)", async () => {
    const env = await setup();
    const record = await seed(env);
    await fs.rm(fileOf(env, record));

    await assert.rejects(
      env.service.getDatasetRows(String(record._id), { page: 1, limit: 10 }),
      isAppError("STORED_FILE_MISSING", 404),
    );
  });

  test("a file that no longer matches its record gives STORED_FILE_UNREADABLE and is logged", async () => {
    const env = await setup();
    const record = await seed(env, { buffer: csvBuffer(3), rowCount: 4 }); // record says 4 rows

    await assert.rejects(
      env.service.getDatasetRows(String(record._id), { page: 1, limit: 10 }),
      isAppError("STORED_FILE_UNREADABLE", 500),
    );
    assert.equal(env.logLines.length, 1);
    assert.ok(env.logLines[0].includes(String(record._id)));
  });

  test("an XLSX dataset is read from the worksheet saved on its record", async () => {
    const env = await setup();
    const record = await seed(env, {
      fileType: "xlsx",
      buffer: workbookBuffer([
        ["Jan", [["a"], [1]]],
        ["Feb", [["b"], [10], [20]]],
      ]),
      sheetName: "Feb",
      rowCount: 2,
      columnCount: 1,
    });

    const result = await env.service.getDatasetRows(String(record._id), {
      page: 1,
      limit: 10,
    });

    assert.equal(result.sheetName, "Feb");
    assert.deepEqual(
      result.rows.map((row) => row.values),
      [[10], [20]],
    );
  });
});

describe("deleteDataset", () => {
  test("removes the stored file and the record, and the dataset can no longer be opened", async () => {
    const env = await setup();
    const record = await seed(env);

    const result = await env.service.deleteDataset(String(record._id));

    assert.deepEqual(result, { datasetId: String(record._id), deleted: true });
    assert.equal(await exists(fileOf(env, record)), false);
    assert.equal(env.model.store.has(String(record._id)), false);
    await assert.rejects(
      env.service.getDataset(String(record._id)),
      isAppError("DATASET_NOT_FOUND", 404),
    );
  });

  test("an unknown id gives 404 and leaves other datasets alone", async () => {
    const env = await setup();
    const other = await seed(env);

    await assert.rejects(
      env.service.deleteDataset(newId()),
      isAppError("DATASET_NOT_FOUND", 404),
    );

    assert.equal(await exists(fileOf(env, other)), true);
    assert.equal(env.model.store.has(String(other._id)), true);
  });

  test("a retry works when the stored file is already missing", async () => {
    const env = await setup();
    const record = await seed(env);
    await fs.rm(fileOf(env, record)); // a half-finished earlier delete

    const result = await env.service.deleteDataset(String(record._id));

    assert.equal(result.deleted, true);
    assert.equal(env.model.store.has(String(record._id)), false);
  });

  test("a failed record delete returns an error, keeps the record, and a retry finishes the job", async () => {
    const env = await setup();
    const record = await seed(env);
    Object.assign(env.model.failures, dbDown("deleteOne"));

    await assert.rejects(
      env.service.deleteDataset(String(record._id)),
      isAppError("DATABASE_UNAVAILABLE", 503),
    );
    assert.equal(
      await exists(fileOf(env, record)),
      false,
      "the file was removed first",
    );
    assert.equal(
      env.model.store.has(String(record._id)),
      true,
      "the record is still there",
    );
    assert.ok(
      await env.service.getDataset(String(record._id)),
      "the dataset can still be found",
    );

    env.model.failures.deleteOne = null; // the database is back
    const retry = await env.service.deleteDataset(String(record._id));
    assert.equal(retry.deleted, true);
    assert.equal(env.model.store.has(String(record._id)), false);
  });

  test("a file that cannot be deleted keeps the record and never reaches the database delete", async () => {
    const env = await setup();
    const record = await seed(env);
    // Replace the file with a folder of the same name: deleting it fails, and not as "missing".
    await fs.rm(fileOf(env, record));
    await fs.mkdir(fileOf(env, record));

    await assert.rejects(
      env.service.deleteDataset(String(record._id)),
      (error) => {
        assert.notEqual(error.code, "ENOENT");
        assert.notEqual(error.code, "DATASET_NOT_FOUND");
        return true;
      },
    );
    assert.equal(env.model.store.has(String(record._id)), true);
    assert.equal(env.model.calls.deleteOne, 0);
  });

  test("deleting one dataset never affects another dataset's file or record", async () => {
    const env = await setup();
    const keepBuffer = csvBuffer(7);
    const keep = await seed(env, { buffer: keepBuffer, rowCount: 7 });
    const remove = await seed(env);

    await env.service.deleteDataset(String(remove._id));

    assert.ok(
      (await fs.readFile(fileOf(env, keep))).equals(keepBuffer),
      "the other file is unchanged",
    );
    assert.equal(env.model.store.has(String(keep._id)), true);
  });

  test("a damaged record that names another dataset's file still only deletes its own file", async () => {
    const env = await setup();
    const victimBuffer = csvBuffer(5);
    const victim = await seed(env, { buffer: victimBuffer, rowCount: 5 });
    const damaged = await seed(env);
    damaged.storedFileName = victim.storedFileName; // simulate a corrupted record

    await env.service.deleteDataset(String(damaged._id));

    assert.equal(
      await exists(path.join(env.baseDir, `${damaged._id}.csv`)),
      false,
      "its own file is gone",
    );
    assert.ok(
      (await fs.readFile(fileOf(env, victim))).equals(victimBuffer),
      "the other file survived",
    );
    assert.equal(env.model.store.has(String(victim._id)), true);
    assert.equal(env.model.store.has(String(damaged._id)), false);
  });

  test("when the database is not connected nothing is deleted", async () => {
    const env = await setup({ connected: false });
    const record = await seed(env);

    await assert.rejects(
      env.service.deleteDataset(String(record._id)),
      isAppError("DATABASE_UNAVAILABLE", 503),
    );

    assert.equal(await exists(fileOf(env, record)), true);
    assert.equal(env.model.store.has(String(record._id)), true);
    assert.equal(env.model.calls.findById, 0);
  });

  test("an invalid id gives 400 without touching the database", async () => {
    const env = await setup();
    await assert.rejects(
      env.service.deleteDataset("../etc/passwd"),
      isAppError("INVALID_DATASET_ID", 400),
    );
    assert.equal(env.model.calls.findById, 0);
    assert.equal(env.model.calls.deleteOne, 0);
  });
});

describe("service round trip with the shared fake model", () => {
  test("createDataset, then list, get, rows and delete all agree", async () => {
    const env = await setup();
    const buffer = csvBuffer(3);
    const parsed = getParserCreator(".csv").parseFile({ buffer }, LIMITS); // real Factory Method parse

    const created = await env.service.createDataset({
      originalName: "round.csv",
      sizeBytes: buffer.length,
      buffer,
      parsed,
      limits: LIMITS,
    });

    const list = await env.service.listDatasets({ page: 1, limit: 10 });
    assert.equal(list.totalDatasets, 1);
    assert.equal(list.datasets[0].datasetId, created.datasetId);

    const detail = await env.service.getDataset(created.datasetId);
    assert.equal(detail.originalName, "round.csv");
    assert.equal(detail.rowCount, 3);
    assert.deepEqual(
      detail.columns.map((column) => column.name),
      ["id", "tag"],
    );

    const rows = await env.service.getDatasetRows(created.datasetId, {
      page: 1,
      limit: 10,
    });
    assert.equal(rows.totalRows, 3);
    assert.deepEqual(rows.rows[0], { rowNumber: 1, values: ["1", "t1"], missing: [] });

    await env.service.deleteDataset(created.datasetId);
    assert.equal(
      (await env.service.listDatasets({ page: 1, limit: 10 })).totalDatasets,
      0,
    );
    assert.equal(
      await exists(path.join(env.baseDir, `${created.datasetId}.csv`)),
      false,
    );
  });
});
