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
import { createReportService } from "../src/services/reportService.js";
import { createAiSummarizer, SUMMARY_QUESTION } from "../src/services/reports/aiSummary.js";
import { createToolbox } from "../src/services/ai/tools/index.js";
import { aiError } from "../src/utils/aiErrors.js";
import { createFakeAnalysisModel } from "./helpers/fakeAnalysisModel.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";
import { createFakeReportModel } from "./helpers/fakeReportModel.js";
import { createFakeGeminiClient, finalReply } from "./helpers/fakeGeminiClient.js";
import { extractPdfText } from "./helpers/pdfText.js";

// Report endpoints: real routes, real services, real parsers, real analysis, real chart builder and
// real PDF files in a temporary folder. Only MongoDB and Gemini are replaced by fakes (D31).

const UNKNOWN_ID = "0".repeat(24);
const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));
const SECTIONS = ["overview", "statistics", "quality", "patterns", "outliers"];
const BAR = { type: "bar", x: 1, y: 4, agg: "sum", limit: 10 };

let rootDir;
before(async () => {
  rootDir = await fsp.mkdtemp(path.join(os.tmpdir(), "datalens-report-test-"));
});
after(async () => {
  await fsp.rm(rootDir, { recursive: true, force: true });
});

// `models` lets a second app share the same stores and folders: a simulated server restart.
async function setup({ script = [], configured = true, models = null, reportDir = null } = {}) {
  const dirs = models ?? { baseDir: await fsp.mkdtemp(path.join(rootDir, "u-")), reportDir: reportDir ?? (await fsp.mkdtemp(path.join(rootDir, "r-"))) };
  const stores = models ?? { datasetModel: createFakeDatasetModel(), analysisModel: createFakeAnalysisModel(), reportModel: createFakeReportModel() };
  const state = { connected: true };
  const logLines = [];
  const logger = { error: (...parts) => logLines.push(parts.join(" ")) };
  const common = { baseDir: dirs.baseDir, isConnected: () => state.connected, logger };
  const client = createFakeGeminiClient(script, { configured });
  const app = createApp({
    datasetService: createDatasetService({ model: stores.datasetModel, ...common }),
    analysisService: createAnalysisService({ datasetModel: stores.datasetModel, analysisModel: stores.analysisModel, ...common }),
    reportService: createReportService({
      datasetModel: stores.datasetModel,
      analysisModel: stores.analysisModel,
      reportModel: stores.reportModel,
      reportDir: dirs.reportDir,
      summarizer: createAiSummarizer({ client, toolbox: createToolbox() }),
      ...common,
    }),
  });
  return { app, client, state, logLines, ...stores, ...dirs };
}

async function upload(env, fileName = "sales_small.csv", { analyze = true } = {}) {
  const up = await request(env.app).post("/api/datasets/upload").attach("file", sample(fileName), fileName);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const id = up.body.data.datasetId;
  if (analyze) assert.equal((await request(env.app).post(`/api/datasets/${id}/analyze`)).status, 201);
  return id;
}

const generate = (env, id, body) => request(env.app).post(`/api/datasets/${id}/reports`).send(body);
const pdfFiles = (env) => fs.readdirSync(env.reportDir).filter((name) => name.endsWith(".pdf"));
function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(res.body.error.stack, undefined);
}
const nothingStored = (env) => {
  assert.equal(env.reportModel.store.size, 0, "no report record");
  assert.deepEqual(pdfFiles(env), [], "no PDF file");
};

