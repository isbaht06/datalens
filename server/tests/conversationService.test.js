import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createConversationService, HISTORY_MESSAGES_FOR_AI } from "../src/services/conversationService.js";
import { MAX_CONVERSATIONS_PER_DATASET, MAX_MESSAGES_PER_CONVERSATION } from "../src/utils/conversationErrors.js";
import { createFakeConversationModel, createFakeMessageModel } from "./helpers/fakeConversationModels.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";

// conversationService with in-memory fakes (D31): saving, reading, limits, isolation, deleting.

const DATASET_A = "a".repeat(24);
const DATASET_B = "b".repeat(24);
const UNKNOWN = "0".repeat(24);
const reply = (answer = "Answer.") => ({
  answer, answerable: true, groundedFacts: ["fact (statistics)"], limitations: null,
  calculations: [{ tool: "count_rows", input: {}, result: { count: 3 } }], model: "fake-model", analysisVersion: 1,
});

function setup({ connected = true } = {}) {
  const conversationModel = createFakeConversationModel();
  const messageModel = createFakeMessageModel();
  const datasetModel = createFakeDatasetModel();
  datasetModel.add({ _id: DATASET_A, originalName: "a.csv" });
  datasetModel.add({ _id: DATASET_B, originalName: "b.csv" });
  const logLines = [];
  let tick = 0;
  const service = createConversationService({
    conversationModel, messageModel, datasetModel,
    isConnected: () => connected,
    logger: { error: (...parts) => logLines.push(parts.join(" ")) },
    clock: () => Date.UTC(2026, 11, 5, 10, 0, tick++),
  });
  return { service, conversationModel, messageModel, datasetModel, logLines };
}

const ask = async (service, datasetId, question, conversationId = null, answer) => {
  const { conversation } = await service.prepareExchange(datasetId, conversationId);
  return service.saveExchange({ datasetId, conversation, question, reply: reply(answer) });
};

describe("conversationService: saving and reading", () => {
  test("the first answer creates the conversation with two ordered messages", async () => {
    const { service } = setup();
    const saved = await ask(service, DATASET_A, "  How many   rows?  ");
    assert.equal(saved.conversation.title, "How many rows?");
    assert.equal(saved.conversation.messageCount, 2);
    assert.equal(saved.userMessage.role, "user");
    assert.equal(saved.assistantMessage.role, "assistant");
    assert.equal(saved.assistantMessage.answerable, true);
    assert.deepEqual(saved.assistantMessage.groundedFacts, ["fact (statistics)"]);
    assert.equal(saved.assistantMessage.limitations, null);
    assert.equal(saved.assistantMessage.calculations[0].tool, "count_rows");

    const read = await service.getConversation(DATASET_A, saved.conversation.conversationId);
    assert.deepEqual(read.messages.map((m) => m.role), ["user", "assistant"]);
    assert.equal(read.messages[0].content, "  How many   rows?  ");
  });

  test("a follow-up joins the same conversation; messages stay in order with timestamps", async () => {
    const { service, messageModel } = setup();
    const first = await ask(service, DATASET_A, "Q1", null, "A1");
    const id = first.conversation.conversationId;
    await ask(service, DATASET_A, "Q2", id, "A2");
    const read = await service.getConversation(DATASET_A, id);
    assert.deepEqual(read.messages.map((m) => m.content), ["Q1", "A1", "Q2", "A2"]);
    assert.deepEqual(messageModel.store.map((m) => m.seq), [0, 1, 2, 3]);
    assert.equal(read.conversation.messageCount, 4);
    const times = read.messages.map((m) => Date.parse(m.createdAt));
    assert.ok(times.every((t, i) => i === 0 || t >= times[i - 1]), "timestamps never go backwards");
  });

  test("the list is newest activity first and holds only this dataset's conversations", async () => {
    const { service } = setup();
    const a1 = await ask(service, DATASET_A, "old");
    await ask(service, DATASET_B, "other dataset");
    const a2 = await ask(service, DATASET_A, "new");
    await ask(service, DATASET_A, "old again", a1.conversation.conversationId); // a1 is active again
    const list = await service.listConversations(DATASET_A);
    assert.equal(list.total, 2);
    assert.deepEqual(list.conversations.map((c) => c.title), ["old", "new"]);
    assert.notEqual(list.conversations[0].conversationId, a2.conversation.conversationId);
  });

  test("an empty history is an empty list, not an error", async () => {
    const { service } = setup();
    assert.deepEqual((await service.listConversations(DATASET_A)).conversations, []);
  });

  test("prepareExchange returns the last messages as history, oldest first", async () => {
    const { service } = setup();
    let id = null;
    for (let i = 1; i <= 5; i += 1) id = (await ask(service, DATASET_A, `Q${i}`, id, `A${i}`)).conversation.conversationId;
    const { history } = await service.prepareExchange(DATASET_A, id);
    assert.equal(history.length, HISTORY_MESSAGES_FOR_AI);
    assert.deepEqual(history.map((m) => m.content), ["Q3", "A3", "Q4", "A4", "Q5", "A5"]);
  });
});

