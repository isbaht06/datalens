import { after, before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createActivityService } from "../src/services/activityService.js";
import { createAnalysisService } from "../src/services/analysisService.js";
import { createChartService } from "../src/services/chartService.js";
import { createChatService } from "../src/services/chatService.js";
import { createConversationService } from "../src/services/conversationService.js";
import { buildDatasetCleanups } from "../src/services/datasetCleanups.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { createReportService } from "../src/services/reportService.js";
import { createFakeAnalysisModel } from "./helpers/fakeAnalysisModel.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";
import { createFakeReportModel } from "./helpers/fakeReportModel.js";
import { createFakeConversationModel, createFakeMessageModel } from "./helpers/fakeConversationModels.js";
import { createFakeGeminiClient, finalReply } from "./helpers/fakeGeminiClient.js";
import { aiError } from "../src/utils/aiErrors.js";

// Day 13: complete user workflows through the REAL routes, services, parsers, analysis strategies,
// PDF composer and file storage. Only MongoDB (in-memory fakes) and Gemini (scripted fake client)
// are replaced; no production code path is faked. The same wiring as app.js is used,
// including buildDatasetCleanups. Real-Atlas behaviour is covered by `npm run test:db`.

const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));
const SECTIONS = ["overview", "statistics", "quality", "patterns", "outliers"];
const UNKNOWN_ID = "0".repeat(24);

let rootDir;
before(async () => {
  rootDir = await fsp.mkdtemp(path.join(os.tmpdir(), "datalens-day13-test-"));
});
after(async () => {
  await fsp.rm(rootDir, { recursive: true, force: true });
});

async function setup({ script = [], configured = true } = {}) {
  const baseDir = await fsp.mkdtemp(path.join(rootDir, "u-"));
  const reportDir = await fsp.mkdtemp(path.join(rootDir, "r-"));
  const datasetModel = createFakeDatasetModel();
  const analysisModel = createFakeAnalysisModel();
  const reportModel = createFakeReportModel();
  const conversationModel = createFakeConversationModel();
  const messageModel = createFakeMessageModel();
  const common = { isConnected: () => true, logger: { error() {} } };
  const client = createFakeGeminiClient(script, { configured });

  const analysisService = createAnalysisService({ datasetModel, analysisModel, baseDir, ...common });
  const reportService = createReportService({ datasetModel, analysisModel, reportModel, baseDir, reportDir, ...common });
  const conversationService = createConversationService({ conversationModel, messageModel, datasetModel, ...common });
  const chatService = createChatService({ datasetModel, analysisModel, client, conversationService, baseDir, ...common });
  const datasetService = createDatasetService({
    model: datasetModel,
    baseDir,
    ...common,
    relatedCleanups: buildDatasetCleanups({ conversationService, reportService, analysisService }),
  });
  const activityService = createActivityService({ datasetModel, analysisModel, reportModel, isConnected: common.isConnected });
  const chartService = createChartService({ datasetModel, baseDir, ...common });
  const app = createApp({ datasetService, analysisService, reportService, conversationService, chatService, activityService, chartService });
  return { app, client, baseDir, reportDir, datasetModel, analysisModel, reportModel, conversationModel, messageModel };
}

async function upload(env, fileName, sheet) {
  let req = request(env.app).post("/api/datasets/upload");
  if (sheet) req = req.field("sheet", sheet);
  const res = await req.attach("file", sample(fileName), fileName);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}
const analyze = async (env, id) => {
  const res = await request(env.app).post(`/api/datasets/${id}/analyze`);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
};
const report = async (env, id, body = { title: "Day 13 report", sections: SECTIONS }) => {
  const res = await request(env.app).post(`/api/datasets/${id}/reports`).send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
};
const storedUploads = (env) => fs.readdirSync(env.baseDir);
const storedPdfs = (env) => fs.readdirSync(env.reportDir).filter((name) => name.endsWith(".pdf"));
function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(res.body.error.stack, undefined);
}

