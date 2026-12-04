import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { aiError } from "../src/utils/aiErrors.js";
import { createGeminiClient, mapGeminiError } from "../src/services/ai/geminiClient.js";

const quiet = () => {
  const lines = [];
  return { lines, error: (...parts) => lines.push(parts.join(" ")) };
};
const request = { systemInstruction: "s", contents: [], functionDeclarations: [{ name: "final_answer" }], allowedFunctionNames: ["final_answer"] };
const sdkReturning = (impl) => () => ({ models: { generateContent: impl } });
const apiError = (status, message = "boom") => Object.assign(new Error(message), { name: "ApiError", status });

describe("createGeminiClient", () => {
  test("without a key it reports not configured and never builds the SDK", async () => {
    let built = false;
    const client = createGeminiClient({ apiKey: "  ", createSdk: () => ((built = true), {}) });
    assert.equal(client.isConfigured, false);
    await assert.rejects(client.generate(request), { code: "AI_NOT_CONFIGURED", statusCode: 503 });
    assert.equal(built, false);
  });

  test("sends model, instruction and forced function calling; returns a plain result", async () => {
    let sent;
    const client = createGeminiClient({
      apiKey: "k",
      model: "m-1",
      createSdk: sdkReturning(async (args) => {
        sent = args;
        return {
          candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: "hm" }, { functionCall: { name: "final_answer", args: { a: 1 } } }] } }],
          functionCalls: [{ name: "final_answer", args: { a: 1 }, id: "c1" }],
        };
      }),
    });
    const result = await client.generate(request);
    assert.equal(sent.model, "m-1");
    assert.equal(sent.config.systemInstruction, "s");
    assert.equal(sent.config.toolConfig.functionCallingConfig.mode, "ANY");
    assert.deepEqual(sent.config.toolConfig.functionCallingConfig.allowedFunctionNames, ["final_answer"]);
    assert.deepEqual(result.functionCalls, [{ name: "final_answer", args: { a: 1 }, id: "c1" }]);
    assert.equal(result.text, "hm");
    assert.equal(result.content.role, "model");
  });

  test("maps failures to stable codes and never leaks the SDK message", async () => {
    const cases = [
      [apiError(429, "RESOURCE_EXHAUSTED secret-detail"), "AI_RATE_LIMITED", 429],
      [apiError(503, "overloaded secret-detail"), "AI_UNAVAILABLE", 502],
      [apiError(401, "API key not valid secret-detail"), "AI_UNAVAILABLE", 502],
      [apiError(404, "model not found secret-detail"), "AI_UNAVAILABLE", 502],
      [new TypeError("fetch failed secret-detail"), "AI_UNAVAILABLE", 502],
      [Object.assign(new Error("aborted"), { name: "AbortError" }), "AI_TIMEOUT", 504],
    ];
    for (const [failure, code, status] of cases) {
      const logger = quiet();
      const client = createGeminiClient({ apiKey: "k", logger, createSdk: sdkReturning(async () => { throw failure; }) });
      await assert.rejects(client.generate(request), (error) => {
        assert.equal(error.code, code);
        assert.equal(error.statusCode, status);
        assert.ok(!error.message.includes("secret-detail"));
        return true;
      });
    }
  });

  test("logs status and message for unexpected failures, never the key", async () => {
    const logger = quiet();
    const client = createGeminiClient({ apiKey: "SECRET-KEY", logger, createSdk: sdkReturning(async () => { throw apiError(404, "model not found"); }) });
    await assert.rejects(client.generate(request));
    assert.match(logger.lines[0], /status 404/);
    assert.ok(!logger.lines[0].includes("SECRET-KEY"));
  });

  test("stops waiting after the timeout even if the SDK ignores the abort signal", async () => {
    const client = createGeminiClient({ apiKey: "k", createSdk: sdkReturning(() => new Promise(() => {})) });
    const started = Date.now();
    await assert.rejects(client.generate({ ...request, timeoutMs: 40 }), { code: "AI_TIMEOUT", statusCode: 504 });
    assert.ok(Date.now() - started < 1000);
  });

  test("blocked prompts and safety stops are AI_BAD_RESPONSE", async () => {
    for (const response of [{ promptFeedback: { blockReason: "SAFETY" }, candidates: [] }, { candidates: [{ finishReason: "SAFETY" }] }]) {
      const client = createGeminiClient({ apiKey: "k", createSdk: sdkReturning(async () => response) });
      await assert.rejects(client.generate(request), { code: "AI_BAD_RESPONSE" });
    }
  });

  test("an empty reply gives no function calls (the caller rejects it)", async () => {
    const client = createGeminiClient({ apiKey: "k", createSdk: sdkReturning(async () => ({ candidates: [{ finishReason: "STOP" }] })) });
    const result = await client.generate(request);
    assert.deepEqual(result.functionCalls, []);
    assert.equal(result.content, null);
  });
});

describe("mapGeminiError", () => {
  test("keeps an AppError unchanged and maps a plain Error", () => {
    const own = aiError("AI_TIMEOUT");
    assert.equal(mapGeminiError(own, quiet()), own);
    assert.equal(mapGeminiError(new Error("x"), quiet()).code, "AI_UNAVAILABLE");
  });
});