describe("conversationService: isolation and validation", () => {
  test("a conversation cannot be read, extended or deleted through another dataset", async () => {
    const { service } = setup();
    const { conversation } = await ask(service, DATASET_A, "private");
    const id = conversation.conversationId;
    await assert.rejects(service.getConversation(DATASET_B, id), { code: "CONVERSATION_NOT_FOUND" });
    await assert.rejects(service.deleteConversation(DATASET_B, id), { code: "CONVERSATION_NOT_FOUND" });
    await assert.rejects(service.prepareExchange(DATASET_B, id), { code: "CONVERSATION_NOT_FOUND" });
    assert.equal((await service.getConversation(DATASET_A, id)).messages.length, 2);
  });

  test("invalid ids are rejected before the database; unknown dataset and conversation are 404", async () => {
    const { service, conversationModel, datasetModel } = setup();
    await assert.rejects(service.listConversations("nope"), { code: "INVALID_DATASET_ID" });
    await assert.rejects(service.getConversation(DATASET_A, "nope"), { code: "INVALID_CONVERSATION_ID" });
    assert.equal(datasetModel.calls.findById, 0);
    await assert.rejects(service.listConversations(UNKNOWN), { code: "DATASET_NOT_FOUND" });
    await assert.rejects(service.getConversation(DATASET_A, UNKNOWN), { code: "CONVERSATION_NOT_FOUND" });
    assert.equal(conversationModel.calls.create, 0);
  });

  test("a database that is down gives DATABASE_UNAVAILABLE before any call", async () => {
    const { service, conversationModel } = setup({ connected: false });
    await assert.rejects(service.listConversations(DATASET_A), { code: "DATABASE_UNAVAILABLE" });
    assert.equal(conversationModel.calls.find, 0);
  });
});

describe("conversationService: limits", () => {
  test("a conversation stops at the message limit (CONVERSATION_FULL) before Gemini would be called", async () => {
    const { service, conversationModel } = setup();
    const { conversation } = await ask(service, DATASET_A, "Q0");
    conversationModel.store[0].messageCount = MAX_MESSAGES_PER_CONVERSATION; // pretend it is full
    await assert.rejects(service.prepareExchange(DATASET_A, conversation.conversationId), { code: "CONVERSATION_FULL" });
  });

  test("the atomic reservation refuses a save that would pass the limit", async () => {
    const { service, conversationModel } = setup();
    const first = await ask(service, DATASET_A, "Q0");
    const prepared = await service.prepareExchange(DATASET_A, first.conversation.conversationId);
    conversationModel.store[0].messageCount = MAX_MESSAGES_PER_CONVERSATION - 1; // filled meanwhile
    await assert.rejects(
      service.saveExchange({ datasetId: DATASET_A, conversation: prepared.conversation, question: "Q", reply: reply() }),
      { code: "CONVERSATION_FULL" },
    );
  });

  test("a dataset can hold at most 50 conversations", async () => {
    const { service, conversationModel } = setup();
    for (let i = 0; i < MAX_CONVERSATIONS_PER_DATASET; i += 1) {
      conversationModel.store.push({ _id: String(i).padStart(24, "0"), datasetId: DATASET_A, title: `c${i}`, messageCount: 2, lastMessageAt: new Date() });
    }
    await assert.rejects(service.prepareExchange(DATASET_A, null), { code: "CONVERSATION_LIMIT_REACHED" });
    await service.prepareExchange(DATASET_B, null); // other datasets are not affected
  });

  test("two answers saved at the same moment get different positions", async () => {
    const { service, messageModel } = setup();
    const first = await ask(service, DATASET_A, "Q0");
    const prepared = await service.prepareExchange(DATASET_A, first.conversation.conversationId);
    await Promise.all(
      ["Q1", "Q2"].map((q) =>
        service.saveExchange({ datasetId: DATASET_A, conversation: prepared.conversation, question: q, reply: reply() }),
      ),
    );
    const seqs = messageModel.store.map((m) => m.seq).sort((a, b) => a - b);
    assert.deepEqual(seqs, [0, 1, 2, 3, 4, 5]);
  });
});