describe("Workflow A: dataset lifecycle (CSV)", () => {
  test("upload -> metadata and types -> rows -> analysis -> delete removes every related record and file", async () => {
    const env = await setup();
    const uploaded = await upload(env, "sales_small.csv");
    const id = uploaded.datasetId;
    assert.equal(uploaded.fileType, "csv");
    assert.equal(uploaded.rowCount, 12);
    assert.equal(uploaded.columnCount, 5);
    assert.equal(storedUploads(env).length, 1);

    // Persisted metadata and inferred column types
    const meta = (await request(env.app).get(`/api/datasets/${id}`)).body.data;
    assert.equal(meta.originalName, "sales_small.csv");
    assert.equal(meta.rowCount, 12);
    assert.equal(meta.columns.length, 5);
    assert.ok(meta.columns.every((column) => column.type !== undefined), "every column has a stored type entry");
    assert.ok(meta.columns.some((column) => column.type === "numeric"));
    assert.ok(meta.columns.some((column) => column.type === "date"));
    assert.equal(JSON.stringify(meta).includes("storedFileName"), false, "no internal field is exposed");

    // Real rows from the stored file
    const rows = (await request(env.app).get(`/api/datasets/${id}/rows?page=1&limit=5`)).body.data;
    assert.equal(rows.totalRows, 12);
    assert.equal(rows.rows.length, 5);
    assert.equal(rows.rows[0].rowNumber, 1);
    assert.equal(rows.totalPages, 3);

    // Explorer filters and a chart both work from the same stored file (real values, not static numbers)
    const missingFilter = encodeURIComponent(JSON.stringify([{ column: 0, op: "present" }]));
    assert.equal((await request(env.app).get(`/api/datasets/${id}/rows?filters=${missingFilter}`)).body.data.totalRows, 12);
    const catIndex = meta.columns.findIndex((c) => c.type === "categorical");
    const chart = await request(env.app).get(`/api/datasets/${id}/charts?type=bar&x=${catIndex}`);
    assert.equal(chart.status, 200, JSON.stringify(chart.body));
    assert.equal(chart.body.data.data.reduce((sum, point) => sum + point.value, 0), 12, "bar counts add up to the 12 real rows");

    // Analysis (all registered strategies) and retrieval
    const analysis = await analyze(env, id);
    assert.equal(analysis.version, 1);
    const stored = (await request(env.app).get(`/api/datasets/${id}/analysis`)).body.data;
    assert.equal(stored.version, 1);
    for (const key of ["statistics", "missing", "duplicates", "outliers", "correlations", "trends", "patterns"]) {
      assert.ok(stored.results[key], `saved analysis has ${key}`);
    }
    assert.equal(env.analysisModel.store.length ?? env.analysisModel.store.size, 1);

    // Related records: a chat exchange and a report
    const keep = await upload(env, "sales_small.csv"); // another dataset must stay untouched
    await analyze(env, keep.datasetId);
    const keepReport = await report(env, keep.datasetId);
    await report(env, id);
    assert.equal(storedPdfs(env).length, 2);

    // Delete the first dataset
    const del = await request(env.app).delete(`/api/datasets/${id}`);
    assert.equal(del.status, 200, JSON.stringify(del.body));
    assert.deepEqual(del.body.data, { datasetId: id, deleted: true });

    assertError(await request(env.app).get(`/api/datasets/${id}`), 404, "DATASET_NOT_FOUND");
    assertError(await request(env.app).get(`/api/datasets/${id}/rows`), 404, "DATASET_NOT_FOUND");
    assertError(await request(env.app).get(`/api/datasets/${id}/analysis`), 404, "DATASET_NOT_FOUND");
    assert.deepEqual(storedUploads(env), [`${keep.datasetId}.csv`], "only the other dataset's file is left");
    assert.deepEqual(storedPdfs(env), [`${keepReport.reportId}.pdf`], "only the other dataset's PDF is left");
    const remainingReports = (await request(env.app).get("/api/reports")).body.data.reports;
    assert.deepEqual(remainingReports.map((r) => r.reportId), [keepReport.reportId]);
    // The other dataset still works end to end
    assert.equal((await request(env.app).get(`/api/datasets/${keep.datasetId}/rows`)).body.data.totalRows, 12);
    assert.ok((await request(env.app).get(`/api/datasets/${keep.datasetId}/analysis`)).body.data.results.statistics);
  });
});

