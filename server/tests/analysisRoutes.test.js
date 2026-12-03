import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAnalysisService } from "../src/services/analysisService.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { createFakeAnalysisModel } from "./helpers/fakeAnalysisModel.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";

// Full flows for POST /api/datasets/:id/analyze and GET /api/datasets/:id/analysis: real routes,
// real services, real parsers and real sample files; only MongoDB is replaced by fakes.

const API = "/api/datasets";
const UNKNOWN_ID = "0".repeat(24);
const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));

let rootDir;
before(async () => {
  rootDir = await fsp.mkdtemp(path.join(os.tmpdir(), "datalens-analysis-test-"));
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
  const logLines = [];
  const logger = { error: (...parts) => logLines.push(parts.join(" ")) };
  const common = { baseDir, isConnected: () => connected, logger };
  const datasetService = createDatasetService({ model: datasetModel, ...common });
  const analysisService = createAnalysisService({ datasetModel, analysisModel, ...common });
  const app = createApp({ datasetService, analysisService });
  return { app, baseDir, datasetModel, analysisModel, logLines };
}

async function upload(env, fileName) {
  const res = await request(env.app).post(`${API}/upload`).attach("file", sample(fileName), fileName);
  return assertSuccess(res, 201).datasetId;
}

describe("analysis routes", () => {
  test("analyze stores version 1, marks the dataset analyzed, and GET returns the same result", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");

    const run = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    assert.equal(run.datasetId, id);
    assert.equal(run.version, 1);
    assert.deepEqual(run.strategies, ["statistics", "missing", "duplicates", "outliers", "correlations", "trends", "patterns"]);
    const stats = run.results.statistics;
    assert.equal(stats.rowCount, 12);
    const units = stats.columns.find((c) => c.name === "Units");
    assert.equal(units.details.mean, 4.75);
    assert.equal(units.details.median, 4.5);
    assert.equal((await request(env.app).get(`${API}/${id}`)).body.data.status, "analyzed");

    const stored = assertSuccess(await request(env.app).get(`${API}/${id}/analysis`));
    assert.equal(stored.analysisId, run.analysisId);
    assert.deepEqual(stored.results, run.results);
  });

  test("one run also returns missing values, duplicates and outliers (quality_issues.csv)", async () => {
    const env = await setup();
    const id = await upload(env, "quality_issues.csv");
    const { results } = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    assert.equal(results.missing.missingCells, 5);
    assert.equal(results.duplicates.duplicateCount, 2);
    assert.deepEqual(results.duplicates.examples.map((e) => e.rowNumber), [5, 8]);
    assert.equal(results.outliers.totalOutliers, 0);
    const stored = assertSuccess(await request(env.app).get(`${API}/${id}/analysis`));
    assert.deepEqual(stored.results, results);
  });

  test("outlier_scores.csv through the API: Score outlier 140 at row 11", async () => {
    const env = await setup();
    const id = await upload(env, "outlier_scores.csv");
    const { results } = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    assert.deepEqual(results.outliers.columns[0].examples, [{ rowNumber: 11, value: 140, side: "high" }]);
  });

  test("a saved Day 5 analysis (statistics only) is still returned unchanged", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    const day5 = { statistics: { rowCount: 12, columnCount: 5, columns: [] } };
    await env.analysisModel.create({ datasetId: id, version: 1, strategies: ["statistics"], results: day5, durationMs: 1, computedAt: new Date() });
    const stored = assertSuccess(await request(env.app).get(`${API}/${id}/analysis`));
    assert.deepEqual(stored.results, day5);
    assert.equal(stored.results.missing, undefined);
  });

  test("re-analysis adds version 2 and GET returns the newest", async () => {
    const env = await setup();
    const id = await upload(env, "quality_issues.csv");
    await request(env.app).post(`${API}/${id}/analyze`);
    const second = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    assert.equal(second.version, 2);
    assert.equal(env.analysisModel.store.length, 2);
    assert.equal(assertSuccess(await request(env.app).get(`${API}/${id}/analysis`)).version, 2);
  });

  test("GET before any analysis is ANALYSIS_NOT_FOUND (404)", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    assertError(await request(env.app).get(`${API}/${id}/analysis`), 404, "ANALYSIS_NOT_FOUND");
  });

  test("a dataset whose stored file is gone: error, status failed, nothing saved; retry works after restoring", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    const file = path.join(env.baseDir, `${id}.csv`);
    const original = await fsp.readFile(file);
    await fsp.rm(file);

    assertError(await request(env.app).post(`${API}/${id}/analyze`), 404, "STORED_FILE_MISSING");
    assert.equal((await request(env.app).get(`${API}/${id}`)).body.data.status, "failed");
    assert.equal(env.analysisModel.store.length, 0);

    await fsp.writeFile(file, original);
    assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    assert.equal((await request(env.app).get(`${API}/${id}`)).body.data.status, "analyzed");
  });

  test("a failed re-analysis keeps the previous version available", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    await request(env.app).post(`${API}/${id}/analyze`);
    const file = path.join(env.baseDir, `${id}.csv`);
    const original = await fsp.readFile(file);
    await fsp.rm(file);
    assertError(await request(env.app).post(`${API}/${id}/analyze`), 404, "STORED_FILE_MISSING");
    assert.equal(assertSuccess(await request(env.app).get(`${API}/${id}/analysis`)).version, 1);
    await fsp.writeFile(file, original);
  });

  test("a failed save of the result marks the dataset failed and returns 500 without details", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    env.analysisModel.failures.create = new Error("disk exploded");
    const res = await request(env.app).post(`${API}/${id}/analyze`);
    assertError(res, 500, "INTERNAL_ERROR");
    assert.ok(!JSON.stringify(res.body).includes("disk exploded"));
    assert.equal((await request(env.app).get(`${API}/${id}`)).body.data.status, "failed");
  });

  test("bad id is 400, unknown id is 404, for both endpoints", async () => {
    const env = await setup();
    assertError(await request(env.app).post(`${API}/not-an-id/analyze`), 400, "INVALID_DATASET_ID");
    assertError(await request(env.app).get(`${API}/not-an-id/analysis`), 400, "INVALID_DATASET_ID");
    assertError(await request(env.app).post(`${API}/${UNKNOWN_ID}/analyze`), 404, "DATASET_NOT_FOUND");
    assertError(await request(env.app).get(`${API}/${UNKNOWN_ID}/analysis`), 404, "DATASET_NOT_FOUND");
  });

  test("database down is 503 and nothing is touched", async () => {
    const env = await setup({ connected: false });
    const id = "a".repeat(24);
    assertError(await request(env.app).post(`${API}/${id}/analyze`), 503, "DATABASE_UNAVAILABLE");
    assertError(await request(env.app).get(`${API}/${id}/analysis`), 503, "DATABASE_UNAVAILABLE");
    assert.equal(env.analysisModel.calls.create, 0);
  });

  test("text-only and constant datasets analyze without errors", async () => {
    const env = await setup();
    for (const file of ["text_only.csv", "constant_small.csv", "outlier_scores.csv"]) {
      const id = await upload(env, file);
      const run = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
      assert.ok(run.results.statistics.columns.length >= 2, file);
    }
  });

  test("a dataset saved before type inference (types null) is analyzed by inferring types from rows", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv");
    const record = env.datasetModel.store.get(id);
    record.columns = record.columns.map((c) => ({ ...c, type: null })); // simulate a Day 3 record
    const run = assertSuccess(await request(env.app).post(`${API}/${id}/analyze`), 201);
    const types = Object.fromEntries(run.results.statistics.columns.map((c) => [c.name, c.type]));
    assert.deepEqual(types, { Date: "date", Region: "categorical", Product: "categorical", Units: "numeric", Revenue: "numeric" });
  });
});
