import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import * as XLSX from "xlsx";
import { createApp } from "../src/app.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { datasetError } from "../src/utils/datasetErrors.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";
import { createFakeDatasetService } from "./helpers/fakeDatasetService.js";

// HTTP tests for the dataset endpoints (decisions D38 to D43). No MongoDB is used.

const API = "/api/datasets";
const VALID_ID = "a".repeat(24); // well-formed id
const UNKNOWN_ID = "0".repeat(24); // well-formed id that no dataset has

let rootDir;
before(async () => {
  rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-http-test-"));
});
after(async () => {
  await fs.rm(rootDir, { recursive: true, force: true });
});

// Checks the standard error envelope: { success:false, error:{ code, message } }, no stack trace.
function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(typeof res.body.error.message, "string");
  assert.equal(res.body.error.stack, undefined);
}

// Checks the success envelope and returns its data.
function assertSuccess(res, status = 200) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, true);
  return res.body.data;
}

const stubApp = (stub) => createApp({ datasetService: stub });

describe("dataset routes: controller wiring (stub service)", () => {
  test("GET /api/datasets uses the default paging and wraps the service result in the envelope", async () => {
    const stub = createFakeDatasetService({
      listDatasets: async () => ({
        datasets: [{ datasetId: "x" }],
        page: 1,
        limit: 10,
        totalDatasets: 1,
        totalPages: 1,
      }),
    });
    const data = assertSuccess(await request(stubApp(stub)).get(API));

    assert.equal(data.datasets[0].datasetId, "x");
    assert.deepEqual(stub.calls.listDatasets, [{ page: 1, limit: 10 }]);
  });

  test("GET /api/datasets passes valid page and limit values, including the maximum", async () => {
    const stub = createFakeDatasetService();
    const app = stubApp(stub);

    assertSuccess(await request(app).get(`${API}?page=2&limit=5`));
    assertSuccess(await request(app).get(`${API}?limit=100`));

    assert.deepEqual(stub.calls.listDatasets, [
      { page: 2, limit: 5 },
      { page: 1, limit: 100 },
    ]);
  });

  test("GET /api/datasets/:id/rows uses the rows defaults (page 1, limit 50) and passes the id", async () => {
    const stub = createFakeDatasetService();
    const data = assertSuccess(
      await request(stubApp(stub)).get(`${API}/${VALID_ID}/rows`),
    );

    assert.equal(data.datasetId, VALID_ID);
    assert.deepEqual(stub.calls.getDatasetRows, [
      { id: VALID_ID, page: 1, limit: 50 },
    ]);
  });

  test("GET /api/datasets/:id/rows passes valid page and limit values, including the maximum", async () => {
    const stub = createFakeDatasetService();
    assertSuccess(
      await request(stubApp(stub)).get(
        `${API}/${VALID_ID}/rows?page=3&limit=200`,
      ),
    );
    assert.deepEqual(stub.calls.getDatasetRows, [
      { id: VALID_ID, page: 3, limit: 200 },
    ]);
  });

  test("GET /api/datasets/:id and DELETE /api/datasets/:id pass the id and wrap the result", async () => {
    const stub = createFakeDatasetService();
    const app = stubApp(stub);

    const detail = assertSuccess(await request(app).get(`${API}/${VALID_ID}`));
    const removed = assertSuccess(
      await request(app).delete(`${API}/${VALID_ID}`),
    );

    assert.equal(detail.datasetId, VALID_ID);
    assert.deepEqual(removed, { datasetId: VALID_ID, deleted: true });
    assert.deepEqual(stub.calls.getDataset, [VALID_ID]);
    assert.deepEqual(stub.calls.deleteDataset, [VALID_ID]);
  });

  test("invalid page or limit is rejected with INVALID_PAGINATION before the service is called", async () => {
    const stub = createFakeDatasetService();
    const app = stubApp(stub);
    const badList = [
      "page=0",
      "page=-1",
      "page=1.5",
      "page=abc",
      "limit=0",
      "limit=101",
      "limit=abc",
      "page=1&page=2",
    ];
    const badRows = [
      "page=0",
      "limit=0",
      "limit=201",
      "limit=1e3",
      "limit=abc",
      "page=2&page=3",
    ];

    for (const query of badList) {
      assertError(
        await request(app).get(`${API}?${query}`),
        400,
        "INVALID_PAGINATION",
      );
    }
    for (const query of badRows) {
      assertError(
        await request(app).get(`${API}/${VALID_ID}/rows?${query}`),
        400,
        "INVALID_PAGINATION",
      );
    }
    assert.equal(stub.calls.listDatasets.length, 0);
    assert.equal(stub.calls.getDatasetRows.length, 0);
  });

  test("errors thrown by the service keep their status and code in the envelope", async () => {
    const stub = createFakeDatasetService({
      getDataset: async () => {
        throw datasetError("DATASET_NOT_FOUND");
      },
      listDatasets: async () => {
        throw datasetError("DATABASE_UNAVAILABLE");
      },
      deleteDataset: async () => {
        throw datasetError("INVALID_DATASET_ID");
      },
    });
    const app = stubApp(stub);

    assertError(
      await request(app).get(`${API}/${VALID_ID}`),
      404,
      "DATASET_NOT_FOUND",
    );
    assertError(await request(app).get(API), 503, "DATABASE_UNAVAILABLE");
    assertError(
      await request(app).delete(`${API}/${VALID_ID}`),
      400,
      "INVALID_DATASET_ID",
    );
  });

  test("an unexpected error gives a 500 envelope with no stack trace and no internal details", async () => {
    const stub = createFakeDatasetService({
      getDataset: async () => {
        throw new Error("ECONNRESET at C:\\secret\\place\\db.js");
      },
    });
    const res = await request(stubApp(stub)).get(`${API}/${VALID_ID}`);

    assert.equal(res.status, 500);
    assert.equal(res.body.success, false);
    assert.equal(typeof res.body.error.code, "string");
    assert.equal(res.body.error.stack, undefined);
    assert.doesNotMatch(res.text, /secret|ECONNRESET|db\.js/);
  });

  test("methods and sub-paths that do not exist return NOT_FOUND and never reach the service", async () => {
    const stub = createFakeDatasetService();
    const app = stubApp(stub);

    assertError(await request(app).put(`${API}/${VALID_ID}`), 404, "NOT_FOUND");
    assertError(
      await request(app).post(`${API}/${VALID_ID}/rows`),
      404,
      "NOT_FOUND",
    );
    assertError(
      await request(app).get(`${API}/${VALID_ID}/other`),
      404,
      "NOT_FOUND",
    );

    for (const list of Object.values(stub.calls)) assert.equal(list.length, 0);
  });
});

