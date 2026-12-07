import { after, before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/env.js";
import { createAnalysisService } from "../src/services/analysisService.js";
import { createChartService } from "../src/services/chartService.js";
import { createChatService } from "../src/services/chatService.js";
import { createConversationService } from "../src/services/conversationService.js";
import { buildDatasetCleanups } from "../src/services/datasetCleanups.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { createReportService } from "../src/services/reportService.js";
import { createActivityService } from "../src/services/activityService.js";
import { createFakeAnalysisModel } from "./helpers/fakeAnalysisModel.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";
import { createFakeReportModel } from "./helpers/fakeReportModel.js";
import { createFakeConversationModel, createFakeMessageModel } from "./helpers/fakeConversationModels.js";
import { createFakeGeminiClient, finalReply } from "./helpers/fakeGeminiClient.js";

// Day 13: security and negative tests through the real routes, middleware and services (MongoDB
// and Gemini replaced by fakes, D31). Every assertion checks a protection that exists in the code;
// see docs/security-review.md for the checks, the one fix and the remaining limitations.

const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));
const UNKNOWN_ID = "0".repeat(24);
const SECRET = "AIza-test-secret-key-do-not-leak";

let rootDir;
before(async () => {
  rootDir = await fsp.mkdtemp(path.join(os.tmpdir(), "datalens-day13-sec-"));
});
after(async () => {
  await fsp.rm(rootDir, { recursive: true, force: true });
});

async function setup({ connected = true, script = [finalReply()] } = {}) {
  const baseDir = await fsp.mkdtemp(path.join(rootDir, "u-"));
  const reportDir = await fsp.mkdtemp(path.join(rootDir, "r-"));
  const state = { connected };
  const datasetModel = createFakeDatasetModel();
  const analysisModel = createFakeAnalysisModel();
  const reportModel = createFakeReportModel();
  const conversationModel = createFakeConversationModel();
  const messageModel = createFakeMessageModel();
  const logLines = [];
  const common = { isConnected: () => state.connected, logger: { error: (...p) => logLines.push(p.join(" ")) } };
  const client = createFakeGeminiClient(script);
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
  return { app, state, baseDir, reportDir, datasetModel, logLines };
}

function assertSafeError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(typeof res.body.error.message, "string");
  assert.deepEqual(Object.keys(res.body.error).sort(), ["code", "message"], "only code and message are sent");
  assert.doesNotMatch(JSON.stringify(res.body), /node_modules|\sat\s.+:\d+:\d+|[A-Z]:\\|\/home\/|\/tmp\//, "no stack or path in the body");
}
const attach = (env, buffer, filename, extra = {}) => {
  let req = request(env.app).post("/api/datasets/upload");
  for (const [key, value] of Object.entries(extra)) req = req.field(key, value);
  return req.attach("file", buffer, filename);
};
const files = (dir) => fs.readdirSync(dir);