describe("POST /api/datasets/:id/reports: a real report", () => {
  test("generates, stores and serves a PDF built from the dataset's real analysis", async () => {
    const env = await setup();
    const id = await upload(env);
    const analysisId = String(env.analysisModel.store[0]._id);

    const res = await generate(env, id, { title: "Sales review", sections: [...SECTIONS, "charts"], charts: [BAR] });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const report = res.body.data;
    assert.equal(report.status, "generated");
    assert.equal(report.datasetId, id);
    assert.equal(report.analysisId, analysisId);
    assert.equal(report.analysisVersion, 1);
    assert.equal(report.title, "Sales review");
    assert.equal(report.datasetName, "sales_small.csv");
    assert.deepEqual(report.sections, [...SECTIONS, "charts"]);
    assert.equal(report.chartCount, 1);
    assert.equal(report.fileName, "datalens-sales-review.pdf");
    assert.ok(report.pageCount >= 3);
    assert.ok(report.generatedAt);
    // nothing internal leaks
    assert.ok(!JSON.stringify(res.body).includes("storedFileName"));
    assert.ok(!JSON.stringify(res.body).includes(env.reportDir));

    // the file is on disk, named only from the id, and the record matches it
    const file = path.join(env.reportDir, `${report.reportId}.pdf`);
    assert.deepEqual(pdfFiles(env), [`${report.reportId}.pdf`]);
    assert.equal(report.sizeBytes, fs.statSync(file).size);
    const stored = env.reportModel.store.get(report.reportId);
    assert.equal(stored.storedFileName, `${report.reportId}.pdf`);
    assert.equal(stored.status, "generated");

    // preview and download deliver the same real PDF
    const preview = await request(env.app).get(`/api/reports/${report.reportId}/preview`).buffer(true).parse(binary);
    const download = await request(env.app).get(`/api/reports/${report.reportId}/download`).buffer(true).parse(binary);
    assert.equal(preview.status, 200);
    assert.equal(preview.headers["content-type"], "application/pdf");
    assert.equal(preview.headers["content-disposition"], 'inline; filename="datalens-sales-review.pdf"');
    assert.equal(download.headers["content-disposition"], 'attachment; filename="datalens-sales-review.pdf"');
    assert.equal(preview.headers["cache-control"], "private, no-store");
    assert.equal(preview.body.subarray(0, 5).toString(), "%PDF-");
    assert.deepEqual(preview.body, download.body);
    assert.deepEqual(preview.body, fs.readFileSync(file));
    const text = extractPdfText(preview.body);
    for (const wanted of ["Sales review", "sales_small.csv", "4.75", "North (4, 33%)", "Sum of Revenue by Region", "10,100"]) assert.ok(text.includes(wanted), wanted);
  });

  test("the default title names the dataset; the newest analysis version is used", async () => {
    const env = await setup();
    const id = await upload(env);
    await request(env.app).post(`/api/datasets/${id}/analyze`); // version 2
    const res = await generate(env, id, { sections: ["overview"] });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.title, "Analysis report - sales_small.csv");
    assert.equal(res.body.data.analysisVersion, 2);
  });

  test("only the chosen sections are in the PDF", async () => {
    const env = await setup();
    const id = await upload(env);
    const res = await generate(env, id, { sections: ["outliers"] });
    const pdf = await request(env.app).get(`/api/reports/${res.body.data.reportId}/preview`).buffer(true).parse(binary);
    const text = extractPdfText(pdf.body);
    assert.ok(text.includes("Lower fence"));
    assert.ok(!text.includes("Numeric columns") && !text.includes("Data Quality"));
  });
});

describe("AI summary section", () => {
  test("uses the real assistant machinery, is labelled, and appears in the PDF", async () => {
    const env = await setup({ script: [finalReply({ answer: "South leads on revenue.", groundedFacts: ["South Revenue mean = 3366.67 (patterns)"] })] });
    const id = await upload(env);
    const res = await generate(env, id, { sections: ["overview", "aiSummary"] });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(env.client.requests.length, 1);
    assert.ok(env.client.requests[0].contents[0].parts[0].text.includes(SUMMARY_QUESTION));
    const pdf = await request(env.app).get(`/api/reports/${res.body.data.reportId}/preview`).buffer(true).parse(binary);
    const text = extractPdfText(pdf.body);
    for (const wanted of ["AI-GENERATED SUMMARY - NOT A CALCULATED RESULT", "South leads on revenue.", "South Revenue mean = 3366.67 (patterns)", "fake-model"]) assert.ok(text.includes(wanted), wanted);
  });

  test("without a key: AI_NOT_CONFIGURED (503) and nothing is stored; reports without AI still work", async () => {
    const env = await setup({ configured: false });
    const id = await upload(env);
    assertError(await generate(env, id, { sections: ["aiSummary"] }), 503, "AI_NOT_CONFIGURED");
    nothingStored(env);
    assert.equal((await generate(env, id, { sections: ["overview"] })).status, 201);
  });

  test("an AI error or an unusable answer stores nothing", async () => {
    const env = await setup({ script: [aiError("AI_RATE_LIMITED"), finalReply({ answer: "I cannot say.", answerable: false, groundedFacts: [] })] });
    const id = await upload(env);
    assertError(await generate(env, id, { sections: ["aiSummary"] }), 429, "AI_RATE_LIMITED");
    assertError(await generate(env, id, { sections: ["aiSummary"] }), 502, "AI_BAD_RESPONSE");
    nothingStored(env);
  });
});

