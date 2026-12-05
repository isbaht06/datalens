import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import * as XLSX from "xlsx";
import { config } from "../src/config/env.js";
import { Dataset } from "../src/models/Dataset.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { getParserCreator } from "../src/services/parsing/parserSelector.js";

// REAL MongoDB persistence tests (decision D34). Run with:  npm run test:db
// They use the real Mongoose model and the real dataset service against Atlas, but ONLY in the
// separate database "datalens_test", which is wiped at the start and the end. Files go to a
// temporary folder. The normal `npm test` never runs this file and needs no internet.

const TEST_DB = "datalens_test";
const LIMITS = { maxRows: config.maxRows, maxColumns: config.maxColumns };

let baseDir; // temporary storage folder
let service; // the real dataset service
let csvId;
let csvOriginal;
let xlsxId;

// Connects to the TEST database only. The name check means a mistake can never wipe real data.
async function connect() {
  await mongoose.connect(config.mongodbUri, {
    dbName: TEST_DB,
    serverSelectionTimeoutMS: 10000,
  });
  if (mongoose.connection.name !== TEST_DB) {
    await mongoose.disconnect();
    throw new Error(
      `Refusing to run: connected to "${mongoose.connection.name}", not "${TEST_DB}".`,
    );
  }
}

// "amount,label" plus n rows: 1,t1 / 2,t2 / ... (amount is numeric, label is categorical)
const csvBuffer = (n) => {
  const lines = ["amount,label"];
  for (let i = 1; i <= n; i += 1) lines.push(`${i},t${i}`);
  return Buffer.from(`${lines.join("\n")}\n`);
};

function workbookBuffer() {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["item", "qty"],
      ["pen", 1],
      ["ink", 2],
    ]),
    "Jan",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["item", "qty"],
      ["cup", 10],
      ["mug", 20],
      ["jar", 30],
    ]),
    "Feb",
  );
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

// Parses with the real Factory Method, then saves through the real service. Returns the dataset id.
async function save(buffer, originalName, sheet) {
  const parsed = getParserCreator(path.extname(originalName)).parseFile(
    { buffer, sheet },
    LIMITS,
  );
  const saved = await service.createDataset({
    originalName,
    sizeBytes: buffer.length,
    buffer,
    parsed,
    limits: LIMITS,
  });
  return saved.datasetId;
}

const storedPath = (id, extension = "csv") =>
  path.join(baseDir, `${id}.${extension}`);
const exists = (filePath) =>
  fs.access(filePath).then(
    () => true,
    () => false,
  );
const isError = (code, status) => (error) =>
  error.code === code && error.statusCode === status;

