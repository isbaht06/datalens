import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import * as XLSX from "xlsx";
import { createApp } from "../src/app.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";
import { createFakeDatasetService } from "./helpers/fakeDatasetService.js";

// HTTP tests for the Data Explorer (Day 8): GET /api/datasets/:id/rows with search, filters
// and sort, and GET /api/datasets/:id/columns. No MongoDB is used.

const API = "/api/datasets";
const VALID_ID = "a".repeat(24);
const UNKNOWN_ID = "0".repeat(24);
const fixture = (name) => fs.readFile(new URL(`../../sample-data/${name}`, import.meta.url));
const q = (params) => new URLSearchParams(params).toString();
const filtersParam = (list) => JSON.stringify(list);

let rootDir;
before(async () => {
  rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-explorer-test-"));
});
after(async () => {
  await fs.rm(rootDir, { recursive: true, force: true });
});

function data(res, status = 200) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, true);
  return res.body.data;
}
function failure(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(res.body.error.stack, undefined);
  return res.body.error;
}

async function setup({ connected = true } = {}) {
  const baseDir = await fs.mkdtemp(path.join(rootDir, "t-"));
  const model = createFakeDatasetModel();
  const datasetService = createDatasetService({
    model,
    baseDir,
    isConnected: () => connected,
    logger: { error: () => {} },
  });
  return { model, app: createApp({ datasetService }) };
}
async function upload(env, buffer, filename) {
  return data(await request(env.app).post(`${API}/upload`).attach("file", buffer, filename), 201).datasetId;
}
const rowNumbers = (body) => body.rows.map((row) => row.rowNumber);

describe("rows route: controller wiring (stub service)", () => {
  test("no Explorer parameters pass the empty request; parameters arrive parsed", async () => {
    const stub = createFakeDatasetService();
    const app = createApp({ datasetService: stub });

    data(await request(app).get(`${API}/${VALID_ID}/rows`));
    data(
      await request(app).get(
        `${API}/${VALID_ID}/rows?${q({ search: " north ", sortBy: "2", sortDir: "desc", hasMissing: "true", filters: filtersParam([{ column: 1, op: "missing" }]) })}`,
      ),
    );

    const [none, active] = stub.calls.getDatasetRowsRequests;
    assert.equal(none.search, null);
    assert.deepEqual(none.filters, []);
    assert.deepEqual(active, {
      search: "north", searchColumn: null, filters: [{ column: 1, op: "missing" }],
      sortBy: 2, sortDir: "desc", hasMissing: true,
    });
  });

  test("an invalid query is 400 INVALID_EXPLORER_QUERY and never reaches the service", async () => {
    const stub = createFakeDatasetService();
    const app = createApp({ datasetService: stub });
    for (const params of [
      { search: "a".repeat(101) },
      { sortBy: "abc" },
      { sortBy: "1", sortDir: "sideways" },
      { hasMissing: "maybe" },
      { filters: "[" },
      { filters: filtersParam([{ column: 0, op: "between", min: 9, max: 1 }]) },
    ]) {
      failure(await request(app).get(`${API}/${VALID_ID}/rows?${q(params)}`), 400, "INVALID_EXPLORER_QUERY");
    }
    assert.equal(stub.calls.getDatasetRows.length, 0);
  });

  test("invalid pagination still wins as INVALID_PAGINATION", async () => {
    const app = createApp({ datasetService: createFakeDatasetService() });
    failure(await request(app).get(`${API}/${VALID_ID}/rows?page=0&search=a`), 400, "INVALID_PAGINATION");
  });

  test("GET /columns calls the service with the id", async () => {
    const stub = createFakeDatasetService();
    const body = data(await request(createApp({ datasetService: stub })).get(`${API}/${VALID_ID}/columns`));
    assert.equal(body.datasetId, VALID_ID);
    assert.deepEqual(stub.calls.getDatasetColumns, [VALID_ID]);
  });
});

