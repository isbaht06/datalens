import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAnalysisService } from "../src/services/analysisService.js";
import { createChartService } from "../src/services/chartService.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { createFakeAnalysisModel } from "./helpers/fakeAnalysisModel.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";

// Full flows for GET /api/datasets/:id/charts and for the Day 7 analysis keys: real routes, real
// services, real parsers and real sample files; only MongoDB is replaced by fakes.

const API = "/api/datasets";
const UNKNOWN_ID = "0".repeat(24);
const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));
const close = (a, b, digits = 9) => assert.ok(Math.abs(a - b) < 10 ** -digits, `${a} is not close to ${b}`);

let rootDir;
before(async () => {
  rootDir = await fsp.mkdtemp(path.join(os.tmpdir(), "datalens-chart-test-"));
});
after(async () => {
  await fsp.rm(rootDir, { recursive: true, force: true });
});

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(res.body.error.stack, undefined);
}
function assertSuccess(res, status = 200) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, true);
  return res.body.data;
}

async function setup({ connected = true } = {}) {
  const baseDir = await fsp.mkdtemp(path.join(rootDir, "t-"));
  const datasetModel = createFakeDatasetModel();
  const analysisModel = createFakeAnalysisModel();
  const logger = { error: () => {} };
  const common = { baseDir, isConnected: () => connected, logger };
  const app = createApp({
    datasetService: createDatasetService({ model: datasetModel, ...common }),
    analysisService: createAnalysisService({ datasetModel, analysisModel, ...common }),
    chartService: createChartService({ datasetModel, ...common }),
  });
  return { app, baseDir, datasetModel, analysisModel };
}

async function upload(env, fileName) {
  const res = await request(env.app).post(`${API}/upload`).attach("file", sample(fileName), fileName);
  return assertSuccess(res, 201).datasetId;
}
const chart = (env, id, query) => request(env.app).get(`${API}/${id}/charts`).query(query);

describe("chart route: real charts from stored files", () => {
  test("CSV: sum of Revenue by Region, with the standard envelope and no internal fields", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    const data = assertSuccess(await chart(env, id, { type: "bar", x: 1, y: 4 }));
    assert.equal(data.datasetId, id);
    assert.equal(data.chartType, "bar");
    assert.deepEqual(data.data.map((d) => [d.label, d.value]), [["South", 10100], ["North", 9800], ["East", 9600], ["West", 3600]]);
    const text = JSON.stringify(data);
    for (const hidden of ["storedFileName", "limits", baseDirName(env)]) assert.ok(!text.includes(hidden), hidden);
  });

  test("XLSX twin gives the same numbers as the CSV (native numbers and date cells)", async () => {
    const env = await setup();
    const csvId = await upload(env, "sales_small.csv");
    const xlsxId = await upload(env, "sales_small.xlsx");
    for (const query of [{ type: "line", x: 0, y: 4 }, { type: "histogram", x: 4 }, { type: "scatter", x: 3, y: 4 }, { type: "pie", x: 1, y: 4 }]) {
      const a = assertSuccess(await chart(env, csvId, query));
      const b = assertSuccess(await chart(env, xlsxId, query));
      assert.deepEqual({ ...b, datasetId: null }, { ...a, datasetId: null }, query.type);
    }
  });

  test("works without any saved analysis, and with a saved Day 5 analysis (legacy documents)", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    assertSuccess(await chart(env, id, { type: "histogram", x: 3 })); // no analysis exists yet
    await env.analysisModel.create({ datasetId: id, version: 1, strategies: ["statistics"], results: { statistics: { columns: [] } }, durationMs: 1, computedAt: new Date() });
    assertSuccess(await chart(env, id, { type: "bar", x: 2 }));
    const stored = assertSuccess(await request(env.app).get(`${API}/${id}/analysis`));
    assert.deepEqual(stored.strategies, ["statistics"]); // the old version is returned unchanged
  });

  test("a dataset saved before type inference (type null) is typed from its rows", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    const record = await env.datasetModel.findById(id);
    for (const column of record.columns) column.type = null;
    const data = assertSuccess(await chart(env, id, { type: "bar", x: 1, y: 4 }));
    assert.equal(data.data[0].label, "South");
  });

  test("the same request gives the same chart every time", async () => {
    const env = await setup();
    const id = await upload(env, "trends_demo.csv");
    const q = { type: "line", x: 0, y: 2, agg: "mean" };
    assert.deepEqual(assertSuccess(await chart(env, id, q)), assertSuccess(await chart(env, id, q)));
  });
});

