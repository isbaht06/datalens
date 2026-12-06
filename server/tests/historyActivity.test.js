import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createActivityService, parseActivityLimit } from "../src/services/activityService.js";
import { createAnalysisService } from "../src/services/analysisService.js";
import { createConversationService } from "../src/services/conversationService.js";
import { buildDatasetCleanups } from "../src/services/datasetCleanups.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { createReportService } from "../src/services/reportService.js";
import { createFakeAnalysisModel } from "./helpers/fakeAnalysisModel.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";
import { createFakeReportModel } from "./helpers/fakeReportModel.js";
import { createFakeConversationModel, createFakeMessageModel } from "./helpers/fakeConversationModels.js";

// Day 12: report deletion, dataset deletion with related cleanup, and the recent-activity feed.
// Real routes, services, parsers, analysis and PDF files in a temporary folder; only MongoDB is
// replaced by in-memory fakes (D31).

const UNKNOWN_ID = "0".repeat(24);
const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));
const SECTIONS = ["overview", "statistics", "quality", "patterns", "outliers"];

let rootDir;
before(async () => {
  rootDir = await fsp.mkdtemp(path.join(os.tmpdir(), "datalens-day12-test-"));
});
after(async () => {
  await fsp.rm(rootDir, { recursive: true, force: true });
});

async function setup() {
  const baseDir = await fsp.mkdtemp(path.join(rootDir, "u-"));
  const reportDir = await fsp.mkdtemp(path.join(rootDir, "r-"));
  const datasetModel = createFakeDatasetModel();
  const analysisModel = createFakeAnalysisModel();
  const reportModel = createFakeReportModel();
  const conversationModel = createFakeConversationModel();
  const messageModel = createFakeMessageModel();
  const state = { connected: true };
  const logLines = [];
  const logger = { error: (...parts) => logLines.push(parts.join(" ")) };
  const common = { isConnected: () => state.connected, logger };

  const analysisService = createAnalysisService({ datasetModel, analysisModel, baseDir, ...common });
  const reportService = createReportService({ datasetModel, analysisModel, reportModel, baseDir, reportDir, ...common });
  const conversationService = createConversationService({ conversationModel, messageModel, datasetModel, ...common });
  // Same wiring as app.js (buildDatasetCleanups).
  const datasetService = createDatasetService({
    model: datasetModel,
    baseDir,
    ...common,
    relatedCleanups: buildDatasetCleanups({ conversationService, reportService, analysisService }),
  });
  const activityService = createActivityService({ datasetModel, analysisModel, reportModel, isConnected: common.isConnected });
  const app = createApp({ datasetService, analysisService, reportService, conversationService, activityService });
  return { app, state, logLines, datasetModel, analysisModel, reportModel, conversationModel, messageModel, baseDir, reportDir };
}

async function upload(env, fileName = "sales_small.csv", { analyze = true } = {}) {
  const up = await request(env.app).post("/api/datasets/upload").attach("file", sample(fileName), fileName);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const id = up.body.data.datasetId;
  if (analyze) assert.equal((await request(env.app).post(`/api/datasets/${id}/analyze`)).status, 201);
  return id;
}
async function makeReport(env, datasetId, title = "Review") {
  const res = await request(env.app).post(`/api/datasets/${datasetId}/reports`).send({ title, sections: SECTIONS });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}
const pdfFiles = (env) => fs.readdirSync(env.reportDir).filter((name) => name.endsWith(".pdf"));
const uploadedFiles = (env) => fs.readdirSync(env.baseDir);
function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(res.body.error.stack, undefined);
}