describe("rows route: real files (real service, fake model, temporary folder)", () => {
  test("without parameters the response keeps its original fields (plus additive ones)", async () => {
    const env = await setup();
    const id = await upload(env, await fixture("quality_issues.csv"), "q.csv");
    const body = data(await request(env.app).get(`${API}/${id}/rows?limit=3`));

    for (const key of ["datasetId", "sheetName", "page", "limit", "totalRows", "totalPages", "rows"]) {
      assert.ok(key in body, key);
    }
    assert.equal(body.totalRows, 10);
    assert.equal(body.totalDatasetRows, 10);
    assert.equal(body.totalPages, 4);
    assert.equal(body.appliedQuery, undefined);
    assert.deepEqual(body.rows[1], { rowNumber: 2, values: ["Bilal", "Karachi", "", "95"], missing: [2] });
  });

  test("search finds rows across the whole dataset and reports matching totals", async () => {
    const env = await setup();
    const id = await upload(env, await fixture("quality_issues.csv"), "q.csv");
    const page2 = data(await request(env.app).get(`${API}/${id}/rows?${q({ search: "lahore", limit: "2", page: "2" })}`));
    assert.deepEqual(rowNumbers(page2), [5, 9]);
    assert.equal(page2.totalRows, 4);
    assert.equal(page2.totalDatasetRows, 10);
    assert.equal(page2.totalPages, 2);
    assert.equal(page2.appliedQuery.search, "lahore");
  });

  test("filters + sort + paging agree with hand counts", async () => {
    const env = await setup();
    const id = await upload(env, await fixture("quality_issues.csv"), "q.csv");
    const query = q({
      filters: filtersParam([{ column: 1, op: "equals", value: "Lahore" }]),
      sortBy: "3", sortDir: "desc", limit: "2", page: "1",
    });
    const body = data(await request(env.app).get(`${API}/${id}/rows?${query}`));
    assert.deepEqual(rowNumbers(body), [9, 1]);
    assert.equal(body.totalRows, 4);
    assert.equal(body.appliedQuery.sortDir, "desc");

    const missing = data(await request(env.app).get(`${API}/${id}/rows?${q({ hasMissing: "true" })}`));
    assert.deepEqual(rowNumbers(missing), [2, 3, 4, 7, 8]);
  });

  test("an empty result is 200 with no rows and zero pages", async () => {
    const env = await setup();
    const id = await upload(env, await fixture("quality_issues.csv"), "q.csv");
    const body = data(await request(env.app).get(`${API}/${id}/rows?search=nothing-like-this`));
    assert.deepEqual(body.rows, []);
    assert.equal(body.totalRows, 0);
    assert.equal(body.totalPages, 0);
    assert.equal(body.totalDatasetRows, 10);
  });

  test("a filter that does not fit the column type is 400 with a readable message", async () => {
    const env = await setup();
    const id = await upload(env, await fixture("quality_issues.csv"), "q.csv");
    const bad = q({ filters: filtersParam([{ column: 2, op: "contains", value: "2" }]) });
    const error = failure(await request(env.app).get(`${API}/${id}/rows?${bad}`), 400, "INVALID_EXPLORER_QUERY");
    assert.match(error.message, /Age.*numeric/);
    const missingColumn = q({ sortBy: "9" });
    failure(await request(env.app).get(`${API}/${id}/rows?${missingColumn}`), 400, "INVALID_EXPLORER_QUERY");
  });

  test("XLSX native numbers keep their values and sort and filter as numbers", async () => {
    const env = await setup();
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["Item", "Qty"], ["a", 10], ["b", 9], ["c", 100], ["d", null]]),
      "S",
    );
    const id = await upload(env, XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }), "n.xlsx");

    const sorted = data(await request(env.app).get(`${API}/${id}/rows?${q({ sortBy: "1" })}`));
    assert.deepEqual(rowNumbers(sorted), [2, 1, 3, 4]); // 9, 10, 100, then the blank
    assert.equal(sorted.rows[0].values[1], 9); // original native number, not text
    const range = data(
      await request(env.app).get(`${API}/${id}/rows?${q({ filters: filtersParam([{ column: 1, op: "between", min: 10 }]) })}`),
    );
    assert.deepEqual(rowNumbers(range), [1, 3]);
  });

  test("a dataset saved before type detection is re-inferred for filters", async () => {
    const env = await setup();
    const id = await upload(env, await fixture("quality_issues.csv"), "q.csv");
    for (const column of env.model.store.get(id).columns) column.type = null; // like a pre-Day 4 record
    const range = q({ filters: filtersParam([{ column: 2, op: "between", min: 40 }]) });
    assert.deepEqual(rowNumbers(data(await request(env.app).get(`${API}/${id}/rows?${range}`))), [4, 6]);
  });

  test("errors: unknown dataset 404, bad id 400, database down 503 (valid query only)", async () => {
    const env = await setup();
    failure(await request(env.app).get(`${API}/${UNKNOWN_ID}/rows?search=a`), 404, "DATASET_NOT_FOUND");
    failure(await request(env.app).get(`${API}/not-an-id/rows?search=a`), 400, "INVALID_DATASET_ID");

    const down = await setup({ connected: false });
    failure(await request(down.app).get(`${API}/${VALID_ID}/rows?search=a`), 503, "DATABASE_UNAVAILABLE");
    failure(await request(down.app).get(`${API}/${VALID_ID}/rows?sortDir=bad&sortBy=1`), 400, "INVALID_EXPLORER_QUERY");
  });
});

describe("columns route (real service)", () => {
  test("returns the Day 5 statistics per column, with filter values, without a saved analysis", async () => {
    const env = await setup();
    const id = await upload(env, await fixture("quality_issues.csv"), "q.csv");
    const body = data(await request(env.app).get(`${API}/${id}/columns`));

    assert.equal(body.datasetId, id);
    assert.equal(body.rowCount, 10);
    assert.deepEqual(body.columns.map((c) => [c.name, c.type]), [
      ["Customer", "categorical"], ["City", "categorical"], ["Age", "numeric"], ["Spend", "numeric"],
    ]);
    const age = body.columns[2];
    assert.equal(age.missingCount, 3);
    assert.equal(age.validCount, 7);
    assert.deepEqual(body.columns[1].filterValues, ["Karachi", "Lahore", "Multan", "Quetta"]);
    assert.doesNotMatch(JSON.stringify(body), /storedFileName|uploads/);
  });

  test("errors: 404, 400 and 503", async () => {
    const env = await setup();
    failure(await request(env.app).get(`${API}/${UNKNOWN_ID}/columns`), 404, "DATASET_NOT_FOUND");
    failure(await request(env.app).get(`${API}/xyz/columns`), 400, "INVALID_DATASET_ID");
    const down = await setup({ connected: false });
    failure(await request(down.app).get(`${API}/${VALID_ID}/columns`), 503, "DATABASE_UNAVAILABLE");
  });
});
