import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDatasetService } from "../src/services/datasetService.js";
import { AppError } from "../src/utils/AppError.js";

// Tests the REAL service logic without MongoDB: a fake model replaces Mongoose and a
// temporary folder replaces server/uploads. (Real Atlas tests come in Step 11, decision D34.)

let rootDir;
before(async () => {
  rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-service-test-"));
});
after(async () => {
  await fs.rm(rootDir, { recursive: true, force: true });
});

// A fresh empty storage folder per test, so file counts are exact.
const newDir = () => fs.mkdtemp(path.join(rootDir, "t-"));

// Stands in for the Mongoose model. Records every instance and can be told to fail on save.
function makeFakeModel({ failWith } = {}) {
  const created = [];
  class FakeModel {
    constructor(data) {
      this.data = data;
      this._id = data._id;
      this.status = "uploaded";
      created.push(this);
    }
    async save() {
      if (failWith) throw failWith;
      this.createdAt = new Date("2026-11-26T10:00:00Z");
      return this;
    }
  }
  FakeModel.created = created;
  return FakeModel;
}

const limits = { maxRows: 100000, maxColumns: 200 };
const parsedCsv = () => ({
  fileType: "csv",
  sheetName: null,
  sheetNames: [],
  rowCount: 2,
  columnCount: 2,
  columns: [
    {
      index: 0,
      name: "Region",
      originalName: "Region",
      renamed: false,
      reason: null,
    },
    {
      index: 1,
      name: "Sales",
      originalName: "Sales",
      renamed: false,
      reason: null,
    },
  ],
});
const input = (overrides = {}) => {
  const buffer = Buffer.from("Region,Sales\nNorth,100\nSouth,250\n");
  return {
    originalName: "sales.csv",
    sizeBytes: buffer.length,
    buffer,
    parsed: parsedCsv(),
    limits,
    ...overrides,
  };
};

describe("dataset service (createDataset)", () => {
  test("saves the original file unchanged and a Dataset record with matching fields", async () => {
    const dir = await newDir();
    const Model = makeFakeModel();
    const service = createDatasetService({
      model: Model,
      baseDir: dir,
      isConnected: () => true,
    });
    const data = input();

    const result = await service.createDataset(data);

    assert.match(result.datasetId, /^[a-f0-9]{24}$/);
    assert.equal(result.status, "uploaded");
    const stored = await fs.readFile(path.join(dir, `${result.datasetId}.csv`));
    assert.ok(
      stored.equals(data.buffer),
      "stored bytes must equal the uploaded bytes",
    );

    assert.equal(Model.created.length, 1);
    const saved = Model.created[0].data;
    assert.equal(String(saved._id), result.datasetId);
    assert.equal(saved.storedFileName, `${result.datasetId}.csv`);
    assert.equal(saved.originalName, "sales.csv");
    assert.equal(saved.fileType, "csv");
    assert.equal(saved.rowCount, 2);
    assert.equal(saved.columnCount, 2);
    assert.equal(saved.columns.length, 2);
    assert.deepEqual(saved.limits, limits);
  });

  test("when the database save fails the stored file is removed and a connection error becomes 503", async () => {
    const dir = await newDir();
    const failure = Object.assign(new Error("connection lost"), {
      name: "MongoNetworkError",
    });
    const service = createDatasetService({
      model: makeFakeModel({ failWith: failure }),
      baseDir: dir,
      isConnected: () => true,
    });

    await assert.rejects(
      service.createDataset(input()),
      (error) =>
        error instanceof AppError &&
        error.code === "DATABASE_UNAVAILABLE" &&
        error.statusCode === 503,
    );
    assert.deepEqual(await fs.readdir(dir), [], "no orphan file may remain");
  });

  test("a schema validation failure also removes the file and is passed on unchanged", async () => {
    const dir = await newDir();
    const failure = Object.assign(new Error("invalid dataset"), {
      name: "ValidationError",
    });
    const service = createDatasetService({
      model: makeFakeModel({ failWith: failure }),
      baseDir: dir,
      isConnected: () => true,
    });

    await assert.rejects(
      service.createDataset(input()),
      (error) => error === failure,
    );
    assert.deepEqual(await fs.readdir(dir), []);
  });

  test("when the database is not connected nothing is written and DATABASE_UNAVAILABLE is returned", async () => {
    const dir = await newDir();
    const Model = makeFakeModel();
    const service = createDatasetService({
      model: Model,
      baseDir: dir,
      isConnected: () => false,
    });

    await assert.rejects(
      service.createDataset(input()),
      (error) =>
        error instanceof AppError && error.code === "DATABASE_UNAVAILABLE",
    );
    assert.equal(Model.created.length, 0);
    assert.deepEqual(await fs.readdir(dir), []);
  });

  test("a very long original file name is shortened to the model limit", async () => {
    const dir = await newDir();
    const Model = makeFakeModel();
    const service = createDatasetService({
      model: Model,
      baseDir: dir,
      isConnected: () => true,
    });

    await service.createDataset(
      input({ originalName: `${"a".repeat(300)}.csv` }),
    );

    assert.equal(Model.created[0].data.originalName.length, 255);
  });
});