describe("real MongoDB persistence (database datalens_test)", () => {
  before(async () => {
    assert.ok(
      config.mongodbUri,
      "MONGODB_URI is empty. Set it in server/.env.",
    );
    await connect();
    await Dataset.deleteMany({}); // the test database only (see the name check in connect)
    baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-realdb-test-"));
    service = createDatasetService({ baseDir });

    csvOriginal = csvBuffer(25);
    csvId = await save(csvOriginal, "real-db-test.csv");
    xlsxId = await save(workbookBuffer(), "months.xlsx", "Feb");
  });

  after(async () => {
    if (
      mongoose.connection.readyState === 1 &&
      mongoose.connection.name === TEST_DB
    ) {
      await Dataset.deleteMany({});
    }
    await mongoose.disconnect();
    if (baseDir) await fs.rm(baseDir, { recursive: true, force: true });
  });

  test("the tests are connected to the test database only", () => {
    assert.equal(mongoose.connection.name, TEST_DB);
    assert.equal(mongoose.connection.readyState, 1);
  });

  test("createDataset stores a real document and the unchanged original file", async () => {
    const doc = await Dataset.findById(csvId).lean();
    assert.ok(doc, "the Dataset document must exist in MongoDB");
    assert.equal(doc.originalName, "real-db-test.csv");
    assert.equal(doc.storedFileName, `${csvId}.csv`);
    assert.equal(doc.fileType, "csv");
    assert.equal(doc.rowCount, 25);
    assert.equal(doc.columnCount, 2);
    assert.equal(doc.status, "uploaded");
    assert.deepEqual(
      doc.columns.map((c) => [c.name, c.type]),
      [
        ["amount", "numeric"],
        ["label", "categorical"],
      ],
    );
    assert.deepEqual(doc.limits, LIMITS);
    assert.ok(doc.createdAt instanceof Date);

    assert.ok(
      (await fs.readFile(storedPath(csvId))).equals(csvOriginal),
      "stored bytes must equal the upload",
    );
  });

  test("the real save enforces the schema rules and stores nothing when they fail", async () => {
    const wrongName = new mongoose.Types.ObjectId();
    const bad = new Dataset({
      _id: new mongoose.Types.ObjectId(),
      originalName: "bad.csv",
      storedFileName: `${wrongName}.csv`, // belongs to a different dataset id
      fileType: "csv",
      sizeBytes: 5,
      rowCount: 1,
      columnCount: 1,
      columns: [{ index: 0, name: "a", originalName: "a" }],
      limits: LIMITS,
    });
    await assert.rejects(
      bad.save(),
      (error) =>
        error.name === "ValidationError" && "storedFileName" in error.errors,
    );
    assert.equal(await Dataset.countDocuments({ _id: bad._id }), 0);
  });

  test("getDataset returns the saved metadata and column types, without internal fields", async () => {
    const detail = await service.getDataset(csvId);
    assert.equal(detail.datasetId, csvId);
    assert.equal(detail.originalName, "real-db-test.csv");
    assert.equal(detail.rowCount, 25);
    assert.deepEqual(
      detail.columns.map((c) => [c.name, c.type]),
      [
        ["amount", "numeric"],
        ["label", "categorical"],
      ],
    );
    assert.equal(detail.storedFileName, undefined);
    assert.equal(detail.limits, undefined);

    const xlsx = await service.getDataset(xlsxId);
    assert.equal(xlsx.sheetName, "Feb");
    assert.deepEqual(xlsx.sheetNames, ["Jan", "Feb"]);
    assert.deepEqual(
      xlsx.columns.map((c) => [c.name, c.type]),
      [
        ["item", "categorical"],
        ["qty", "numeric"],
      ],
    );
  });

  test("rows come from the stored file: CSV pages, and the chosen worksheet with native numbers", async () => {
    const page = await service.getDatasetRows(csvId, { page: 2, limit: 10 });
    assert.equal(page.totalRows, 25);
    assert.equal(page.totalPages, 3);
    assert.deepEqual(page.rows[0], {
      rowNumber: 11,
      values: ["11", "t11"],
      missing: [],
    });
    assert.equal(page.rows.length, 10);

    const feb = await service.getDatasetRows(xlsxId, { page: 1, limit: 10 });
    assert.equal(feb.sheetName, "Feb");
    assert.deepEqual(
      feb.rows.map((row) => row.values),
      [
        ["cup", 10],
        ["mug", 20],
        ["jar", 30],
      ],
    );
  });

  test("the history lists real datasets newest first and pages without overlap", async () => {
    const a = await save(csvBuffer(2), "history-a.csv");
    const b = await save(csvBuffer(2), "history-b.csv");
    const c = await save(csvBuffer(2), "history-c.csv");

    const total = await Dataset.countDocuments({});
    const seen = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages) {
      const result = await service.listDatasets({ page, limit: 2 });
      assert.equal(result.totalDatasets, total);
      totalPages = result.totalPages;
      seen.push(...result.datasets.map((d) => d.datasetId));
      page += 1;
    }
    assert.equal(seen.length, total);
    assert.equal(
      new Set(seen).size,
      total,
      "no dataset may appear on two pages",
    );
    assert.deepEqual(
      seen.slice(0, 3),
      [c, b, a],
      "the newest datasets come first",
    );

    const past = await service.listDatasets({ page: totalPages + 1, limit: 2 });
    assert.deepEqual(past.datasets, []);
  });

  test("data survives a reconnect, and while disconnected the service reports DATABASE_UNAVAILABLE", async () => {
    const detailBefore = await service.getDataset(csvId);
    const rowsBefore = await service.getDatasetRows(csvId, {
      page: 2,
      limit: 10,
    });
    const xlsxBefore = await service.getDatasetRows(xlsxId, {
      page: 1,
      limit: 10,
    });

    await mongoose.disconnect();
    assert.equal(mongoose.connection.readyState, 0);
    await assert.rejects(
      service.getDataset(csvId),
      isError("DATABASE_UNAVAILABLE", 503),
    );
    await assert.rejects(
      service.listDatasets({ page: 1, limit: 10 }),
      isError("DATABASE_UNAVAILABLE", 503),
    );

    await connect(); // a fresh connection, like a restarted server
    assert.deepEqual(await service.getDataset(csvId), detailBefore);
    assert.deepEqual(
      await service.getDatasetRows(csvId, { page: 2, limit: 10 }),
      rowsBefore,
    );
    assert.deepEqual(
      await service.getDatasetRows(xlsxId, { page: 1, limit: 10 }),
      xlsxBefore,
    );
  });

  test("delete removes the document and the stored file, leaves others alone, and a retry works", async () => {
    const keepBuffer = csvBuffer(7);
    const keep = await save(keepBuffer, "keep.csv");
    const remove = await save(csvBuffer(3), "remove.csv");

    assert.deepEqual(await service.deleteDataset(remove), {
      datasetId: remove,
      deleted: true,
    });
    assert.equal(await Dataset.findById(remove), null);
    assert.equal(await exists(storedPath(remove)), false);
    await assert.rejects(
      service.getDataset(remove),
      isError("DATASET_NOT_FOUND", 404),
    );
    await assert.rejects(
      service.deleteDataset(remove),
      isError("DATASET_NOT_FOUND", 404),
    );

    assert.ok(
      (await fs.readFile(storedPath(keep))).equals(keepBuffer),
      "the other file is unchanged",
    );
    assert.equal((await service.getDataset(keep)).rowCount, 7);

    // A half-finished earlier delete: the file is already gone, the record still exists.
    const half = await save(csvBuffer(3), "half.csv");
    await fs.rm(storedPath(half));
    assert.equal((await service.deleteDataset(half)).deleted, true);
    assert.equal(await Dataset.findById(half), null);
  });

  test("no orphans: every document has its file and every file has its document", async () => {
    const ids = (await Dataset.find({}, "_id").lean())
      .map((doc) => String(doc._id))
      .sort();
    const files = (await fs.readdir(baseDir))
      .map((name) => path.parse(name).name)
      .sort();
    assert.deepEqual(files, ids);
  });

  test("timing of re-reading a large stored file (decision D41)", async (t) => {
    const rows = Math.min(config.maxRows, 100000);
    const id = await save(csvBuffer(rows), "large.csv");
    const lastPage = Math.ceil(rows / 50);

    const start = performance.now();
    const first = await service.getDatasetRows(id, { page: 1, limit: 50 });
    const firstMs = Math.round(performance.now() - start);
    const middle = performance.now();
    const last = await service.getDatasetRows(id, {
      page: lastPage,
      limit: 50,
    });
    const lastMs = Math.round(performance.now() - middle);

    assert.equal(first.rows.length, 50);
    assert.equal(last.rows.at(-1).rowNumber, rows);
    t.diagnostic(
      `rows request on a ${rows.toLocaleString("en-US")}-row file: page 1 took ${firstMs} ms, last page took ${lastMs} ms`,
    );
  });
});