describe("Workflow B: Excel dataset", () => {
  test("worksheet selection, stored metadata, native values and type inference", async () => {
    const env = await setup();
    const first = await upload(env, "months.xlsx"); // no sheet named: the first worksheet
    assert.equal(first.fileType, "xlsx");
    assert.equal(first.sheetName, "Jan");
    assert.deepEqual(first.sheetNames, ["Jan", "Feb"]);
    assert.equal(first.rowCount, 3);

    const feb = await upload(env, "months.xlsx", "Feb"); // explicit worksheet
    assert.equal(feb.sheetName, "Feb");
    assert.equal(feb.rowCount, 2);

    const meta = (await request(env.app).get(`/api/datasets/${feb.datasetId}`)).body.data;
    assert.equal(meta.sheetName, "Feb");
    assert.deepEqual(meta.sheetNames, ["Jan", "Feb"]);
    assert.deepEqual(meta.columns.map((c) => [c.name, c.type]), [["Day", "numeric"], ["Visits", "numeric"]]);

    const rows = (await request(env.app).get(`/api/datasets/${feb.datasetId}/rows`)).body.data;
    assert.equal(rows.sheetName, "Feb");
    assert.deepEqual(rows.rows.map((r) => r.values), [[1, 140], [2, 150]]); // native numbers, Feb data

    // The worksheet that was NOT selected is a different dataset with different data
    const janRows = (await request(env.app).get(`/api/datasets/${first.datasetId}/rows`)).body.data;
    assert.equal(janRows.totalRows, 3);

    assert.equal(storedUploads(env).length, 2);
    for (const name of storedUploads(env)) assert.match(name, /^[a-f0-9]{24}\.xlsx$/);
  });

  test("an unknown worksheet is refused and nothing is stored", async () => {
    const env = await setup();
    const res = await request(env.app).post("/api/datasets/upload").field("sheet", "Nope").attach("file", sample("months.xlsx"), "months.xlsx");
    assertError(res, 400, "SHEET_NOT_FOUND");
    assert.equal(storedUploads(env).length, 0);
    assert.equal(env.datasetModel.store.length ?? env.datasetModel.store.size, 0);
  });

  test("worksheet replacement (as the client does it): the superseded dataset is deleted only after the new upload succeeded", async () => {
    const env = await setup();
    const jan = await upload(env, "months.xlsx");
    // A failed switch must keep the previous dataset
    const failed = await request(env.app).post("/api/datasets/upload").field("sheet", "Nope").attach("file", sample("months.xlsx"), "months.xlsx");
    assert.equal(failed.status, 400);
    assert.equal((await request(env.app).get(`/api/datasets/${jan.datasetId}`)).status, 200);
    // A successful switch, then the client deletes the old one
    const feb = await upload(env, "months.xlsx", "Feb");
    assert.equal((await request(env.app).delete(`/api/datasets/${jan.datasetId}`)).status, 200);
    const list = (await request(env.app).get("/api/datasets")).body.data;
    assert.equal(list.totalDatasets, 1);
    assert.equal(list.datasets[0].datasetId, feb.datasetId);
    assert.deepEqual(storedUploads(env), [`${feb.datasetId}.xlsx`]);
  });

  test("missing cells and duplicates are counted by the one server rule (CSV fixture with known issues)", async () => {
    const env = await setup();
    const { datasetId } = await upload(env, "quality_issues.csv");
    await analyze(env, datasetId);
    const result = (await request(env.app).get(`/api/datasets/${datasetId}/analysis`)).body.data.results;
    // Hand-calculated in sample-data/TEST_NOTES.md: 5 missing cells (City 1, Age 3, Spend 1), 2 duplicate rows.
    assert.equal(result.missing.missingCells, 5);
    assert.deepEqual(result.missing.columns.map((c) => c.missingCount), [0, 1, 3, 1]);
    assert.equal(result.duplicates.duplicateCount, 2);
    const rows = (await request(env.app).get(`/api/datasets/${datasetId}/rows?hasMissing=true`)).body.data;
    assert.equal(rows.totalDatasetRows, 10);
    assert.equal(rows.totalRows, result.missing.rowsWithMissing);
    assert.ok(rows.rows.every((row) => row.missing.length > 0));
  });
});

