import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_MESSAGE_LENGTH, canSend, chatReducer, describeChatError, enterKeyAction, formatCalculation,
  formatMessageTime, initialState, upsertConversation,
} from "../src/features/assistant/chatLogic.js";

// The AI Assistant screen's states, checked through its pure reducer (no browser needed).

const conv = (id, title = id, extra = {}) => ({ conversationId: id, title, messageCount: 2, lastMessageAt: "2026-12-05T10:00:00.000Z", ...extra });
const user = { messageId: "u1", role: "user", content: "Q?", createdAt: "2026-12-05T10:00:00.000Z" };
const assistant = { messageId: "a1", role: "assistant", content: "A.", answerable: true, groundedFacts: [], calculations: [] };
const run = (actions, start = initialState) => actions.reduce(chatReducer, start);

describe("assistant states", () => {
  test("starts loading; the history list arrives; no conversations = empty history + welcome", () => {
    assert.equal(initialState.boot, "loading");
    const state = run([{ type: "BOOT_OK", list: [] }]);
    assert.equal(state.boot, "ready");
    assert.deepEqual(state.list, []);
    assert.equal(state.conversationId, null);
    assert.deepEqual(state.messages, []);
  });

  test("a failed first load is an error state", () => {
    const state = run([{ type: "BOOT_FAIL", error: { code: "NETWORK_ERROR" } }]);
    assert.equal(state.boot, "error");
    assert.equal(state.bootError.code, "NETWORK_ERROR");
  });

  test("sending: thinking shows the question, the answer adds both saved messages and updates the list", () => {
    let state = run([{ type: "BOOT_OK", list: [conv("old")] }, { type: "SEND_START", question: "Q?" }]);
    assert.equal(state.sending, true);
    assert.equal(state.pending, "Q?");
    state = chatReducer(state, { type: "SEND_OK", token: 0, result: { conversation: conv("new"), userMessage: user, assistantMessage: assistant } });
    assert.equal(state.sending, false);
    assert.equal(state.pending, null);
    assert.equal(state.conversationId, "new");
    assert.deepEqual(state.messages.map((m) => m.messageId), ["u1", "a1"]);
    assert.deepEqual(state.list.map((c) => c.conversationId), ["new", "old"]);
  });

  test("a failed question leaves no message behind and keeps the question for 'Try again'", () => {
    const state = run([
      { type: "SEND_START", question: "Q?" },
      { type: "SEND_FAIL", token: 0, error: { code: "AI_TIMEOUT", message: "slow" } },
    ]);
    assert.equal(state.sending, false);
    assert.equal(state.pending, null);
    assert.deepEqual(state.messages, []);
    assert.equal(state.sendError.code, "AI_TIMEOUT");
    assert.equal(state.lastQuestion, "Q?");
    assert.equal(chatReducer(state, { type: "DISMISS_ERROR" }).sendError, null);
  });

  test("a new attempt clears the previous error", () => {
    const failed = run([{ type: "SEND_START", question: "Q?" }, { type: "SEND_FAIL", token: 0, error: { code: "X" } }]);
    assert.equal(chatReducer(failed, { type: "SEND_START", question: "Q?" }).sendError, null);
  });

  test("an answer that arrives after the user switched conversation is ignored", () => {
    let state = run([{ type: "SEND_START", question: "Q?" }, { type: "NEW", token: 1 }]);
    assert.equal(state.sending, false);
    state = chatReducer(state, { type: "SEND_OK", token: 0, result: { conversation: conv("late"), userMessage: user, assistantMessage: assistant } });
    assert.deepEqual(state.messages, []);
    assert.equal(state.conversationId, null);
    assert.equal(chatReducer(state, { type: "SEND_FAIL", token: 0, error: { code: "X" } }).sendError, null);
  });

  test("opening a saved conversation: loading, then its messages; a slow older answer is ignored", () => {
    let state = chatReducer(initialState, { type: "OPEN_START", conversationId: "c1", token: 1 });
    assert.equal(state.opening, true);
    assert.equal(state.conversationId, "c1");
    state = chatReducer(state, { type: "OPEN_START", conversationId: "c2", token: 2 });
    state = chatReducer(state, { type: "OPEN_OK", token: 1, messages: [user] });
    assert.deepEqual(state.messages, []); // the answer for c1 is stale
    state = chatReducer(state, { type: "OPEN_OK", token: 2, messages: [user, assistant] });
    assert.equal(state.opening, false);
    assert.equal(state.messages.length, 2);
  });

  test("a conversation that cannot be opened shows its error", () => {
    const state = run([
      { type: "OPEN_START", conversationId: "c1", token: 1 },
      { type: "OPEN_FAIL", token: 1, error: { code: "CONVERSATION_NOT_FOUND" } },
    ]);
    assert.equal(state.opening, false);
    assert.equal(state.openError.code, "CONVERSATION_NOT_FOUND");
  });

  test("New conversation empties the thread but keeps the saved history", () => {
    const state = run([
      { type: "BOOT_OK", list: [conv("c1")] },
      { type: "OPEN_START", conversationId: "c1", token: 1 },
      { type: "OPEN_OK", token: 1, messages: [user, assistant] },
      { type: "NEW", token: 2 },
    ]);
    assert.equal(state.conversationId, null);
    assert.deepEqual(state.messages, []);
    assert.equal(state.list.length, 1);
  });

  test("deleting the open conversation returns to the welcome state; deleting another keeps the thread", () => {
    const base = run([
      { type: "BOOT_OK", list: [conv("c1"), conv("c2")] },
      { type: "OPEN_START", conversationId: "c1", token: 1 },
      { type: "OPEN_OK", token: 1, messages: [user, assistant] },
    ]);
    const other = chatReducer(base, { type: "DELETE_OK", conversationId: "c2", token: 1 });
    assert.deepEqual(other.list.map((c) => c.conversationId), ["c1"]);
    assert.equal(other.messages.length, 2);
    const open = chatReducer(base, { type: "DELETE_OK", conversationId: "c1", token: 2 });
    assert.deepEqual(open.list.map((c) => c.conversationId), ["c2"]);
    assert.equal(open.conversationId, null);
    assert.deepEqual(open.messages, []);
    assert.equal(chatReducer(base, { type: "DELETE_FAIL", error: { code: "X" } }).deleteError.code, "X");
  });

  test("upsertConversation moves an existing conversation to the top without duplicating it", () => {
    assert.deepEqual(upsertConversation([conv("a"), conv("b")], conv("b")).map((c) => c.conversationId), ["b", "a"]);
  });
});

