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
import { createConversationService } from "../src/services/conversationService.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { aiError } from "../src/utils/aiErrors.js";
import { MAX_MESSAGES_PER_CONVERSATION } from "../src/utils/conversationErrors.js";
import { createFakeAnalysisModel } from "./helpers/fakeAnalysisModel.js";
import { createFakeConversationModel, createFakeMessageModel } from "./helpers/fakeConversationModels.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";
import { createFakeGeminiClient, finalReply } from "./helpers/fakeGeminiClient.js";

// Day 10: chat persistence over HTTP. Real routes, services, parsers and sample files; only
// MongoDB and Gemini are replaced by fakes (D31).

const API = "/api/datasets";
const UNKNOWN_ID = "0".repeat(24);
const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));

let rootDir;
before(async () => {
  rootDir = await fsp.mkdtemp(path.join(os.tmpdir(), "datalens-conv-test-"));
});
after(async () => {
  await fsp.rm(rootDir, { recursive: true, force: true });
});

async function setup({ script = [], configured = true } = {}) {
  const baseDir = await fsp.mkdtemp(path.join(rootDir, "t-"));
  const datasetModel = createFakeDatasetModel();
  const analysisModel = createFakeAnalysisModel();
  const conversationModel = createFakeConversationModel();
  const messageModel = createFakeMessageModel();
  const logger = { error: () => {} };
  const common = { baseDir, isConnected: () => true, logger };
  const client = createFakeGeminiClient(script, { configured });
  const conversationService = createConversationService({ conversationModel, messageModel, datasetModel, isConnected: () => true, logger });
  const app = createApp({
    conversationService,
    datasetService: createDatasetService({
      model: datasetModel,
      ...common,
      relatedCleanups: [(id) => conversationService.deleteForDataset(id)],
    }),
    analysisService: createAnalysisService({ datasetModel, analysisModel, ...common }),
    chatService: createChatService({ datasetModel, analysisModel, conversationService, client, ...common }),
  });
  return { app, client, conversationModel, messageModel };
}

async function upload(env, analyze = true) {
  const up = await request(env.app).post(`${API}/upload`).attach("file", sample("sales_small.csv"), "sales_small.csv");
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
}