describe("Workflow C: analysis and reports", () => {
  test("generate -> persist -> retrieve -> history -> preview/download -> delete with PDF cleanup", async () => {
    const env = await setup();
    const { datasetId } = await upload(env, "sales_small.csv");
    // A report needs a real saved analysis first
    assertError(await request(env.app).post(`/api/datasets/${datasetId}/reports`).send({ sections: SECTIONS }), 404, "ANALYSIS_NOT_FOUND");
    assert.equal(storedPdfs(env).length, 0, "a refused request leaves no file");
    assert.equal(env.reportModel.store.length ?? env.reportModel.store.size, 0, "and no record");

    const analysis = await analyze(env, datasetId);
    const created = await report(env, datasetId, {
      title: "Quarterly sales",
      sections: [...SECTIONS, "charts"],
      charts: [{ type: "bar", x: "1", y: "3", agg: "sum" }],
    });
    assert.equal(created.status, "generated");
    assert.equal(created.analysisVersion, analysis.version);
    assert.ok(created.pageCount >= 2);
    assert.equal(created.title, "Quarterly sales");
    assert.equal(created.chartCount, 1);

    // Persisted: metadata, file on disk, real PDF bytes
    assert.deepEqual(storedPdfs(env), [`${created.reportId}.pdf`]);
    const one = (await request(env.app).get(`/api/reports/${created.reportId}`)).body.data;
    assert.equal(one.reportId, created.reportId);
    assert.equal(one.datasetName, "sales_small.csv");
    const pdf = await request(env.app).get(`/api/reports/${created.reportId}/download`).buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers["content-type"], "application/pdf");
    assert.match(pdf.headers["content-disposition"], /^attachment; filename="[A-Za-z0-9._-]+\.pdf"$/);
    assert.equal(pdf.body.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.equal(pdf.body.length, one.sizeBytes);
    const inline = await request(env.app).get(`/api/reports/${created.reportId}/preview`);
    assert.match(inline.headers["content-disposition"], /^inline;/);

    // History (global and per dataset)
    const second = await report(env, datasetId, { sections: ["overview"] });
    const history = (await request(env.app).get(`/api/reports?datasetId=${datasetId}`)).body.data;
    assert.equal(history.totalReports, 2);
    assert.deepEqual(history.reports.map((r) => r.reportId), [second.reportId, created.reportId], "newest first");

    // Delete one report: record and PDF go, the other stays
    const del = await request(env.app).delete(`/api/reports/${created.reportId}`);
    assert.deepEqual(del.body.data, { reportId: created.reportId, deleted: true });
    assert.deepEqual(storedPdfs(env), [`${second.reportId}.pdf`]);
    assert.equal(env.reportModel.store.has(created.reportId), false);
    assertError(await request(env.app).get(`/api/reports/${created.reportId}/download`), 404, "REPORT_NOT_FOUND");
    // The dataset and its analysis are unaffected by deleting a report
    assert.equal((await request(env.app).get(`/api/datasets/${datasetId}/analysis`)).status, 200);
  });

  test("the saved analysis is versioned: a re-run adds version 2 and reports use the newest", async () => {
    const env = await setup();
    const { datasetId } = await upload(env, "sales_small.csv");
    await analyze(env, datasetId);
    const v2 = await analyze(env, datasetId);
    assert.equal(v2.version, 2);
    assert.equal((await report(env, datasetId)).analysisVersion, 2);
  });
});

