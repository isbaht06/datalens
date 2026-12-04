import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAnalysisService } from "../src/services/analysisService.js";
import { createChatService } from "../src/services/chatService.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { aiError } from "../src/utils/aiErrors.js";
import { createFakeAnalysisModel } from "./helpers/fakeAnalysisModel.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";
import { callsReply, createFakeGeminiClient, finalReply } from "./helpers/fakeGeminiClient.js";

// POST /api/datasets/:id/chat: real routes, real services, real parsers and real sample files;
// only MongoDB and Gemini are replaced by fakes (decision D31).

const API = "/api/datasets";
const UNKNOWN_ID = "0".repeat(24);
const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));

let rootDir;
before(async () => {
  rootDir = await fsp.mkdtemp(path.join(os.tmpdir(), "datalens-chat-test-"));
});
after(async () => {
  await fsp.rm(rootDir, { recursive: true, force: true });
});

async function setup({ script = [], configured = true, connected = true } = {}) {
  const baseDir = await fsp.mkdtemp(path.join(rootDir, "t-"));
  const datasetModel = createFakeDatasetModel();
  const analysisModel = createFakeAnalysisModel();
  const logLines = [];
  const logger = { error: (...parts) => logLines.push(parts.join(" ")) };
  const common = { baseDir, isConnected: () => connected, logger };
  const client = createFakeGeminiClient(script, { configured });
  const app = createApp({
    datasetService: createDatasetService({ model: datasetModel, ...common }),
    analysisService: createAnalysisService({ datasetModel, analysisModel, ...common }),
    chatService: createChatService({ datasetModel, analysisModel, client, ...common }),
  });
  return { app, client, logLines, analysisModel };
}

async function uploadAndAnalyze(env, fileName = "sales_small.csv", analyze = true) {
  const up = await request(env.app).post(`${API}/upload`).attach("file", sample(fileName), fileName);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const id = up.body.data.datasetId;
  if (analyze) assert.equal((await request(env.app).post(`${API}/${id}/analyze`)).status, 201);
  return id;
}

const ask = (env, id, body) => request(env.app).post(`${API}/${id}/chat`).send(body);
function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(res.body.error.stack, undefined);
}