describe("DELETE /api/reports/:reportId", () => {
  test("removes the record and the PDF, keeps other reports, and the report is gone afterwards", async () => {
    const env = await setup();
    const id = await upload(env);
    const keep = await makeReport(env, id, "Keep me");
    const drop = await makeReport(env, id, "Drop me");
    assert.equal(pdfFiles(env).length, 2);

    const res = await request(env.app).delete(`/api/reports/${drop.reportId}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, { reportId: drop.reportId, deleted: true });

    assert.deepEqual(pdfFiles(env), [`${keep.reportId}.pdf`]);
    assert.equal(env.reportModel.store.has(drop.reportId), false);
    assertError(await request(env.app).get(`/api/reports/${drop.reportId}`), 404, "REPORT_NOT_FOUND");
    assertError(await request(env.app).get(`/api/reports/${drop.reportId}/preview`), 404, "REPORT_NOT_FOUND");
    assertError(await request(env.app).delete(`/api/reports/${drop.reportId}`), 404, "REPORT_NOT_FOUND");

    // The history lists only the report that is left, and the other PDF still opens.
    const list = await request(env.app).get(`/api/reports?datasetId=${id}`);
    assert.deepEqual(list.body.data.reports.map((r) => r.reportId), [keep.reportId]);
    const pdf = await request(env.app).get(`/api/reports/${keep.reportId}/download`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers["content-type"], "application/pdf");
  });

  test("a PDF that is already missing does not block the deletion", async () => {
    const env = await setup();
    const id = await upload(env);
    const report = await makeReport(env, id);
    await fsp.rm(path.join(env.reportDir, `${report.reportId}.pdf`));

    const res = await request(env.app).delete(`/api/reports/${report.reportId}`);
    assert.equal(res.status, 200);
    assert.equal(env.reportModel.store.size, 0);
  });

  test("a PDF that cannot be removed keeps the record, gives REPORT_DELETE_FAILED, and a retry works", async () => {
    const env = await setup();
    const id = await upload(env);
    const report = await makeReport(env, id);
    const file = path.join(env.reportDir, `${report.reportId}.pdf`);
    // Replace the file by a folder: unlink fails with a real error that is not "missing".
    await fsp.rm(file);
    await fsp.mkdir(file);

    const failed = await request(env.app).delete(`/api/reports/${report.reportId}`);
    assertError(failed, 500, "REPORT_DELETE_FAILED");
    assert.equal(env.reportModel.store.has(report.reportId), true, "record kept so the user can retry");
    assert.ok(env.logLines.some((line) => line.includes(report.reportId)));
    assert.doesNotMatch(JSON.stringify(failed.body), /datalens-day12|\\|\/tmp/);

    await fsp.rmdir(file);
    assert.equal((await request(env.app).delete(`/api/reports/${report.reportId}`)).status, 200);
    assert.equal(env.reportModel.store.size, 0);
  });

  test("rejects a bad id, an unknown id and a database that is down", async () => {
    const env = await setup();
    assertError(await request(env.app).delete("/api/reports/not-an-id"), 400, "INVALID_REPORT_ID");
    assertError(await request(env.app).delete(`/api/reports/${UNKNOWN_ID}`), 404, "REPORT_NOT_FOUND");
    env.state.connected = false;
    assertError(await request(env.app).delete(`/api/reports/${UNKNOWN_ID}`), 503, "DATABASE_UNAVAILABLE");
    assert.equal(env.reportModel.calls.deleteOne, 0);
  });

  test("a failed record delete returns an error and a retry finishes the job", async () => {
    const env = await setup();
    const id = await upload(env);
    const report = await makeReport(env, id);
    env.reportModel.failures.deleteOne = new Error("boom");
    assert.equal((await request(env.app).delete(`/api/reports/${report.reportId}`)).status, 500);
    assert.deepEqual(pdfFiles(env), [], "the PDF is already gone");
    env.reportModel.failures.deleteOne = null;
    assert.equal((await request(env.app).delete(`/api/reports/${report.reportId}`)).status, 200);
    assert.equal(env.reportModel.store.size, 0);
  });
});

describe("DELETE /api/datasets/:id removes everything that belongs to the dataset", () => {
  test("file, analyses, reports with their PDFs and chat history go; another dataset is untouched", async () => {
    const env = await setup();
    const a = await upload(env);
    const b = await upload(env);
    await request(env.app).post(`/api/datasets/${a}/analyze`); // a second analysis version for A
    await makeReport(env, a, "A one");
    await makeReport(env, a, "A two");
    const reportB = await makeReport(env, b, "B one");
    // A conversation of A and one of B (saved directly in the fake chat store).
    await env.conversationModel.create({ datasetId: a, title: "q", messageCount: 0 });
    await env.conversationModel.create({ datasetId: b, title: "q", messageCount: 0 });

    assert.equal(env.analysisModel.store.filter((x) => String(x.datasetId) === a).length, 2);
    assert.equal(pdfFiles(env).length, 3);

    const res = await request(env.app).delete(`/api/datasets/${a}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, { datasetId: a, deleted: true });

    // Dataset A: record, original file, analyses, reports, PDFs, conversations: all gone.
    assert.equal(env.datasetModel.store.has(a), false);
    assert.deepEqual(uploadedFiles(env).filter((f) => f.startsWith(a)), []);
    assert.equal(env.analysisModel.store.filter((x) => String(x.datasetId) === a).length, 0);
    assert.deepEqual([...env.reportModel.store.values()].map((r) => String(r.datasetId)), [b]);
    assert.deepEqual(pdfFiles(env), [`${reportB.reportId}.pdf`]);
    assert.equal(env.conversationModel.store.filter((c) => String(c.datasetId) === a).length, 0);

    // Dataset B: everything still there and working.
    assert.equal(env.datasetModel.store.has(b), true);
    assert.equal(env.analysisModel.store.filter((x) => String(x.datasetId) === b).length, 1);
    assert.equal(env.conversationModel.store.filter((c) => String(c.datasetId) === b).length, 1);
    assert.equal((await request(env.app).get(`/api/reports/${reportB.reportId}/preview`)).status, 200);
    assertError(await request(env.app).get(`/api/datasets/${a}/analysis`), 404, "DATASET_NOT_FOUND");
  });

  test("a failed cleanup keeps the dataset record and a retry completes the deletion", async () => {
    const env = await setup();
    const id = await upload(env);
    const report = await makeReport(env, id);
    const file = path.join(env.reportDir, `${report.reportId}.pdf`);
    await fsp.rm(file);
    await fsp.mkdir(file); // the PDF cannot be removed

    const failed = await request(env.app).delete(`/api/datasets/${id}`);
    assert.equal(failed.status, 500);
    assert.equal(env.datasetModel.store.has(id), true, "record kept");
    assert.equal(env.analysisModel.store.length, 1, "analyses not touched before the failing step");

    await fsp.rmdir(file);
    const retry = await request(env.app).delete(`/api/datasets/${id}`);
    assert.equal(retry.status, 200, JSON.stringify(retry.body));
    assert.equal(env.datasetModel.store.size, 0);
    assert.equal(env.analysisModel.store.length, 0);
    assert.equal(env.reportModel.store.size, 0);
    assert.deepEqual(pdfFiles(env), []);
  });

  test("a database failure while deleting analyses keeps the record and can be retried", async () => {
    const env = await setup();
    const id = await upload(env);
    env.analysisModel.failures.deleteMany = new Error("boom");
    assert.equal((await request(env.app).delete(`/api/datasets/${id}`)).status, 500);
    assert.equal(env.datasetModel.store.has(id), true);
    env.analysisModel.failures.deleteMany = null;
    assert.equal((await request(env.app).delete(`/api/datasets/${id}`)).status, 200);
    assert.equal(env.analysisModel.store.length, 0);
  });

  test("deleting a dataset that was never analyzed and has no reports still works", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv", { analyze: false });
    assert.equal((await request(env.app).delete(`/api/datasets/${id}`)).status, 200);
    assert.equal(env.datasetModel.store.size, 0);
  });
});