describe("chart route: errors", () => {
  test("unsuitable selections are 400 INVALID_CHART_REQUEST with a readable message", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    for (const [query, pattern] of [
      [{ type: "bar", x: 3 }, /category or true\/false column/],
      [{ type: "histogram", x: 1 }, /numeric/],
      [{ type: "scatter", x: 3, y: 3 }, /two different columns/],
      [{ type: "pie", x: 1, y: 4, agg: "mean" }, /sum only/],
      [{ type: "line", x: 1 }, /date column/],
      [{ type: "bar", x: 99 }, /does not exist/],
    ]) {
      const res = await chart(env, id, query);
      assertError(res, 400, "INVALID_CHART_REQUEST");
      assert.match(res.body.error.message, pattern);
    }
  });

  test("bad parameters are rejected before any file is read", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    const before = env.datasetModel.calls.findById;
    for (const query of [{}, { type: "radar", x: 1 }, { type: "bar" }, { type: "bar", x: "1;2" }, { type: "histogram", x: 3, bins: 99 }]) {
      assertError(await chart(env, id, query), 400, "INVALID_CHART_REQUEST");
    }
    assert.equal(env.datasetModel.calls.findById, before);
    assertError(await request(env.app).get(`${API}/${id}/charts?type=bar&x=1&x=2`), 400, "INVALID_CHART_REQUEST");
  });

  test("invalid id 400, unknown dataset 404, database down 503, missing stored file 404", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    assertError(await chart(env, "nope", { type: "bar", x: 1 }), 400, "INVALID_DATASET_ID");
    assertError(await chart(env, UNKNOWN_ID, { type: "bar", x: 1 }), 404, "DATASET_NOT_FOUND");
    const down = await setup({ connected: false });
    assertError(await chart(down, UNKNOWN_ID, { type: "bar", x: 1 }), 503, "DATABASE_UNAVAILABLE");
    assertError(await chart(down, "nope", { type: "bar", x: 1 }), 400, "INVALID_DATASET_ID"); // before the connection check (D42)
    for (const file of await fsp.readdir(env.baseDir)) await fsp.rm(path.join(env.baseDir, file));
    assertError(await chart(env, id, { type: "bar", x: 1 }), 404, "STORED_FILE_MISSING");
  });
});

describe("analysis route: Day 7 keys", () => {
  test("analyze stores correlations, trends and patterns next to the Day 5 and Day 6 keys", async () => {
    const env = await setup();
    const id = await upload(env, "trends_demo.csv");
    const run = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    assert.deepEqual(run.strategies, ["statistics", "missing", "duplicates", "outliers", "correlations", "trends", "patterns"]);
    close(run.results.correlations.pairs[0].r, 0.9986234811288692);
    assert.equal(run.results.trends.dateColumns[0].series[1].trend.direction, "rising");
    assert.equal(run.results.patterns.comparisons[0].highest.value, "Mobile");
    const again = assertSuccess(await request(env.app).get(`${API}/${id}/analysis`));
    assert.deepEqual(again.results, run.results); // stored and returned unchanged
  });

  test("re-running creates version 2 and keeps the previous version's results untouched", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    const v1 = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    const v2 = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    assert.deepEqual([v1.version, v2.version], [1, 2]);
    assert.deepEqual(v2.results, v1.results);
  });

  test("a dataset with no dates or numbers still analyzes: unsupported states, no errors", async () => {
    const env = await setup();
    const id = await upload(env, "text_only.csv");
    const run = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    assert.equal(run.results.trends.status, "unsupported");
    assert.deepEqual(run.results.correlations.pairs, []);
    assert.deepEqual(run.results.patterns.comparisons, []);
  });
});

function baseDirName(env) {
  return path.basename(env.baseDir);
}