// ---------------------------------------------------------------------------------------
// Full flows: the REAL dataset service with the fake model and a temporary storage folder.
// ---------------------------------------------------------------------------------------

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

// A fresh app, fake model and storage folder for every test.
async function setup({ connected = true } = {}) {
  const baseDir = await fs.mkdtemp(path.join(rootDir, "t-"));
  const model = createFakeDatasetModel();
  const logLines = [];
  const logger = { error: (...parts) => logLines.push(parts.join(" ")) };
  const datasetService = createDatasetService({
    model,
    baseDir,
    isConnected: () => connected,
    logger,
  });
  return { baseDir, model, logLines, app: createApp({ datasetService }) };
}

// Uploads a file through the real route and returns the response data (checks for 201).
async function upload(env, buffer, filename, sheet) {
  let req = request(env.app).post(`${API}/upload`);
  if (sheet !== undefined) req = req.field("sheet", sheet);
  return assertSuccess(await req.attach("file", buffer, filename), 201);
}

const storedPath = (env, id, extension = "csv") =>
  path.join(env.baseDir, `${id}.${extension}`);
const exists = (filePath) =>
  fs.access(filePath).then(
    () => true,
    () => false,
  );

describe("dataset routes: full flows (real service, fake model, temporary folder)", () => {
  test("upload, then list, get and rows all describe the same dataset, and the stored file is unchanged", async () => {
    const env = await setup();
    const original = csvBuffer(3);
    const id = (await upload(env, original, "round.csv")).datasetId;

    const list = assertSuccess(await request(env.app).get(API));
    assert.equal(list.totalDatasets, 1);
    assert.equal(list.datasets[0].datasetId, id);
    assert.equal(list.datasets[0].originalName, "round.csv");

    const detail = assertSuccess(await request(env.app).get(`${API}/${id}`));
    assert.equal(detail.datasetId, id);
    assert.equal(detail.fileType, "csv");
    assert.equal(detail.sheetName, null);
    assert.equal(detail.rowCount, 3);
    assert.deepEqual(
      detail.columns.map((column) => column.name),
      ["id", "tag"],
    );

    const rows = assertSuccess(await request(env.app).get(`${API}/${id}/rows`));
    assert.equal(rows.datasetId, id);
    assert.equal(rows.page, 1);
    assert.equal(rows.limit, 50);
    assert.equal(rows.totalRows, 3);
    assert.deepEqual(rows.rows, [
      { rowNumber: 1, values: ["1", "t1"], missing: [] },
      { rowNumber: 2, values: ["2", "t2"], missing: [] },
      { rowNumber: 3, values: ["3", "t3"], missing: [] },
    ]);

    assert.ok((await fs.readFile(storedPath(env, id))).equals(original));
  });

  test("the history is newest first and pages without overlap", async () => {
    const env = await setup();
    for (const name of ["a.csv", "b.csv", "c.csv"])
      await upload(env, csvBuffer(2), name);

    const page1 = assertSuccess(await request(env.app).get(`${API}?limit=2`));
    const page2 = assertSuccess(
      await request(env.app).get(`${API}?page=2&limit=2`),
    );

    assert.deepEqual(
      page1.datasets.map((d) => d.originalName),
      ["c.csv", "b.csv"],
    );
    assert.deepEqual(
      page2.datasets.map((d) => d.originalName),
      ["a.csv"],
    );
    assert.equal(page1.totalDatasets, 3);
    assert.equal(page1.totalPages, 2);
  });

  test("an empty history gives an empty list and zero pages", async () => {
    const env = await setup();
    assert.deepEqual(assertSuccess(await request(env.app).get(API)), {
      datasets: [],
      page: 1,
      limit: 10,
      totalDatasets: 0,
      totalPages: 0,
    });
  });

  test("row pages: middle, partial last page, and a page past the end", async () => {
    const env = await setup();
    const id = (await upload(env, csvBuffer(25), "big.csv")).datasetId;

    const middle = assertSuccess(
      await request(env.app).get(`${API}/${id}/rows?page=2&limit=10`),
    );
    assert.deepEqual(
      middle.rows.map((row) => row.rowNumber),
      [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    );
    assert.deepEqual(middle.rows[0].values, ["11", "t11"]);
    assert.equal(middle.totalRows, 25);
    assert.equal(middle.totalPages, 3);

    const last = assertSuccess(
      await request(env.app).get(`${API}/${id}/rows?page=3&limit=10`),
    );
    assert.deepEqual(
      last.rows.map((row) => row.rowNumber),
      [21, 22, 23, 24, 25],
    );

    const past = assertSuccess(
      await request(env.app).get(`${API}/${id}/rows?page=9&limit=10`),
    );
    assert.deepEqual(past.rows, []);
    assert.equal(past.totalRows, 25);

    assertError(
      await request(env.app).get(`${API}/${id}/rows?limit=201`),
      400,
      "INVALID_PAGINATION",
    );
    assertError(
      await request(env.app).get(`${API}/${id}/rows?page=abc`),
      400,
      "INVALID_PAGINATION",
    );
  });

  test("worksheet selection: rows come from the chosen worksheet with native values", async () => {
    const env = await setup();
    const book = workbookBuffer([
      [
        "Jan",
        [
          ["item", "qty"],
          ["pen", 1],
          ["ink", 2],
        ],
      ],
      [
        "Feb",
        [
          ["item", "qty"],
          ["cup", 10],
          ["mug", 20],
          ["jar", 30],
        ],
      ],
    ]);

    const feb = await upload(env, book, "months.xlsx", "Feb");
    const jan = await upload(env, book, "months.xlsx"); // no sheet field: first worksheet

    assert.equal(feb.sheetName, "Feb");
    const febDetail = assertSuccess(
      await request(env.app).get(`${API}/${feb.datasetId}`),
    );
    assert.equal(febDetail.sheetName, "Feb");
    assert.deepEqual(febDetail.sheetNames, ["Jan", "Feb"]);
    const febRows = assertSuccess(
      await request(env.app).get(`${API}/${feb.datasetId}/rows`),
    );
    assert.deepEqual(
      febRows.rows.map((row) => row.values),
      [
        ["cup", 10],
        ["mug", 20],
        ["jar", 30],
      ],
    );

    const janRows = assertSuccess(
      await request(env.app).get(`${API}/${jan.datasetId}/rows`),
    );
    assert.equal(janRows.sheetName, "Jan");
    assert.deepEqual(
      janRows.rows.map((row) => row.values),
      [
        ["pen", 1],
        ["ink", 2],
      ],
    );
  });

  test("an unknown id gives DATASET_NOT_FOUND (404) for get, rows and delete", async () => {
    const env = await setup();
    assertError(
      await request(env.app).get(`${API}/${UNKNOWN_ID}`),
      404,
      "DATASET_NOT_FOUND",
    );
    assertError(
      await request(env.app).get(`${API}/${UNKNOWN_ID}/rows`),
      404,
      "DATASET_NOT_FOUND",
    );
    assertError(
      await request(env.app).delete(`${API}/${UNKNOWN_ID}`),
      404,
      "DATASET_NOT_FOUND",
    );
  });

  test("an invalid id gives INVALID_DATASET_ID (400) for get, rows and delete without using the database", async () => {
    const env = await setup();
    const badIds = [
      "abc",
      "G".repeat(24),
      "A".repeat(24),
      "a".repeat(23),
      encodeURIComponent("../secret"),
    ];

    for (const id of badIds) {
      assertError(
        await request(env.app).get(`${API}/${id}`),
        400,
        "INVALID_DATASET_ID",
      );
      assertError(
        await request(env.app).get(`${API}/${id}/rows`),
        400,
        "INVALID_DATASET_ID",
      );
      assertError(
        await request(env.app).delete(`${API}/${id}`),
        400,
        "INVALID_DATASET_ID",
      );
    }
    assert.equal(env.model.calls.findById, 0);
    assert.equal(env.model.calls.deleteOne, 0);
  });

  test("DELETE removes the record and the stored file, and the dataset can no longer be opened", async () => {
    const env = await setup();
    const id = (await upload(env, csvBuffer(3), "gone.csv")).datasetId;

    const removed = assertSuccess(
      await request(env.app).delete(`${API}/${id}`),
    );

    assert.deepEqual(removed, { datasetId: id, deleted: true });
    assert.equal(await exists(storedPath(env, id)), false);
    assertError(
      await request(env.app).get(`${API}/${id}`),
      404,
      "DATASET_NOT_FOUND",
    );
    assertError(
      await request(env.app).get(`${API}/${id}/rows`),
      404,
      "DATASET_NOT_FOUND",
    );
    assert.equal(
      assertSuccess(await request(env.app).get(API)).totalDatasets,
      0,
    );
  });

  test("deleting one dataset leaves another dataset's record, file and rows untouched", async () => {
    const env = await setup();
    const keepBuffer = csvBuffer(7);
    const keepId = (await upload(env, keepBuffer, "keep.csv")).datasetId;
    const removeId = (await upload(env, csvBuffer(3), "remove.csv")).datasetId;

    assertSuccess(await request(env.app).delete(`${API}/${removeId}`));

    assert.ok((await fs.readFile(storedPath(env, keepId))).equals(keepBuffer));
    assert.equal(
      assertSuccess(await request(env.app).get(`${API}/${keepId}`)).rowCount,
      7,
    );
    assert.equal(
      assertSuccess(await request(env.app).get(`${API}/${keepId}/rows`))
        .totalRows,
      7,
    );
    const list = assertSuccess(await request(env.app).get(API));
    assert.deepEqual(
      list.datasets.map((d) => d.datasetId),
      [keepId],
    );
  });

  test("when the database is not connected every endpoint answers 503 and nothing is written", async () => {
    const env = await setup({ connected: false });

    for (const res of [
      await request(env.app).get(API),
      await request(env.app).get(`${API}/${VALID_ID}`),
      await request(env.app).get(`${API}/${VALID_ID}/rows`),
      await request(env.app).delete(`${API}/${VALID_ID}`),
      await request(env.app)
        .post(`${API}/upload`)
        .attach("file", csvBuffer(3), "sales.csv"),
    ]) {
      assertError(res, 503, "DATABASE_UNAVAILABLE");
    }
    assert.deepEqual(await fs.readdir(env.baseDir), []);
    assert.deepEqual(env.model.calls, {
      save: 0,
      countDocuments: 0,
      find: 0,
      findById: 0,
      deleteOne: 0,
    });
  });

  test("a missing stored file gives STORED_FILE_MISSING (404) for rows, keeps the metadata, and delete still works", async () => {
    const env = await setup();
    const id = (await upload(env, csvBuffer(3), "lost.csv")).datasetId;
    await fs.rm(storedPath(env, id));

    assertError(
      await request(env.app).get(`${API}/${id}/rows`),
      404,
      "STORED_FILE_MISSING",
    );
    assert.equal(
      assertSuccess(await request(env.app).get(`${API}/${id}`)).rowCount,
      3,
    );

    assertSuccess(await request(env.app).delete(`${API}/${id}`)); // retry-safe (decision D39)
    assertError(
      await request(env.app).get(`${API}/${id}`),
      404,
      "DATASET_NOT_FOUND",
    );
  });

  test("a stored file that no longer matches its record gives a friendly 500 with no paths", async () => {
    const env = await setup();
    const id = (await upload(env, csvBuffer(3), "changed.csv")).datasetId;
    await fs.writeFile(storedPath(env, id), csvBuffer(4)); // 4 rows, but the record says 3

    const res = await request(env.app).get(`${API}/${id}/rows`);

    assertError(res, 500, "STORED_FILE_UNREADABLE");
    assert.equal(
      res.body.error.message,
      datasetError("STORED_FILE_UNREADABLE").message,
    );
    assert.doesNotMatch(res.text, new RegExp(path.basename(env.baseDir)));
    assert.equal(
      env.logLines.length,
      1,
      "the technical detail is logged on the server",
    );
    assert.equal(
      assertSuccess(await request(env.app).get(`${API}/${id}`)).rowCount,
      3,
    );
  });

  test("no response exposes storedFileName, limits or server paths", async () => {
    const env = await setup();
    const uploadRes = await request(env.app)
      .post(`${API}/upload`)
      .attach("file", csvBuffer(3), "sales.csv");
    const id = assertSuccess(uploadRes, 201).datasetId;

    const responses = [
      uploadRes,
      await request(env.app).get(API),
      await request(env.app).get(`${API}/${id}`),
      await request(env.app).get(`${API}/${id}/rows`),
      await request(env.app).get(`${API}/${UNKNOWN_ID}`),
      await request(env.app).get(`${API}/abc`),
      await request(env.app).delete(`${API}/${id}`),
    ];
    const secrets = [
      "storedFileName",
      '"limits"',
      "maxRows",
      "maxColumns",
      `${id}.csv`,
      path.basename(env.baseDir),
      path.basename(rootDir),
    ];

    for (const res of responses) {
      for (const secret of secrets) {
        assert.ok(
          !res.text.includes(secret),
          `"${secret}" must not appear in: ${res.text.slice(0, 120)}`,
        );
      }
    }
  });
});