describe("chat persistence", () => {
  test("a question without conversationId starts a conversation and returns both saved messages", async () => {
    const env = await setup({ script: [finalReply({ answer: "A1", limitations: "Note." })] });
    const id = await upload(env);
    const res = await ask(env, id, { message: "First question?" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const data = res.body.data;
    assert.equal(data.answer, "A1"); // the Day 9 fields are still there
    assert.equal(data.question, "First question?");
    assert.match(data.conversationId, /^[a-f0-9]{24}$/);
    assert.equal(data.conversation.title, "First question?");
    assert.equal(data.conversation.messageCount, 2);
    assert.equal(data.userMessage.role, "user");
    assert.equal(data.assistantMessage.content, "A1");
    assert.equal(data.assistantMessage.limitations, "Note.");
    assert.equal(env.conversationModel.store.length, 1);
    assert.equal(env.messageModel.store.length, 2);
  });

  test("history survives a 'restart': a brand new app over the same stored data still returns it", async () => {
    const env = await setup({ script: [finalReply({ answer: "A1" })] });
    const id = await upload(env);
    const { conversationId } = (await ask(env, id, { message: "Q1" })).body.data;
    // A second app instance built on the SAME fake collections plays the part of a restarted server.
    const restarted = createApp({
      conversationService: createConversationService({
        conversationModel: env.conversationModel,
        messageModel: env.messageModel,
        datasetModel: { findById: async () => ({ _id: id }) },
        isConnected: () => true,
      }),
    });
    const res = await request(restarted).get(`${API}/${id}/conversations/${conversationId}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data.messages.map((m) => m.content), ["Q1", "A1"]);
  });

  test("a follow-up in the same conversation sends the earlier messages to Gemini and appends in order", async () => {
    const env = await setup({ script: [finalReply({ answer: "A1" }), finalReply({ answer: "A2" })] });
    const id = await upload(env);
    const first = (await ask(env, id, { message: "Total units?" })).body.data;
    const second = await ask(env, id, { message: "And per region?", conversationId: first.conversationId });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.data.conversationId, first.conversationId);
    assert.equal(second.body.data.conversation.messageCount, 4);

    const prompt = env.client.requests[1].contents[0].parts[0].text;
    assert.match(prompt, /<conversation_history>/);
    assert.match(prompt, /User: Total units\?/);
    assert.match(prompt, /Assistant: A1/);
    assert.ok(!env.client.requests[0].contents[0].parts[0].text.includes("conversation_history"));

    const read = await request(env.app).get(`${API}/${id}/conversations/${first.conversationId}`);
    assert.deepEqual(read.body.data.messages.map((m) => m.content), ["Total units?", "A1", "And per region?", "A2"]);
  });

  test("an unanswerable question is stored with answerable false", async () => {
    const env = await setup({ script: [finalReply({ answer: "Cannot say.", answerable: false, groundedFacts: [] })] });
    const id = await upload(env);
    const data = (await ask(env, id, { message: "Predict next year?" })).body.data;
    assert.equal(data.assistantMessage.answerable, false);
    assert.deepEqual(data.assistantMessage.groundedFacts, []);
  });

  test("a failed Gemini request stores nothing, and the retry creates exactly one exchange", async () => {
    const env = await setup({ script: [aiError("AI_TIMEOUT"), finalReply({ answer: "A1" })] });
    const id = await upload(env);
    assertError(await ask(env, id, { message: "Q1" }), 504, "AI_TIMEOUT");
    assert.equal(env.conversationModel.store.length, 0);
    assert.equal(env.messageModel.store.length, 0);
    assert.equal((await ask(env, id, { message: "Q1" })).status, 200);
    assert.equal(env.messageModel.store.length, 2);
    assert.equal(env.conversationModel.store.length, 1);
  });

  test("other failures (not analyzed, AI not configured, bad message) store nothing", async () => {
    const unanalyzed = await setup({ script: [] });
    const id = await upload(unanalyzed, false);
    assertError(await ask(unanalyzed, id, { message: "Q" }), 409, "ANALYSIS_REQUIRED");
    assertError(await ask(unanalyzed, id, { message: "   " }), 400, "INVALID_CHAT_MESSAGE");
    const off = await setup({ configured: false });
    assertError(await ask(off, await upload(off), { message: "Q" }), 503, "AI_NOT_CONFIGURED");
    for (const env of [unanalyzed, off]) {
      assert.equal(env.conversationModel.store.length + env.messageModel.store.length, 0);
    }
  });

  test("an unknown conversation id is 404 and a malformed one is 400, both without calling Gemini", async () => {
    const env = await setup({ script: [] });
    const id = await upload(env);
    assertError(await ask(env, id, { message: "Q", conversationId: UNKNOWN_ID }), 404, "CONVERSATION_NOT_FOUND");
    assertError(await ask(env, id, { message: "Q", conversationId: "xyz" }), 400, "INVALID_CONVERSATION_ID");
    assertError(await ask(env, id, { message: "Q", conversationId: 5 }), 400, "INVALID_CONVERSATION_ID");
    assert.equal(env.client.requests.length, 0);
  });

  test("a full conversation is refused before Gemini is called", async () => {
    const env = await setup({ script: [finalReply()] });
    const id = await upload(env);
    const { conversationId } = (await ask(env, id, { message: "Q" })).body.data;
    env.conversationModel.store[0].messageCount = MAX_MESSAGES_PER_CONVERSATION;
    assertError(await ask(env, id, { message: "Q2", conversationId }), 409, "CONVERSATION_FULL");
    assert.equal(env.client.requests.length, 1);
  });

  test("Day 9 compatibility: without a conversation service nothing is saved and the old shape is kept", async () => {
    const baseDir = await fsp.mkdtemp(path.join(rootDir, "d9-"));
    const datasetModel = createFakeDatasetModel();
    const analysisModel = createFakeAnalysisModel();
    const common = { baseDir, isConnected: () => true, logger: { error() {} } };
    const app = createApp({
      datasetService: createDatasetService({ model: datasetModel, ...common }),
      analysisService: createAnalysisService({ datasetModel, analysisModel, ...common }),
      chatService: createChatService({ datasetModel, analysisModel, client: createFakeGeminiClient([finalReply()]), ...common }),
    });
    const env = { app };
    const id = await upload(env);
    const res = await ask(env, id, { message: "Q" });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.conversationId, undefined);
    assert.equal(res.body.data.answerable, true);
  });
});

describe("conversation endpoints", () => {
  async function twoConversations() {
    const env = await setup({ script: [finalReply({ answer: "A1" }), finalReply({ answer: "A2" })] });
    const id = await upload(env);
    const c1 = (await ask(env, id, { message: "Question one" })).body.data.conversationId;
    const c2 = (await ask(env, id, { message: "Question two" })).body.data.conversationId;
    return { env, id, c1, c2 };
  }

  test("GET /conversations lists them newest first without messages", async () => {
    const { env, id, c1, c2 } = await twoConversations();
    const res = await request(env.app).get(`${API}/${id}/conversations`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.total, 2);
    assert.deepEqual(res.body.data.conversations.map((c) => c.conversationId), [c2, c1]);
    assert.equal(res.body.data.conversations[0].messages, undefined);
    assert.equal(res.body.data.conversations[0].title, "Question two");
  });

  test("a dataset without conversations gives an empty list", async () => {
    const env = await setup();
    const id = await upload(env, false);
    const res = await request(env.app).get(`${API}/${id}/conversations`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.conversations, []);
  });

  test("conversations are isolated per dataset", async () => {
    const { env, id, c1 } = await twoConversations();
    const other = await upload(env, false);
    assertError(await request(env.app).get(`${API}/${other}/conversations/${c1}`), 404, "CONVERSATION_NOT_FOUND");
    assertError(await request(env.app).delete(`${API}/${other}/conversations/${c1}`), 404, "CONVERSATION_NOT_FOUND");
    assert.equal((await request(env.app).get(`${API}/${other}/conversations`)).body.data.total, 0);
    assert.equal((await request(env.app).get(`${API}/${id}/conversations/${c1}`)).status, 200);
  });

  test("validation: bad dataset id, bad conversation id, unknown dataset", async () => {
    const { env, id } = await twoConversations();
    assertError(await request(env.app).get(`${API}/nope/conversations`), 400, "INVALID_DATASET_ID");
    assertError(await request(env.app).get(`${API}/${id}/conversations/nope`), 400, "INVALID_CONVERSATION_ID");
    assertError(await request(env.app).get(`${API}/${UNKNOWN_ID}/conversations`), 404, "DATASET_NOT_FOUND");
    assertError(await request(env.app).delete(`${API}/${id}/conversations/${UNKNOWN_ID}`), 404, "CONVERSATION_NOT_FOUND");
  });

  test("DELETE removes one conversation and its messages and keeps the other", async () => {
    const { env, id, c1, c2 } = await twoConversations();
    const res = await request(env.app).delete(`${API}/${id}/conversations/${c1}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { conversationId: c1, deleted: true });
    assert.equal(env.messageModel.store.length, 2);
    assertError(await request(env.app).get(`${API}/${id}/conversations/${c1}`), 404, "CONVERSATION_NOT_FOUND");
    assert.equal((await request(env.app).get(`${API}/${id}/conversations/${c2}`)).status, 200);
  });

  test("no response exposes internal fields", async () => {
    const { env, id, c1 } = await twoConversations();
    const body = JSON.stringify([
      (await request(env.app).get(`${API}/${id}/conversations`)).body,
      (await request(env.app).get(`${API}/${id}/conversations/${c1}`)).body,
    ]);
    assert.ok(!/"_id"|"seq"|"__v"|storedFileName/.test(body));
  });
});

describe("dataset deletion cleans up the chat history", () => {
  test("deleting a dataset removes its conversations and messages and nobody else's", async () => {
    const env = await setup({ script: [finalReply(), finalReply()] });
    const a = await upload(env);
    const b = await upload(env);
    await ask(env, a, { message: "About A" });
    await ask(env, b, { message: "About B" });
    const res = await request(env.app).delete(`${API}/${a}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, { datasetId: a, deleted: true });
    assert.equal(env.conversationModel.store.length, 1);
    assert.equal(env.messageModel.store.length, 2);
    assert.equal(String(env.conversationModel.store[0].datasetId), b);
  });

  test("if the cleanup fails the dataset stays and the delete can be retried", async () => {
    const env = await setup({ script: [finalReply()] });
    const id = await upload(env);
    await ask(env, id, { message: "Q" });
    env.messageModel.failures.deleteMany = new Error("boom");
    assert.equal((await request(env.app).delete(`${API}/${id}`)).status, 500);
    assert.equal((await request(env.app).get(`${API}/${id}`)).status, 200); // the record is still there
    env.messageModel.failures.deleteMany = null;
    assert.equal((await request(env.app).delete(`${API}/${id}`)).status, 200);
    assert.equal(env.conversationModel.store.length + env.messageModel.store.length, 0);
  });
});
