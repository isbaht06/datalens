import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { config } from "../src/config/env.js";
import { ChatMessage } from "../src/models/ChatMessage.js";
import { Conversation } from "../src/models/Conversation.js";
import { createConversationService } from "../src/services/conversationService.js";

// REAL MongoDB tests for the Day 10 chat history. Run with:  npm run test:db
// Real Conversation and ChatMessage models and the real conversation service, against Atlas, but
// ONLY in the separate database "datalens_test" (same safety check as persistence.realdb.js).
// Only the two chat collections are emptied (at the start and the end). The dataset lookup is a
// small stand-in, because these tests are about the chat collections, not about datasets.

const TEST_DB = "datalens_test";
const DATASET_A = "a".repeat(24);
const DATASET_B = "b".repeat(24);
const datasetModel = { findById: async (id) => ({ _id: id }) };
const reply = (answer) => ({
  answer, answerable: true, groundedFacts: ["Units mean = 4.75 (statistics)"], limitations: null,
  calculations: [{ tool: "count_rows", input: { filters: [] }, result: { matchingRows: 3, totalRows: 10 } }],
  model: "real-db-test", analysisVersion: 2,
});

let service;
const exchange = async (datasetId, question, conversationId = null, answer = "A") => {
  const { conversation } = await service.prepareExchange(datasetId, conversationId);
  return service.saveExchange({ datasetId, conversation, question, reply: reply(answer) });
};
const wipe = () => Promise.all([ChatMessage.deleteMany({}), Conversation.deleteMany({})]);

before(async () => {
  await mongoose.connect(config.mongodbUri, { dbName: TEST_DB, serverSelectionTimeoutMS: 10000 });
  if (mongoose.connection.name !== TEST_DB) {
    await mongoose.disconnect();
    throw new Error(`Refusing to run: connected to "${mongoose.connection.name}", not "${TEST_DB}".`);
  }
  await Promise.all([Conversation.init(), ChatMessage.init()]); // make sure the indexes exist
  await wipe();
  service = createConversationService({ datasetModel });
});
after(async () => {
  await wipe();
  await mongoose.disconnect();
});

describe("chat history in real MongoDB", () => {
  test("a saved exchange is read back with roles, order, assistant details and timestamps", async () => {
    const saved = await exchange(DATASET_A, "How many rows?", null, "Ten rows.");
    const read = await service.getConversation(DATASET_A, saved.conversation.conversationId);
    assert.deepEqual(read.messages.map((m) => m.role), ["user", "assistant"]);
    assert.equal(read.messages[0].content, "How many rows?");
    const assistant = read.messages[1];
    assert.equal(assistant.content, "Ten rows.");
    assert.equal(assistant.answerable, true);
    assert.deepEqual(assistant.groundedFacts, ["Units mean = 4.75 (statistics)"]);
    assert.equal(assistant.limitations, null);
    assert.equal(assistant.calculations[0].result.matchingRows, 3);
    assert.equal(assistant.analysisVersion, 2);
    assert.ok(Date.parse(assistant.createdAt) >= Date.parse(read.messages[0].createdAt));
    assert.equal(read.conversation.messageCount, 2);
  });

  test("an unanswerable answer with no facts survives the round trip", async () => {
    const { conversation } = await service.prepareExchange(DATASET_A, null);
    const saved = await service.saveExchange({
      datasetId: DATASET_A, conversation, question: "Predict?",
      reply: { ...reply("Cannot say."), answerable: false, groundedFacts: [], limitations: "No forecasts." },
    });
    assert.equal(saved.assistantMessage.answerable, false);
    assert.deepEqual(saved.assistantMessage.groundedFacts, []);
    assert.equal(saved.assistantMessage.limitations, "No forecasts.");
  });

  test("follow-ups stay in order; the history helper returns the last messages oldest first", async () => {
    const first = await exchange(DATASET_B, "Q1", null, "A1");
    const id = first.conversation.conversationId;
    await exchange(DATASET_B, "Q2", id, "A2");
    const { history } = await service.prepareExchange(DATASET_B, id);
    assert.deepEqual(history.map((m) => m.content), ["Q1", "A1", "Q2", "A2"]);
  });

  test("simultaneous saves reserve different positions (atomic update + unique index)", async () => {
    const first = await exchange(DATASET_A, "start", null, "A0");
    const id = first.conversation.conversationId;
    const { conversation } = await service.prepareExchange(DATASET_A, id);
    await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        service.saveExchange({ datasetId: DATASET_A, conversation, question: `Q${i}`, reply: reply(`A${i}`) }),
      ),
    );
    const stored = await ChatMessage.find({ conversationId: id }).sort({ seq: 1 });
    assert.deepEqual(stored.map((m) => m.seq), Array.from({ length: 12 }, (_, i) => i));
    assert.equal((await Conversation.findById(id)).messageCount, 12);
  });

  test("the unique (conversationId, seq) index refuses a repeated position", async () => {
    const saved = await exchange(DATASET_A, "dup", null, "A");
    await assert.rejects(
      ChatMessage.create({ conversationId: saved.conversation.conversationId, datasetId: DATASET_A, seq: 0, role: "user", content: "again" }),
      /duplicate key/i,
    );
  });

  test("another dataset cannot read or delete a conversation; the list is per dataset, newest first", async () => {
    await wipe();
    const a1 = await exchange(DATASET_A, "older");
    await new Promise((resolve) => setTimeout(resolve, 15));
    await exchange(DATASET_A, "newer");
    await exchange(DATASET_B, "other dataset");
    await assert.rejects(service.getConversation(DATASET_B, a1.conversation.conversationId), { code: "CONVERSATION_NOT_FOUND" });
    await assert.rejects(service.deleteConversation(DATASET_B, a1.conversation.conversationId), { code: "CONVERSATION_NOT_FOUND" });
    const list = await service.listConversations(DATASET_A);
    assert.deepEqual(list.conversations.map((c) => c.title), ["newer", "older"]);
  });

  test("deleting a conversation removes its messages only; deleting a dataset's chats removes all of them", async () => {
    await wipe();
    const a = await exchange(DATASET_A, "delete me");
    const keep = await exchange(DATASET_A, "keep me");
    await service.deleteConversation(DATASET_A, a.conversation.conversationId);
    assert.equal(await ChatMessage.countDocuments({ conversationId: a.conversation.conversationId }), 0);
    assert.equal(await ChatMessage.countDocuments({ conversationId: keep.conversation.conversationId }), 2);
    await exchange(DATASET_B, "other");
    await service.deleteForDataset(DATASET_A);
    assert.equal(await Conversation.countDocuments({ datasetId: DATASET_A }), 0);
    assert.equal(await ChatMessage.countDocuments({ datasetId: DATASET_A }), 0);
    assert.equal(await Conversation.countDocuments({ datasetId: DATASET_B }), 1); // untouched
    assert.equal(await ChatMessage.countDocuments({}), 2);
  });
});