describe("refusals leave no trace", () => {
  test("invalid ids and requests", async () => {
    const env = await setup();
    const id = await upload(env);
    assertError(await generate(env, "nope", { sections: ["overview"] }), 400, "INVALID_DATASET_ID");
    assertError(await generate(env, id, {}), 400, "INVALID_REPORT_REQUEST");
    assertError(await generate(env, id, { sections: ["nope"] }), 400, "INVALID_REPORT_REQUEST");
    assertError(await generate(env, id, { sections: ["charts"] }), 400, "INVALID_REPORT_REQUEST");
    assertError(await request(env.app).post(`/api/datasets/${id}/reports`).set("Content-Type", "application/json").send("{bad"), 400, "INVALID_JSON");
    nothingStored(env);
  });

  test("unknown dataset, never analyzed, database down", async () => {
    const env = await setup();
    assertError(await generate(env, UNKNOWN_ID, { sections: ["overview"] }), 404, "DATASET_NOT_FOUND");
    const raw = await upload(env, "sales_small.csv", { analyze: false });
    assertError(await generate(env, raw, { sections: ["overview"] }), 404, "ANALYSIS_NOT_FOUND");
    env.state.connected = false;
    assertError(await generate(env, raw, { sections: ["overview"] }), 503, "DATABASE_UNAVAILABLE");
    assertError(await request(env.app).get("/api/reports"), 503, "DATABASE_UNAVAILABLE");
    nothingStored(env);
  });

  test("a chart the data cannot draw is refused with the chart message", async () => {
    const env = await setup();
    const id = await upload(env);
    const res = await generate(env, id, { sections: ["charts"], charts: [{ type: "histogram", x: 1 }] }); // x=1 is a category column
    assertError(res, 400, "INVALID_CHART_REQUEST");
    assert.match(res.body.error.message, /numeric/i);
    nothingStored(env);
  });

  test("an analysis saved before Day 6/7 cannot supply some sections: ANALYSIS_OUTDATED, never a hole in the PDF", async () => {
    const env = await setup();
    const id = await upload(env, "sales_small.csv", { analyze: false });
    const full = (await request(env.app).post(`/api/datasets/${id}/analyze`)).body.data; // to borrow real statistics
    env.analysisModel.store.length = 0;
    await env.analysisModel.create({ datasetId: env.datasetModel.store.get(id)._id, version: 1, strategies: ["statistics"], results: { statistics: full.results.statistics }, durationMs: 1, computedAt: new Date() });

    const res = await generate(env, id, { sections: ["statistics", "quality", "outliers"] });
    assertError(res, 409, "ANALYSIS_OUTDATED");
    assert.match(res.body.error.message, /Data Quality, Outliers/);
    nothingStored(env);
    assert.equal((await generate(env, id, { sections: ["overview", "statistics"] })).status, 201); // what it has is fine
  });

  test("the database failing while saving the record: 503 and no file", async () => {
    const env = await setup();
    const id = await upload(env);
    env.reportModel.failures.save = Object.assign(new Error("down"), { name: "MongoServerSelectionError" });
    assertError(await generate(env, id, { sections: ["overview"] }), 503, "DATABASE_UNAVAILABLE");
    assert.deepEqual(pdfFiles(env), []);
  });
});

describe("a failure while writing the PDF", () => {
  test("is reported, the record says failed, no file is left, and the PDF is not offered", async () => {
    const blocker = path.join(rootDir, "not-a-folder");
    await fsp.writeFile(blocker, "x"); // a FILE where the report folder should be: saving cannot work
    const env = await setup({ reportDir: blocker });
    const id = await upload(env);

    const res = await generate(env, id, { sections: ["overview"] });
    assertError(res, 500, "REPORT_GENERATION_FAILED");
    assert.ok(!JSON.stringify(res.body).includes("ENOTDIR"));
    assert.ok(env.logLines.some((line) => /failed/.test(line)));

    const [record] = [...env.reportModel.store.values()];
    assert.equal(record.status, "failed");
    assert.equal(record.storedFileName, null);
    assert.equal(record.errorCode, "REPORT_GENERATION_FAILED");
    assert.ok(record.errorMessage);

    const list = await request(env.app).get("/api/reports");
    assert.equal(list.body.data.reports[0].status, "failed");
    assert.equal(list.body.data.reports[0].errorMessage, record.errorMessage);
    assertError(await request(env.app).get(`/api/reports/${record._id}/preview`), 409, "REPORT_NOT_READY");
    assertError(await request(env.app).get(`/api/reports/${record._id}/download`), 409, "REPORT_NOT_READY");
  });
});