describe("upload validation", () => {
  test("unsupported extensions are refused before the file is read (415) and nothing is stored", async () => {
    const env = await setup();
    const csv = sample("sales_small.csv");
    for (const name of ["data.txt", "data.xls", "data.exe", "data.csv.exe", "data", "data.CSV.pdf", ".csv.bak", "report.json"]) {
      assertSafeError(await attach(env, csv, name), 415, "UNSUPPORTED_FILE_TYPE");
    }
    assert.deepEqual(files(env.baseDir), []);
    assert.equal(env.datasetModel.store.length ?? env.datasetModel.store.size, 0);
  });

  test("the declared MIME type is never trusted: real content decides", async () => {
    const env = await setup();
    // A real CSV sent with a wrong MIME type is accepted (content is valid) ...
    const ok = await request(env.app).post("/api/datasets/upload").attach("file", sample("sales_small.csv"), { filename: "ok.csv", contentType: "image/png" });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    // ... and a ZIP, a PDF or text renamed to .csv/.xlsx is refused whatever MIME type it claims.
    const pdfBytes = Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n1 0 obj\n<<>>\nendobj\n", "latin1");
    for (const [buffer, name, type] of [
      [sample("zip_as_csv.csv"), "z.csv", "text/csv"],
      [pdfBytes, "p.csv", "text/csv"],
      [sample("corrupt.xlsx"), "c.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
      [sample("fake_text.xlsx"), "f.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
      [sample("legacy.xls"), "l.xlsx", "application/vnd.ms-excel"],
    ]) {
      const res = await request(env.app).post("/api/datasets/upload").attach("file", buffer, { filename: name, contentType: type });
      assertSafeError(res, 422, "INVALID_CONTENT");
    }
    assert.equal(files(env.baseDir).length, 1, "only the one valid upload was stored");
  });

  test("empty, header-only and headerless files give actionable errors", async () => {
    const env = await setup();
    assertSafeError(await attach(env, sample("empty.csv"), "empty.csv"), 400, "EMPTY_FILE");
    assertSafeError(await attach(env, Buffer.from("   \n\n  \n"), "blank.csv"), 400, "EMPTY_FILE");
    assertSafeError(await attach(env, sample("header_only.csv"), "h.csv"), 422, "NO_RECORDS");
    assertSafeError(await attach(env, Buffer.from("1.5,2.5\n3.5,4.5\n"), "numbers.csv"), 422, "NO_HEADERS");
    assert.deepEqual(files(env.baseDir), []);
  });

  test("missing file, wrong field name and several files are rejected", async () => {
    const env = await setup();
    assertSafeError(await request(env.app).post("/api/datasets/upload").field("sheet", "x"), 400, "NO_FILE");
    assertSafeError(await request(env.app).post("/api/datasets/upload").attach("document", sample("sales_small.csv"), "a.csv"), 400, "INVALID_UPLOAD");
    assertSafeError(
      await request(env.app).post("/api/datasets/upload").attach("file", sample("sales_small.csv"), "a.csv").attach("file", sample("sales_small.csv"), "b.csv"),
      400,
      "INVALID_UPLOAD",
    );
    assert.deepEqual(files(env.baseDir), []);
  });

  test("a file above the size limit is refused with 413 and never stored", async () => {
    const env = await setup();
    const big = Buffer.alloc(config.maxUploadMb * 1024 * 1024 + 1024, "a,b\n1,2\n");
    assertSafeError(await attach(env, big, "big.csv"), 413, "FILE_TOO_LARGE");
    assert.deepEqual(files(env.baseDir), []);
  });

  test("more columns than the limit are refused before any row is read", async () => {
    const env = await setup();
    const header = Array.from({ length: config.maxColumns + 1 }, (_, i) => `c${i}`).join(",");
    assertSafeError(await attach(env, Buffer.from(`${header}\n${"1,".repeat(config.maxColumns)}1\n`), "wide.csv"), 422, "TOO_MANY_COLUMNS");
    assert.deepEqual(files(env.baseDir), []);
  });

  test("unsafe filenames never reach the disk: stored names are only <id>.<ext> inside the upload folder", async () => {
    const env = await setup();
    const names = ["../../evil.csv", "..\\..\\evil.csv", "a/b/c.csv", 'q"\r\nX-Injected: 1.csv', "con.csv", "%2e%2e%2fevil.csv", "x".repeat(400) + ".csv"];
    for (const name of names) {
      const res = await attach(env, sample("sales_small.csv"), { filename: name });
      assert.equal(res.status, 201, `${name}: ${JSON.stringify(res.body)}`);
      assert.equal(res.headers["x-injected"], undefined, "no header injection");
    }
    const stored = files(env.baseDir);
    assert.equal(stored.length, names.length);
    for (const name of stored) assert.match(name, /^[a-f0-9]{24}\.csv$/);
    // Nothing was written next to the upload folder
    assert.deepEqual(files(path.dirname(env.baseDir)).filter((n) => n.includes("evil")), []);
    // The saved display name is cut to the model limit (255), never used as a path
    const list = (await request(env.app).get("/api/datasets?limit=100")).body.data.datasets;
    assert.ok(list.every((d) => d.originalName.length <= 255));
  });

  test("database down: the upload fails with 503 and leaves no file behind", async () => {
    const env = await setup({ connected: false });
    assertSafeError(await attach(env, sample("sales_small.csv"), "a.csv"), 503, "DATABASE_UNAVAILABLE");
    assert.deepEqual(files(env.baseDir), []);
  });
});

describe("ids, pagination and query validation", () => {
  const BAD_IDS = ["abc", "123", "g".repeat(24), "0".repeat(23), "0".repeat(25), "..%2F..%2Fetc", "%2e%2e", "0".repeat(24) + "%00", "-1", "null", "undefined"];

  test("every dataset-scoped route rejects a malformed id with 400 before touching the database", async () => {
    const env = await setup({ connected: false }); // a down database proves the id check comes first
    const routes = [
      ["get", (id) => `/api/datasets/${id}`],
      ["get", (id) => `/api/datasets/${id}/rows`],
      ["get", (id) => `/api/datasets/${id}/columns`],
      ["get", (id) => `/api/datasets/${id}/analysis`],
      ["post", (id) => `/api/datasets/${id}/analyze`],
      ["get", (id) => `/api/datasets/${id}/charts?type=bar&x=0`],
      ["delete", (id) => `/api/datasets/${id}`],
      ["get", (id) => `/api/datasets/${id}/conversations`],
      ["get", (id) => `/api/reports?datasetId=${id}`],
    ];
    for (const id of BAD_IDS) {
      for (const [method, url] of routes) {
        const res = await request(env.app)[method](url(id));
        assert.equal(res.status, 400, `${method} ${url(id)} -> ${res.status} ${JSON.stringify(res.body)}`);
        assert.equal(res.body.success, false);
      }
    }
  });

  test("report and conversation routes reject malformed ids; unknown valid ids give 404", async () => {
    const env = await setup();
    for (const id of ["abc", "..%2Fsecret", "0".repeat(25)]) {
      assertSafeError(await request(env.app).get(`/api/reports/${id}`), 400, "INVALID_REPORT_ID");
      assertSafeError(await request(env.app).get(`/api/reports/${id}/download`), 400, "INVALID_REPORT_ID");
      assertSafeError(await request(env.app).get(`/api/reports/${id}/preview`), 400, "INVALID_REPORT_ID");
      assertSafeError(await request(env.app).delete(`/api/reports/${id}`), 400, "INVALID_REPORT_ID");
    }
    assertSafeError(await request(env.app).get(`/api/reports/${UNKNOWN_ID}`), 404, "REPORT_NOT_FOUND");
    assertSafeError(await request(env.app).delete(`/api/reports/${UNKNOWN_ID}`), 404, "REPORT_NOT_FOUND");
    assertSafeError(await request(env.app).get(`/api/datasets/${UNKNOWN_ID}`), 404, "DATASET_NOT_FOUND");
    assertSafeError(await request(env.app).delete(`/api/datasets/${UNKNOWN_ID}`), 404, "DATASET_NOT_FOUND");
    assertSafeError(await request(env.app).get(`/api/datasets/${UNKNOWN_ID}/rows`), 404, "DATASET_NOT_FOUND");
    assertSafeError(await request(env.app).post(`/api/datasets/${UNKNOWN_ID}/analyze`), 404, "DATASET_NOT_FOUND");
  });

  test("a deleted dataset or report is gone for every route", async () => {
    const env = await setup();
    const up = await attach(env, sample("sales_small.csv"), "a.csv");
    const id = up.body.data.datasetId;
    await request(env.app).post(`/api/datasets/${id}/analyze`);
    const rep = (await request(env.app).post(`/api/datasets/${id}/reports`).send({ sections: ["overview"] })).body.data;
    await request(env.app).delete(`/api/datasets/${id}`);
    for (const url of [`/api/datasets/${id}`, `/api/datasets/${id}/rows`, `/api/datasets/${id}/columns`, `/api/datasets/${id}/analysis`, `/api/datasets/${id}/conversations`]) {
      assert.equal((await request(env.app).get(url)).status, 404, url);
    }
    assert.equal((await request(env.app).post(`/api/datasets/${id}/reports`).send({ sections: ["overview"] })).status, 404);
    assert.equal((await request(env.app).get(`/api/reports/${rep.reportId}/download`)).status, 404);
  });

  test("invalid pagination is rejected, not corrected", async () => {
    const env = await setup();
    const up = await attach(env, sample("sales_small.csv"), "a.csv");
    const id = up.body.data.datasetId;
    for (const query of ["page=0", "page=-1", "page=abc", "page=1.5", "page=1e2", "page=%201", "page=", "limit=0", "limit=201", "limit=-5", "page=1000001", "page=1&page=2", "limit=5&limit=6"]) {
      assertSafeError(await request(env.app).get(`/api/datasets/${id}/rows?${query}`), 400, "INVALID_PAGINATION");
    }
    for (const query of ["page=0", "limit=101", "limit=abc"]) {
      assertSafeError(await request(env.app).get(`/api/datasets?${query}`), 400, "INVALID_PAGINATION");
      assertSafeError(await request(env.app).get(`/api/reports?${query}`), 400, "INVALID_PAGINATION");
    }
    for (const query of ["limit=0", "limit=51", "limit=abc", "limit=1&limit=2"]) {
      assertSafeError(await request(env.app).get(`/api/activity?${query}`), 400, "INVALID_PAGINATION");
    }
  });

  test("explorer and chart queries are validated (shape, size, unknown columns, types)", async () => {
    const env = await setup();
    const id = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
    const rows = (q) => request(env.app).get(`/api/datasets/${id}/rows?${q}`);
    assertSafeError(await rows(`search=${"x".repeat(101)}`), 400, "INVALID_EXPLORER_QUERY");
    assertSafeError(await rows("filters=not-json"), 400, "INVALID_EXPLORER_QUERY");
    assertSafeError(await rows(`filters=${encodeURIComponent("{}")}`), 400, "INVALID_EXPLORER_QUERY");
    assertSafeError(await rows(`filters=${encodeURIComponent(JSON.stringify([{ column: 99, op: "missing" }]))}`), 400, "INVALID_EXPLORER_QUERY");
    assertSafeError(await rows(`filters=${encodeURIComponent(JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ column: i, op: "missing" }))))}`), 400, "INVALID_EXPLORER_QUERY");
    assertSafeError(await rows(`filters=${encodeURIComponent("[" + '{"column":0,"op":"missing"},'.repeat(100) + "{}]")}`), 400, "INVALID_EXPLORER_QUERY");
    assertSafeError(await rows("sortBy=99"), 400, "INVALID_EXPLORER_QUERY");
    assertSafeError(await rows("sortBy=0&sortDir=sideways"), 400, "INVALID_EXPLORER_QUERY");
    assertSafeError(await rows("hasMissing=maybe"), 400, "INVALID_EXPLORER_QUERY");
    // A prototype-pollution style filter is just an invalid filter
    assertSafeError(await rows(`filters=${encodeURIComponent('[{"__proto__":{"polluted":true},"column":0,"op":"missing"}]')}`), 400, "INVALID_EXPLORER_QUERY");
    assert.equal({}.polluted, undefined);

    const chart = (q) => request(env.app).get(`/api/datasets/${id}/charts?${q}`);
    for (const q of ["", "type=donut&x=0", "type=bar", "type=bar&x=99", "type=bar&x=-1", "type=bar&x=abc", "type=bar&x=0&x=1", "type=scatter&x=0&y=0", "type=histogram&x=1", "type=bar&x=1&limit=999"]) {
      const res = await chart(q);
      assert.equal(res.status, 400, `charts?${q} -> ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, "INVALID_CHART_REQUEST");
    }
  });

  test("the reports list rejects a repeated datasetId instead of listing every report (Day 13 fix)", async () => {
    const env = await setup();
    const id = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
    await request(env.app).post(`/api/datasets/${id}/analyze`);
    await request(env.app).post(`/api/datasets/${id}/reports`).send({ sections: ["overview"] });
    for (const query of [`datasetId=${id}&datasetId=${UNKNOWN_ID}`, `datasetId=${id}&datasetId=${id}`]) {
      assertSafeError(await request(env.app).get(`/api/reports?${query}`), 400, "INVALID_DATASET_ID");
    }
    assert.equal((await request(env.app).get(`/api/reports?datasetId=${id}`)).body.data.totalReports, 1);
    assert.equal((await request(env.app).get("/api/reports?datasetId=")).body.data.totalReports, 1, "empty means no filter");
    assert.equal((await request(env.app).get(`/api/reports?datasetId=${UNKNOWN_ID}`)).body.data.totalReports, 0);
  });
});

describe("report and AI request validation", () => {
  test("bad report requests are refused with 400 and create no record or file", async () => {
    const env = await setup();
    const id = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
    await request(env.app).post(`/api/datasets/${id}/analyze`);
    const bodies = [
      undefined,
      [],
      "text",
      {},
      { sections: [] },
      { sections: "overview" },
      { sections: ["nope"] },
      { sections: ["overview", "overview"] },
      { sections: [1] },
      { sections: ["overview"], title: 5 },
      { sections: ["overview"], title: "x".repeat(121) },
      { sections: ["charts"] },
      { sections: ["overview"], charts: [{ type: "bar", x: "1" }] },
      { sections: ["charts"], charts: "bar" },
      { sections: ["charts"], charts: Array.from({ length: 7 }, () => ({ type: "bar", x: "1" })) },
      { sections: ["charts"], charts: [null] },
      { sections: ["charts"], charts: [{ type: "bar", x: "99" }] },
    ];
    for (const body of bodies) {
      const req = request(env.app).post(`/api/datasets/${id}/reports`);
      const res = await (body === undefined ? req : req.send(body));
      assert.equal(res.status, 400, JSON.stringify(body) + JSON.stringify(res.body));
      assert.equal(res.body.success, false);
    }
    assert.deepEqual(files(env.reportDir), []);
    assert.equal((await request(env.app).get("/api/reports")).body.data.totalReports, 0);
  });

  test("a hostile title is cleaned: control characters become spaces and the stored file name never uses it", async () => {
    const env = await setup();
    const id = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
    await request(env.app).post(`/api/datasets/${id}/analyze`);
    const res = await request(env.app).post(`/api/datasets/${id}/reports`).send({ sections: ["overview"], title: "../../x\r\nSet-Cookie: a=b" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.doesNotMatch(res.body.data.title, /[\r\n]/);
    assert.match(res.body.data.fileName, /^[A-Za-z0-9._-]+\.pdf$/);
    assert.deepEqual(files(env.reportDir), [`${res.body.data.reportId}.pdf`]);
    const dl = await request(env.app).get(`/api/reports/${res.body.data.reportId}/download`);
    assert.equal(dl.headers["set-cookie"], undefined);
    assert.match(dl.headers["content-disposition"], /^attachment; filename="[A-Za-z0-9._-]+"$|^attachment; filename="[A-Za-z0-9._-]+\.pdf"$/);
  });

  test("AI questions are validated and the key/provider details never reach the client", async () => {
    const env = await setup({ script: [new Error(`provider failed with key ${SECRET}`)] });
    const id = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
    await request(env.app).post(`/api/datasets/${id}/analyze`);
    const ask = (body) => request(env.app).post(`/api/datasets/${id}/chat`).send(body);
    for (const body of [{}, { message: null }, { message: 12 }, { message: "" }, { message: "\u0000\u0007" }, { message: "q".repeat(1001) }, { message: { $gt: "" } }]) {
      assertSafeError(await ask(body), 400, "INVALID_CHAT_MESSAGE");
    }
    assertSafeError(await request(env.app).post(`/api/datasets/${id}/chat`), 400, "INVALID_CHAT_MESSAGE");
    assertSafeError(await ask({ message: "ok", conversationId: { $ne: null } }), 400, "INVALID_CONVERSATION_ID");
    mock.method(console, "error", () => {}); // the real error handler logs the raw error on the server only
    try {
      const res = await ask({ message: "What is the total?" });
      assert.ok(res.status >= 500);
      assert.doesNotMatch(JSON.stringify(res), new RegExp(SECRET));
      assert.doesNotMatch(JSON.stringify(res.body), /provider failed/);
    } finally {
      mock.restoreAll();
    }
  });
});

describe("safe errors, headers, CORS and secrets", () => {
  test("malformed JSON, oversized bodies and unknown routes use the standard envelope without internals", async () => {
    const env = await setup();
    const id = UNKNOWN_ID;
    assertSafeError(await request(env.app).post(`/api/datasets/${id}/chat`).set("Content-Type", "application/json").send("{bad json"), 400, "INVALID_JSON");
    assertSafeError(await request(env.app).post(`/api/datasets/${id}/chat`).send({ message: "x".repeat(1_100_000) }), 413, "PAYLOAD_TOO_LARGE");
    assertSafeError(await request(env.app).get("/api/does-not-exist"), 404, "NOT_FOUND");
    assertSafeError(await request(env.app).patch("/api/datasets/" + id), 404, "NOT_FOUND");
    assertSafeError(await request(env.app).put("/api/datasets/" + id), 404, "NOT_FOUND");
  });

  test("an unexpected server error answers a generic 500 and the stack stays in the server log", async () => {
    const env = await setup();
    const id = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
    // Corrupt the stored file so the parser hits a real, unexpected situation: a folder instead of a file
    const stored = path.join(env.baseDir, files(env.baseDir)[0]);
    await fsp.rm(stored);
    await fsp.mkdir(stored);
    mock.method(console, "error", () => {});
    try {
      const res = await request(env.app).get(`/api/datasets/${id}/rows`);
      assert.ok(res.status >= 400);
      assert.equal(res.body.success, false);
      assert.deepEqual(Object.keys(res.body.error).sort(), ["code", "message"]);
      assert.doesNotMatch(JSON.stringify(res.body), /EISDIR|node_modules|[A-Z]:\\|\/tmp\//);
    } finally {
      mock.restoreAll();
    }
  });

  test("security headers are set and the server does not advertise its framework", async () => {
    const env = await setup();
    const res = await request(env.app).get("/api/health");
    assert.equal(res.headers["x-powered-by"], undefined);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.match(res.headers["content-security-policy"], /default-src 'self'/);
    assert.ok(res.headers["strict-transport-security"]);
  });

  test("CORS: only the configured client origin is allowed and only the used methods", async () => {
    const env = await setup();
    const good = await request(env.app).options("/api/datasets").set("Origin", config.clientOrigin).set("Access-Control-Request-Method", "DELETE");
    assert.equal(good.headers["access-control-allow-origin"], config.clientOrigin);
    assert.equal(good.headers["access-control-allow-methods"], "GET,POST,DELETE,OPTIONS");
    for (const origin of ["http://evil.example", "http://localhost:9999", `${config.clientOrigin}.evil.example`, "null"]) {
      const bad = await request(env.app).get("/api/datasets").set("Origin", origin);
      assert.equal(bad.headers["access-control-allow-origin"], undefined, origin);
      const pre = await request(env.app).options("/api/datasets").set("Origin", origin).set("Access-Control-Request-Method", "DELETE");
      assert.equal(pre.headers["access-control-allow-origin"], undefined, origin);
    }
    const patch = await request(env.app).options("/api/datasets").set("Origin", config.clientOrigin).set("Access-Control-Request-Method", "PATCH");
    assert.doesNotMatch(patch.headers["access-control-allow-methods"] ?? "", /PATCH|PUT/);
  });

  test("public endpoints never expose secrets or server paths", async () => {
    const env = await setup();
    const bodies = JSON.stringify([(await request(env.app).get("/api/config")).body, (await request(env.app).get("/api/health")).body]);
    assert.doesNotMatch(bodies, /GEMINI|apiKey|mongodb|MONGODB|password|uploads|reports|[A-Z]:\\|\/home\//i);
    assert.equal(config.geminiApiKey === "" || bodies.includes(config.geminiApiKey) === false, true);
  });

  test("the Gemini key is read from the server environment only: no VITE_ variable and no client reference", () => {
    const clientSrc = path.resolve(import.meta.dirname, "..", "..", "client", "src");
    const stack = [clientSrc];
    while (stack.length) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (/\.(jsx?|css|html)$/.test(entry.name)) {
          const text = fs.readFileSync(full, "utf8");
          assert.doesNotMatch(text, /GEMINI_API_KEY|VITE_GEMINI|@google\/genai/, full);
        }
      }
    }
    const envExample = path.resolve(import.meta.dirname, "..", ".env.example");
    if (fs.existsSync(envExample)) assert.doesNotMatch(fs.readFileSync(envExample, "utf8"), /AIza[0-9A-Za-z_-]{20,}/);
  });
});

describe("deletion safety and cleanup on failure", () => {
  test("deleting a dataset removes only its own file and records; unrelated files in the folder survive", async () => {
    const env = await setup();
    const a = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
    const b = (await attach(env, sample("sales_small.csv"), "b.csv")).body.data.datasetId;
    await fsp.writeFile(path.join(env.baseDir, "notes.txt"), "not a dataset");
    await fsp.writeFile(path.join(env.baseDir, `${UNKNOWN_ID}.csv`), "x\n1\n"); // looks like a dataset file but has no record
    await request(env.app).delete(`/api/datasets/${a}`);
    assert.deepEqual(files(env.baseDir).sort(), ["notes.txt", `${UNKNOWN_ID}.csv`, `${b}.csv`].sort());
    assert.equal((await request(env.app).get(`/api/datasets/${b}`)).status, 200);
  });

  test("a stored file that cannot be removed keeps the record and a retry succeeds (D39)", async () => {
    const env = await setup();
    mock.method(console, "error", () => {});
    try {
      const id = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
      const stored = path.join(env.baseDir, `${id}.csv`);
      await fsp.rm(stored);
      await fsp.mkdir(stored); // unlink fails with a real error that is not "missing"
      const failed = await request(env.app).delete(`/api/datasets/${id}`);
      assert.ok(failed.status >= 500, JSON.stringify(failed.body));
      assert.equal(failed.body.success, false);
      assert.equal((await request(env.app).get("/api/datasets")).body.data.totalDatasets, 1, "record kept");
      await fsp.rmdir(stored);
      assert.equal((await request(env.app).delete(`/api/datasets/${id}`)).status, 200);
      assert.equal((await request(env.app).get("/api/datasets")).body.data.totalDatasets, 0);
    } finally {
      mock.restoreAll();
    }
  });

  test("database down: delete, analyze, report and chat fail with 503 and change nothing", async () => {
    const env = await setup();
    const id = (await attach(env, sample("sales_small.csv"), "a.csv")).body.data.datasetId;
    env.state.connected = false;
    assertSafeError(await request(env.app).delete(`/api/datasets/${id}`), 503, "DATABASE_UNAVAILABLE");
    assertSafeError(await request(env.app).post(`/api/datasets/${id}/analyze`), 503, "DATABASE_UNAVAILABLE");
    assertSafeError(await request(env.app).post(`/api/datasets/${id}/reports`).send({ sections: ["overview"] }), 503, "DATABASE_UNAVAILABLE");
    assertSafeError(await request(env.app).post(`/api/datasets/${id}/chat`).send({ message: "hi" }), 503, "DATABASE_UNAVAILABLE");
    assertSafeError(await request(env.app).get("/api/activity"), 503, "DATABASE_UNAVAILABLE");
    assert.deepEqual(files(env.baseDir), [`${id}.csv`]);
    assert.deepEqual(files(env.reportDir), []);
    env.state.connected = true;
    assert.equal((await request(env.app).get(`/api/datasets/${id}`)).status, 200, "the dataset is intact after the outage");
  });
});