describe("composer rules", () => {
  test("canSend: needs text, within the limit, and nothing pending", () => {
    assert.equal(canSend("hello", false), true);
    assert.equal(canSend("   ", false), false);
    assert.equal(canSend("hello", true), false); // no duplicate submissions
    assert.equal(canSend("x".repeat(MAX_MESSAGE_LENGTH), false), true);
    assert.equal(canSend("x".repeat(MAX_MESSAGE_LENGTH + 1), false), false);
  });

  test("Enter sends, Shift+Enter does not, Enter while composing does not", () => {
    assert.equal(enterKeyAction({ key: "Enter" }), "send");
    assert.equal(enterKeyAction({ key: "Enter", shiftKey: true }), null);
    assert.equal(enterKeyAction({ key: "Enter", isComposing: true }), null);
    assert.equal(enterKeyAction({ key: "a" }), null);
  });
});

describe("describeChatError", () => {
  test("covers configuration, rate limit, timeout and network failures", () => {
    assert.equal(describeChatError({ code: "AI_NOT_CONFIGURED" }).action, "none");
    assert.equal(describeChatError({ code: "AI_RATE_LIMITED" }).action, "retry");
    assert.equal(describeChatError({ code: "AI_TIMEOUT" }).action, "retry");
    assert.equal(describeChatError({ code: "TIMEOUT" }).action, "retry");
    assert.equal(describeChatError({ code: "NETWORK_ERROR" }).action, "retry");
  });
  test("ANALYSIS_REQUIRED guides to the analysis; full or missing conversations offer a new one", () => {
    assert.equal(describeChatError({ code: "ANALYSIS_REQUIRED" }).action, "analyze");
    assert.equal(describeChatError({ code: "CONVERSATION_FULL" }).action, "new");
    assert.equal(describeChatError({ code: "CONVERSATION_NOT_FOUND" }).action, "new");
  });
  test("unknown or missing errors fall back to a retry", () => {
    assert.equal(describeChatError({ code: "WHATEVER" }).action, "retry");
    assert.equal(describeChatError(undefined).action, "retry");
  });
});

describe("formatCalculation", () => {
  test("overall aggregate", () => {
    const { title, lines } = formatCalculation({ tool: "aggregate", input: {}, result: { aggregation: "mean", measure: "Units", value: 4.75, usedRecords: 8, skippedMissing: 0 } });
    assert.equal(title, "Average of Units");
    assert.deepEqual(lines, ["4.75 (from 8 rows)"]);
  });
  test("skipped missing values are mentioned", () => {
    const { lines } = formatCalculation({ tool: "aggregate", result: { aggregation: "sum", measure: "Sales", value: 1200.5, usedRecords: 9, skippedMissing: 1 } });
    assert.equal(lines[0], "1,200.5 (from 9 rows, 1 missing skipped)");
  });
  test("grouped aggregate lists the groups and counts the hidden ones", () => {
    const groups = Array.from({ length: 7 }, (_, i) => ({ label: `G${i}`, value: 10 - i, count: 2 }));
    const { title, lines } = formatCalculation({ tool: "aggregate", result: { aggregation: "sum", measure: "Sales", groupBy: "Region", groups, omittedGroups: 1 } });
    assert.equal(title, "Sum of Sales by Region");
    assert.equal(lines.length, 6);
    assert.equal(lines[0], "G0: 10 (2 rows)");
    assert.equal(lines[5], "…and 3 more group(s)");
  });
  test("count_rows, errors and truncated results", () => {
    assert.deepEqual(formatCalculation({ tool: "count_rows", result: { matchingRows: 3, totalRows: 10 } }).lines, ["3 of 10 rows match."]);
    assert.match(formatCalculation({ tool: "aggregate", error: "Unknown column" }).lines[0], /Unknown column/);
    assert.match(formatCalculation({ tool: "aggregate", result: { truncated: true } }).lines[0], /too large/);
  });
});

describe("formatMessageTime", () => {
  test("formats a valid time and returns nothing for an invalid one", () => {
    assert.notEqual(formatMessageTime("2026-12-05T10:00:00.000Z"), "");
    assert.equal(formatMessageTime("nope"), "");
    assert.equal(formatMessageTime(undefined), "");
  });
});