describe("report history, metadata, and errors", () => {
  test("lists newest first, filters by dataset, paginates, and reads one report", async () => {
    const env = await setup();
    const a = await upload(env);
    const b = await upload(env);
    const first = (await generate(env, a, { title: "A1", sections: ["overview"] })).body.data;
    const second = (await generate(env, b, { title: "B1", sections: ["overview"] })).body.data;
    const third = (await generate(env, a, { title: "A2", sections: ["overview"] })).body.data;

    const all = (await request(env.app).get("/api/reports")).body.data;
    assert.deepEqual(all.reports.map((r) => r.title), ["A2", "B1", "A1"]);
    assert.equal(all.totalReports, 3);

    const forA = (await request(env.app).get(`/api/reports?datasetId=${a}`)).body.data;
    assert.deepEqual(forA.reports.map((r) => r.reportId), [third.reportId, first.reportId]);

    const page2 = (await request(env.app).get("/api/reports?page=2&limit=2")).body.data;
    assert.deepEqual(page2.reports.map((r) => r.reportId), [first.reportId]);
    assert.equal(page2.totalPages, 2);

    const one = await request(env.app).get(`/api/reports/${second.reportId}`);
    assert.deepEqual(one.body.data, second);
  });

  test("bad ids, bad paging, unknown reports, and a missing PDF file", async () => {
    const env = await setup();
    const id = await upload(env);
    const report = (await generate(env, id, { sections: ["overview"] })).body.data;

    assertError(await request(env.app).get("/api/reports/nope"), 400, "INVALID_REPORT_ID");
    assertError(await request(env.app).get("/api/reports/nope/preview"), 400, "INVALID_REPORT_ID");
    assertError(await request(env.app).get(`/api/reports/${UNKNOWN_ID}`), 404, "REPORT_NOT_FOUND");
    assertError(await request(env.app).get(`/api/reports/${UNKNOWN_ID}/preview`), 404, "REPORT_NOT_FOUND");
    assertError(await request(env.app).get(`/api/reports/${UNKNOWN_ID}/download`), 404, "REPORT_NOT_FOUND");
    assertError(await request(env.app).get("/api/reports?page=0"), 400, "INVALID_PAGINATION");
    assertError(await request(env.app).get("/api/reports?datasetId=nope"), 400, "INVALID_DATASET_ID");

    await fsp.rm(path.join(env.reportDir, `${report.reportId}.pdf`));
    assertError(await request(env.app).get(`/api/reports/${report.reportId}/preview`), 404, "REPORT_FILE_MISSING");
  });

  test("reports survive a server restart (same records and files, new app)", async () => {
    const env = await setup();
    const id = await upload(env);
    const report = (await generate(env, id, { title: "Keep me", sections: ["overview", "statistics"] })).body.data;

    const restarted = await setup({ models: { datasetModel: env.datasetModel, analysisModel: env.analysisModel, reportModel: env.reportModel, baseDir: env.baseDir, reportDir: env.reportDir } });
    const list = (await request(restarted.app).get(`/api/reports?datasetId=${id}`)).body.data;
    assert.equal(list.reports[0].reportId, report.reportId);
    const pdf = await request(restarted.app).get(`/api/reports/${report.reportId}/download`).buffer(true).parse(binary);
    assert.equal(pdf.status, 200);
    assert.ok(extractPdfText(pdf.body).includes("Keep me"));
  });
});

describe("security headers", () => {
  test("the PDF response keeps the global Helmet settings (the client shows it from a blob URL, so nothing is weakened)", async () => {
    const env = await setup();
    const id = await upload(env);
    const report = (await generate(env, id, { sections: ["overview"] })).body.data;
    const res = await request(env.app).get(`/api/reports/${report.reportId}/preview`).buffer(true).parse(binary);
    assert.equal(res.headers["x-frame-options"], "SAMEORIGIN");
    assert.match(res.headers["content-security-policy"], /frame-ancestors 'self'/);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
  });

  test("CORS still allows only the configured client origin", async () => {
    const env = await setup();
    const denied = await request(env.app).get("/api/reports").set("Origin", "http://evil.example");
    assert.equal(denied.headers["access-control-allow-origin"], undefined);
  });
});

// supertest parser that keeps the PDF bytes as a Buffer
function binary(res, callback) {
  const chunks = [];
  res.on("data", (chunk) => chunks.push(chunk));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
}