describe("conversationService: failures leave nothing half saved", () => {
  test("if the messages cannot be saved, a new conversation is removed again", async () => {
    const { service, conversationModel, messageModel } = setup();
    messageModel.failures.insertMany = new Error("disk full");
    await assert.rejects(ask(service, DATASET_A, "Q"), /disk full/);
    assert.equal(conversationModel.store.length, 0);
    assert.equal(messageModel.store.length, 0);
  });

  test("if the messages cannot be saved, an existing conversation gets its positions back", async () => {
    const { service, conversationModel, messageModel } = setup();
    const first = await ask(service, DATASET_A, "Q0");
    messageModel.failures.insertMany = new Error("disk full");
    await assert.rejects(ask(service, DATASET_A, "Q1", first.conversation.conversationId), /disk full/);
    assert.equal(conversationModel.store[0].messageCount, 2);
    messageModel.failures.insertMany = null;
    await ask(service, DATASET_A, "Q1", first.conversation.conversationId);
    assert.deepEqual(messageModel.store.map((m) => m.seq), [0, 1, 2, 3]);
  });

  test("a connection problem while saving becomes DATABASE_UNAVAILABLE", async () => {
    const { service, messageModel } = setup();
    messageModel.failures.insertMany = Object.assign(new Error("down"), { name: "MongoNetworkError" });
    await assert.rejects(ask(service, DATASET_A, "Q"), { code: "DATABASE_UNAVAILABLE" });
  });
});

describe("conversationService: deleting", () => {
  test("deleteConversation removes the conversation and ALL its messages, and only those", async () => {
    const { service, conversationModel, messageModel } = setup();
    const a = await ask(service, DATASET_A, "A question");
    await ask(service, DATASET_A, "Second", a.conversation.conversationId);
    const other = await ask(service, DATASET_A, "Keep me");
    const result = await service.deleteConversation(DATASET_A, a.conversation.conversationId);
    assert.deepEqual(result, { conversationId: a.conversation.conversationId, deleted: true });
    assert.equal(conversationModel.store.length, 1);
    assert.equal(messageModel.store.length, 2);
    assert.equal((await service.getConversation(DATASET_A, other.conversation.conversationId)).messages.length, 2);
    await assert.rejects(service.deleteConversation(DATASET_A, a.conversation.conversationId), { code: "CONVERSATION_NOT_FOUND" });
  });

  test("a failed delete can be retried (messages are removed first)", async () => {
    const { service, conversationModel, messageModel } = setup();
    const { conversation } = await ask(service, DATASET_A, "Q");
    conversationModel.failures.deleteOne = new Error("boom");
    await assert.rejects(service.deleteConversation(DATASET_A, conversation.conversationId), /boom/);
    assert.equal(messageModel.store.length, 0);
    conversationModel.failures.deleteOne = null;
    await service.deleteConversation(DATASET_A, conversation.conversationId);
    assert.equal(conversationModel.store.length, 0);
  });

  test("deleteForDataset removes every conversation of one dataset and leaves the others", async () => {
    const { service, conversationModel, messageModel } = setup();
    await ask(service, DATASET_A, "A1");
    await ask(service, DATASET_A, "A2");
    await ask(service, DATASET_B, "B1");
    await service.deleteForDataset(DATASET_A);
    assert.equal(conversationModel.store.length, 1);
    assert.equal(messageModel.store.length, 2);
    await service.deleteForDataset(DATASET_A); // safe to repeat
  });
});