describe("GET /api/activity", () => {
  test("is empty when nothing has happened yet", async () => {
    const env = await setup();
    const res = await request(env.app).get("/api/activity");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { events: [], limit: 10 });
  });

  test("lists real uploads, analyses and generated reports, newest first, and updates after actions", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv", { analyze: false });
    let res = await request(env.app).get("/api/activity");
    assert.deepEqual(res.body.data.events.map((e) => e.type), ["dataset_uploaded"]);

    await request(env.app).post(`/api/datasets/${id}/analyze`);
    const report = await makeReport(env, id, "Quarterly");
    res = await request(env.app).get("/api/activity");
    const events = res.body.data.events;
    assert.deepEqual(events.map((e) => e.type).sort(), ["analysis_completed", "dataset_uploaded", "report_generated"]);
    // Newest first.
    const times = events.map((e) => e.timestamp);
    assert.deepEqual([...times].sort().reverse(), times);
    assert.equal(events[0].type, "report_generated");
    assert.equal(events[0].reportId, report.reportId);
    assert.equal(events[0].datasetId, id);
    assert.match(events[0].description, /Generated report "Quarterly" for sales_small\.csv/);
    const uploaded = events.find((e) => e.type === "dataset_uploaded");
    assert.match(uploaded.description, /^Uploaded sales_small\.csv \(\d+ rows?, \d+ columns?\)$/);
    assert.match(events.find((e) => e.type === "analysis_completed").description, /^Analyzed sales_small\.csv \(version 1\)$/);
  });

  test("merges the sources by time, applies the limit and breaks ties the same way every time", async () => {
    const env = await setup();
    const at = (minute) => new Date(Date.UTC(2026, 11, 5, 10, minute, 0));
    env.datasetModel.add({ _id: "a".repeat(24), originalName: "old.csv", rowCount: 1, columnCount: 2, createdAt: at(0) });
    env.datasetModel.add({ _id: "b".repeat(24), originalName: "new.csv", rowCount: 5, columnCount: 3, createdAt: at(30) });
    env.analysisModel.store.push({ _id: "c".repeat(24), datasetId: "a".repeat(24), version: 2, computedAt: at(20) });
    const report = new env.reportModel({
      _id: "d".repeat(24), datasetId: "a".repeat(24), datasetName: "old.csv", title: "R", status: "generated", generatedAt: at(25),
    });
    await report.save();
    // A failed or still-running report is not an event.
    await new env.reportModel({ _id: "e".repeat(24), datasetId: "a".repeat(24), datasetName: "old.csv", title: "F", status: "failed" }).save();

    const all = await request(env.app).get("/api/activity");
    assert.deepEqual(all.body.data.events.map((e) => e.id), [
      `dataset_uploaded:${"b".repeat(24)}`,
      `report_generated:${"d".repeat(24)}`,
      `analysis_completed:${"c".repeat(24)}`,
      `dataset_uploaded:${"a".repeat(24)}`,
    ]);
    // The analysis event takes the dataset name from the dataset record (looked up by id).
    assert.equal(all.body.data.events[2].datasetName, "old.csv");

    const two = await request(env.app).get("/api/activity?limit=2");
    assert.equal(two.body.data.limit, 2);
    assert.deepEqual(two.body.data.events.map((e) => e.type), ["dataset_uploaded", "report_generated"]);
  });

  test("deleted datasets and reports disappear from the feed", async () => {
    const env = await setup();
    const a = await upload(env);
    const b = await upload(env);
    const reportB = await makeReport(env, b);
    await request(env.app).delete(`/api/datasets/${a}`);
    await request(env.app).delete(`/api/reports/${reportB.reportId}`);
    const events = (await request(env.app).get("/api/activity")).body.data.events;
    assert.ok(events.every((e) => e.datasetId === b), "no event of the deleted dataset");
    assert.ok(events.every((e) => e.type !== "report_generated"), "no event of the deleted report");
    assert.deepEqual(events.map((e) => e.type).sort(), ["analysis_completed", "dataset_uploaded"]);
  });

  test("rejects an invalid limit and reports a database that is down", async () => {
    const env = await setup();
    for (const bad of ["0", "51", "abc", "-1", "1.5", ""]) {
      assertError(await request(env.app).get(`/api/activity?limit=${bad}`), 400, "INVALID_PAGINATION");
    }
    env.state.connected = false;
    assertError(await request(env.app).get("/api/activity"), 503, "DATABASE_UNAVAILABLE");
  });

  test("a failing query is a clean error, not a crash", async () => {
    const env = await setup();
    env.reportModel.failures.find = new Error("boom");
    const res = await request(env.app).get("/api/activity");
    assertError(res, 500, "INTERNAL_ERROR");
  });
});

describe("parseActivityLimit", () => {
  test("defaults to 10 and accepts 1 to 50", () => {
    assert.equal(parseActivityLimit(undefined), 10);
    assert.equal(parseActivityLimit("1"), 1);
    assert.equal(parseActivityLimit("50"), 50);
    assert.throws(() => parseActivityLimit(["5", "6"]), { code: "INVALID_PAGINATION" });
  });
});