describe("chat route", () => {
  test("answers from the real dataset: the context holds the analysis and the response keeps the contract", async () => {
    const env = await setup({
      script: [finalReply({ answer: "Units average 4.75.", groundedFacts: ["Units mean = 4.75 (statistics)"], limitations: "Based on analysis v1." })],
    });
    const id = await uploadAndAnalyze(env);
    const res = await ask(env, id, { message: "  What is the average number of units?  " });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const data = res.body.data;
    assert.equal(data.datasetId, id);
    assert.equal(data.question, "What is the average number of units?");
    assert.equal(data.answer, "Units average 4.75.");
    assert.equal(data.answerable, true);
    assert.deepEqual(data.groundedFacts, ["Units mean = 4.75 (statistics)"]);
    assert.equal(data.limitations, "Based on analysis v1.");
    assert.equal(data.model, "fake-model");
    assert.equal(data.analysisVersion, 1);
    assert.deepEqual(data.calculations, []);
    assert.ok(!Number.isNaN(Date.parse(data.createdAt)));
    // Gemini received the REAL numbers of this file, not static text
    const prompt = env.client.requests[0].contents[0].parts[0].text;
    assert.match(prompt, /"mean":4\.75/);
    assert.match(prompt, /"fileName":"sales_small\.csv"/);
  });

  test("a tool question is calculated on the stored file", async () => {
    const env = await setup({
      script: [callsReply({ name: "count_rows", args: { filters: [{ column: "Region", op: "equals", value: "North" }] } }), finalReply({ answer: "4 rows are North." })],
    });
    const id = await uploadAndAnalyze(env);
    const { data } = (await ask(env, id, { message: "How many rows are North?" })).body;
    assert.equal(data.calculations[0].tool, "count_rows");
    assert.equal(data.calculations[0].result.matchingRows, 4);
  });

  test("an analysis that lacks some strategies (old version) still works and says what is missing", async () => {
    const env = await setup({ script: [finalReply()] });
    const id = await uploadAndAnalyze(env);
    delete env.analysisModel.store[0].results.correlations;
    assert.equal((await ask(env, id, { message: "hi" })).status, 200);
    assert.match(env.client.requests[0].contents[0].parts[0].text, /"notComputed":\["correlations"\]/);
  });

  test("validation: bad message 400 before anything else, even with an unknown dataset", async () => {
    const env = await setup();
    for (const body of [{}, { message: "" }, { message: 7 }, { message: "x".repeat(1001) }]) {
      assertError(await ask(env, UNKNOWN_ID, body), 400, "INVALID_CHAT_MESSAGE");
    }
    const noBody = await request(env.app).post(`${API}/${UNKNOWN_ID}/chat`);
    assertError(noBody, 400, "INVALID_CHAT_MESSAGE");
    const badJson = await request(env.app).post(`${API}/${UNKNOWN_ID}/chat`).set("Content-Type", "application/json").send("{oops");
    assertError(badJson, 400, "INVALID_JSON");
    assert.equal(env.client.requests.length, 0);
  });

  test("check order: invalid id, AI not configured, database, unknown dataset, never analyzed", async () => {
    const env = await setup();
    assertError(await ask(env, "not-an-id", { message: "hi" }), 400, "INVALID_DATASET_ID");
    assertError(await ask(env, UNKNOWN_ID, { message: "hi" }), 404, "DATASET_NOT_FOUND");
    const id = await uploadAndAnalyze(env, "sales_small.csv", false);
    assertError(await ask(env, id, { message: "hi" }), 409, "ANALYSIS_REQUIRED");

    const off = await setup({ configured: false });
    assertError(await ask(off, UNKNOWN_ID, { message: "hi" }), 503, "AI_NOT_CONFIGURED");
    assert.equal(off.client.requests.length, 0);

    const down = await setup({ connected: false });
    assertError(await ask(down, UNKNOWN_ID, { message: "hi" }), 503, "DATABASE_UNAVAILABLE");
    assertError(await ask(down, "bad", { message: "hi" }), 400, "INVALID_DATASET_ID");
  });

  test("Gemini failures map to their codes; no raw error, prompt or dataset text is returned", async () => {
    for (const [code, status] of [["AI_RATE_LIMITED", 429], ["AI_TIMEOUT", 504], ["AI_UNAVAILABLE", 502], ["AI_BAD_RESPONSE", 502]]) {
      const env = await setup({ script: [aiError(code)] });
      const id = await uploadAndAnalyze(env);
      const res = await ask(env, id, { message: "hi" });
      assertError(res, status, code);
      assert.ok(!JSON.stringify(res.body).includes("Laptop"));
    }
  });

  test("an unexpected failure is a plain 500 without internals", async () => {
    const env = await setup({ script: [new Error("kaboom api-key-123")] });
    const id = await uploadAndAnalyze(env);
    const res = await ask(env, id, { message: "hi" });
    assertError(res, 500, "INTERNAL_ERROR");
    assert.ok(!JSON.stringify(res.body).includes("api-key-123"));
  });

  test("nothing is saved: the same question twice creates no records and the key is never in a response", async () => {
    const env = await setup({ script: [finalReply(), finalReply()] });
    const id = await uploadAndAnalyze(env);
    const before = env.analysisModel.calls.create;
    const first = await ask(env, id, { message: "hi" });
    const second = await ask(env, id, { message: "hi" });
    assert.equal(env.analysisModel.calls.create, before);
    assert.ok(!JSON.stringify([first.body, second.body]).includes("GEMINI"));
  });

  test("GET on the chat path is not defined yet (history arrives on Day 10)", async () => {
    const env = await setup();
    assertError(await request(env.app).get(`${API}/${UNKNOWN_ID}/chat`), 404, "NOT_FOUND");
  });
});