describe("Workflow D: AI Data Assistant", () => {
  test("dataset-scoped conversation: ask, persist, retrieve, follow-up, and cleanup on dataset delete", async () => {
    const env = await setup({
      script: [
        finalReply({ answer: "There are 12 rows.", groundedFacts: ["rowCount = 12 (dataset)"] }),
        finalReply({ answer: "Still 12 rows.", groundedFacts: ["rowCount = 12 (dataset)"] }),
        finalReply({ answer: "Other dataset answer." }),
      ],
    });
    const a = await upload(env, "sales_small.csv");
    const b = await upload(env, "sales_small.csv");
    await analyze(env, a.datasetId);
    await analyze(env, b.datasetId);

    const first = await request(env.app).post(`/api/datasets/${a.datasetId}/chat`).send({ message: "How many rows?" });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.data.datasetId, a.datasetId);
    const conversationId = first.body.data.conversation.conversationId;
    const followUp = await request(env.app).post(`/api/datasets/${a.datasetId}/chat`).send({ message: "And now?", conversationId });
    assert.equal(followUp.status, 200);
    assert.equal(followUp.body.data.conversation.messageCount, 4);
    // The follow-up prompt carried the history, labelled as not a source of facts
    const prompt = env.client.requests[1].contents[0].parts[0].text;
    assert.match(prompt, /conversation_history/);
    assert.match(prompt, /How many rows\?/);

    await request(env.app).post(`/api/datasets/${b.datasetId}/chat`).send({ message: "Other?" });

    // Persistence and retrieval, scoped to the dataset
    const listA = (await request(env.app).get(`/api/datasets/${a.datasetId}/conversations`)).body.data;
    assert.equal(listA.total, 1);
    const detail = (await request(env.app).get(`/api/datasets/${a.datasetId}/conversations/${conversationId}`)).body.data;
    assert.deepEqual(detail.messages.map((m) => m.role), ["user", "assistant", "user", "assistant"]);
    assert.equal(detail.messages[1].content, "There are 12 rows.");
    // Another dataset cannot read or delete this conversation
    assertError(await request(env.app).get(`/api/datasets/${b.datasetId}/conversations/${conversationId}`), 404, "CONVERSATION_NOT_FOUND");
    assertError(await request(env.app).delete(`/api/datasets/${b.datasetId}/conversations/${conversationId}`), 404, "CONVERSATION_NOT_FOUND");
    assert.equal(env.messageModel.store.length, 6);

    // Deleting dataset A removes its conversation and messages, not B's
    assert.equal((await request(env.app).delete(`/api/datasets/${a.datasetId}`)).status, 200);
    assert.equal(env.messageModel.store.length, 2);
    assert.equal(env.conversationModel.store.length, 1);
    assert.equal(env.conversationModel.store[0].datasetId.toString(), b.datasetId);
  });

  test("expected errors: no API key, never analyzed, bad input, provider failures leave nothing stored", async () => {
    // No key: a clear 503, and nothing is saved
    const noKey = await setup({ configured: false });
    const d1 = await upload(noKey, "sales_small.csv");
    await analyze(noKey, d1.datasetId);
    assertError(await request(noKey.app).post(`/api/datasets/${d1.datasetId}/chat`).send({ message: "Hi" }), 503, "AI_NOT_CONFIGURED");
    assert.equal(noKey.conversationModel.store.length, 0);

    // Key present but dataset never analyzed
    const env = await setup({ script: [aiError("AI_RATE_LIMITED"), aiError("AI_TIMEOUT"), new Error("boom: secret-key-123")] });
    const d2 = await upload(env, "sales_small.csv");
    assertError(await request(env.app).post(`/api/datasets/${d2.datasetId}/chat`).send({ message: "Hi" }), 409, "ANALYSIS_REQUIRED");
    await analyze(env, d2.datasetId);

    // Input validation
    for (const body of [{}, { message: "" }, { message: "   " }, { message: 5 }, { message: "x".repeat(1001) }, { message: ["a"] }]) {
      assertError(await request(env.app).post(`/api/datasets/${d2.datasetId}/chat`).send(body), 400, "INVALID_CHAT_MESSAGE");
    }
    assertError(await request(env.app).post(`/api/datasets/${d2.datasetId}/chat`).send({ message: "Hi", conversationId: "nope" }), 400, "INVALID_CONVERSATION_ID");
    assertError(await request(env.app).post(`/api/datasets/${UNKNOWN_ID}/chat`).send({ message: "Hi" }), 404, "DATASET_NOT_FOUND");
    assertError(await request(env.app).post(`/api/datasets/not-an-id/chat`).send({ message: "Hi" }), 400, "INVALID_DATASET_ID");

    // Provider failures map to stable codes, never leak the raw message, and store nothing
    assertError(await request(env.app).post(`/api/datasets/${d2.datasetId}/chat`).send({ message: "Hi" }), 429, "AI_RATE_LIMITED");
    assertError(await request(env.app).post(`/api/datasets/${d2.datasetId}/chat`).send({ message: "Hi" }), 504, "AI_TIMEOUT");
    mock.method(console, "error", () => {}); // the real error handler logs the raw error on the server only
    const unexpected = await request(env.app).post(`/api/datasets/${d2.datasetId}/chat`).send({ message: "Hi" });
    mock.restoreAll();
    assert.ok(unexpected.status >= 500);
    assert.doesNotMatch(JSON.stringify(unexpected.body), /secret-key-123|boom/);
    assert.equal(env.conversationModel.store.length, 0, "a failed request leaves no half conversation");
    assert.equal(env.messageModel.store.length, 0);
  });
});

