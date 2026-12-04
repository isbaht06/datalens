import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { MAX_QUESTION_LENGTH, parseChatBody } from "../src/services/ai/chatRequest.js";

const code = (body) => {
  try {
    parseChatBody(body);
  } catch (error) {
    return error.code;
  }
  return null;
};

describe("parseChatBody", () => {
  test("trims the message and removes control characters", () => {
    assert.equal(parseChatBody({ message: "  How many rows?\u0000 " }), "How many rows?");
    assert.equal(parseChatBody({ message: "a\nb\tc" }), "a\nb\tc");
  });
  test("accepts exactly the maximum length and rejects one more", () => {
    assert.equal(parseChatBody({ message: "x".repeat(MAX_QUESTION_LENGTH) }).length, MAX_QUESTION_LENGTH);
    assert.equal(code({ message: "x".repeat(MAX_QUESTION_LENGTH + 1) }), "INVALID_CHAT_MESSAGE");
  });
  test("rejects a missing body, non-text and blank messages", () => {
    for (const body of [undefined, null, [], "hi", {}, { message: 5 }, { message: "   " }, { message: "\u0001" }]) {
      assert.equal(code(body), "INVALID_CHAT_MESSAGE");
    }
  });
});