describe("Workflow E: dashboard and activity", () => {
  test("counts, recent datasets and activity all come from persisted records, and deleted records disappear", async () => {
    const env = await setup();
    // Empty dashboard
    assert.equal((await request(env.app).get("/api/datasets")).body.data.totalDatasets, 0);
    assert.equal((await request(env.app).get("/api/reports")).body.data.totalReports, 0);
    assert.deepEqual((await request(env.app).get("/api/activity")).body.data.events, []);

    const a = await upload(env, "sales_small.csv");
    const b = await upload(env, "text_only.csv");
    const c = await upload(env, "constant_small.csv");
    await analyze(env, a.datasetId);
    const rep = await report(env, a.datasetId);

    const list = (await request(env.app).get("/api/datasets?limit=2")).body.data;
    assert.equal(list.totalDatasets, 3);
    assert.deepEqual(list.datasets.map((d) => d.datasetId), [c.datasetId, b.datasetId], "newest first");
    assert.equal((await request(env.app).get("/api/reports")).body.data.totalReports, 1);

    const events = (await request(env.app).get("/api/activity?limit=50")).body.data.events;
    const types = events.map((e) => e.type);
    assert.equal(types.filter((t) => t === "dataset_uploaded").length, 3);
    assert.equal(types.filter((t) => t === "analysis_completed").length, 1);
    assert.equal(types.filter((t) => t === "report_generated").length, 1);
    assert.equal(events.length, 5, "no invented events");
    const stamps = events.map((e) => Date.parse(e.timestamp));
    assert.deepEqual(stamps, [...stamps].sort((x, y) => y - x), "newest first");
    assert.equal(events.find((e) => e.type === "report_generated").reportId, rep.reportId);

    // Deleting a dataset removes its counts and its events (the report and analysis go with it)
    await request(env.app).delete(`/api/datasets/${a.datasetId}`);
    assert.equal((await request(env.app).get("/api/datasets")).body.data.totalDatasets, 2);
    assert.equal((await request(env.app).get("/api/reports")).body.data.totalReports, 0);
    const after = (await request(env.app).get("/api/activity?limit=50")).body.data.events;
    assert.equal(after.length, 2);
    assert.ok(after.every((e) => e.type === "dataset_uploaded" && e.datasetId !== a.datasetId));
  });
});
