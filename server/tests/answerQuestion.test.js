import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createDefaultEngine } from "../src/services/analysis/index.js";
import { answerQuestion, MAX_TOOL_CALLS } from "../src/services/ai/answerQuestion.js";
import { createToolbox } from "../src/services/ai/tools/index.js";
import { callsReply, createFakeGeminiClient, finalReply } from "./helpers/fakeGeminiClient.js";
import { loadFixture } from "./helpers/loadFixture.js";

const record = { originalName: "sales_small.csv", fileType: "csv", sheetName: null, rowCount: 12, columnCount: 5 };
const dataset = loadFixture("sales_small.csv");
const analysis = { version: 2, computedAt: new Date("2026-12-01T00:00:00Z"), results: createDefaultEngine().run(dataset) };
const deps = (client, extra = {}) => ({ client, toolbox: createToolbox(), maxContextChars: 24000, timeoutMs: 30000, ...extra });
const ask = (client, question = "Q?", extra) => answerQuestion({ question, record, ...dataset, analysis }, deps(client, extra));

describe("answerQuestion: core (context only)", () => {
  test("one call: the final answer is validated and returned with model and analysis version", async () => {
    const client = createFakeGeminiClient([finalReply({ answer: "Units average 4.75.", groundedFacts: ["Units mean = 4.75 (statistics)"] })]);
    const result = await ask(client, "Average units?");
    assert.equal(result.answer, "Units average 4.75.");
    assert.equal(result.answerable, true);
    assert.deepEqual(result.groundedFacts, ["Units mean = 4.75 (statistics)"]);
    assert.equal(result.limitations, null);
    assert.equal(result.model, "fake-model");
    assert.equal(result.analysisVersion, 2);
    assert.deepEqual(result.calculations, []);
  });

  test("the request carries the rules, the verified numbers and the question in labelled blocks", async () => {
    const client = createFakeGeminiClient([finalReply()]);
    await ask(client, "Average units?");
    const [request] = client.requests;
    assert.match(request.systemInstruction, /untrusted/);
    const prompt = request.contents[0].parts[0].text;
    assert.match(prompt, /<dataset_context>[\s\S]*"mean":4\.75[\s\S]*<\/dataset_context>/);
    assert.match(prompt, /<question>\nAverage units\?\n<\/question>/);
    assert.ok(request.timeoutMs > 0 && request.timeoutMs <= 30000);
  });

  test("an unsupported question comes back as answerable false with the reason", async () => {
    const client = createFakeGeminiClient([finalReply({ answer: "A forecast is not possible.", answerable: false, groundedFacts: [], limitations: "DataLens does not predict." })]);
    const result = await ask(client, "Predict next quarter");
    assert.equal(result.answerable, false);
    assert.equal(result.limitations, "DataLens does not predict.");
  });

  test("plain text, an empty reply or invalid arguments are AI_BAD_RESPONSE", async () => {
    const replies = [
      { content: null, functionCalls: [], text: "free text answer", finishReason: "STOP" },
      callsReply({ name: "final_answer", args: { answer: "", answerable: true, groundedFacts: [] } }),
      callsReply({ name: "final_answer", args: "not an object" }),
    ];
    for (const reply of replies) {
      await assert.rejects(ask(createFakeGeminiClient([reply])), { code: "AI_BAD_RESPONSE", statusCode: 502 });
    }
  });

  test("Gemini errors pass through with their stable codes", async () => {
    const { aiError } = await import("../src/utils/aiErrors.js");
    await assert.rejects(ask(createFakeGeminiClient([aiError("AI_RATE_LIMITED")])), { code: "AI_RATE_LIMITED" });
  });

  test("the whole question has one time budget", async () => {
    let now = 1000;
    const client = createFakeGeminiClient([callsReply({ name: "aggregate", args: { aggregation: "count" } })]);
    const clock = () => now;
    client.generate = async (request) => {
      now += 40000; // the first call "takes" longer than the whole budget
      return callsReply({ name: "aggregate", args: { aggregation: "count" } });
    };
    await assert.rejects(ask(client, "Q?", { clock, timeoutMs: 30000 }), { code: "AI_TIMEOUT", statusCode: 504 });
  });
});

describe("answerQuestion: server-side calculations (tools)", () => {
  test("Gemini asks for a calculation, the SERVER answers it, then Gemini finishes", async () => {
    const client = createFakeGeminiClient([
      callsReply({ name: "aggregate", args: { aggregation: "sum", measure: "Revenue", groupBy: "Region" } }),
      finalReply({ answer: "South has the highest revenue: 10100.", groundedFacts: ["Revenue sum by Region: South = 10100 (aggregate)"] }),
    ]);
    const result = await ask(client, "Revenue by region?");
    assert.equal(client.requests.length, 2);
    assert.equal(result.calculations.length, 1);
    assert.equal(result.calculations[0].tool, "aggregate");
    assert.equal(result.calculations[0].result.groups[0].label, "South");
    assert.equal(result.calculations[0].result.groups[0].value, 10100);

    // the second request contains the model turn and the real result as a function response
    const [modelTurn, toolTurn] = client.requests[1].contents.slice(1);
    assert.equal(modelTurn.role, "model");
    assert.equal(toolTurn.role, "user");
    const response = toolTurn.parts[0].functionResponse;
    assert.equal(response.name, "aggregate");
    assert.equal(response.response.output.groups[3].value, 3600);
    // tools are offered while budget remains
    assert.deepEqual(client.requests[0].allowedFunctionNames, ["final_answer", "aggregate", "count_rows"]);
  });

  test("a mistake in the arguments goes back to Gemini, which can correct it", async () => {
    const client = createFakeGeminiClient([
      callsReply({ name: "aggregate", args: { aggregation: "sum", measure: "Revnue" } }),
      callsReply({ name: "aggregate", args: { aggregation: "sum", measure: "Revenue" } }),
      finalReply({ answer: "Total revenue is 33100." }),
    ]);
    const result = await ask(client);
    assert.match(result.calculations[0].error, /no measure column named "Revnue"/);
    assert.equal(result.calculations[1].result.value, 33100);
    assert.match(client.requests[1].contents[2].parts[0].functionResponse.response.output.error, /Revnue/);
  });

  test("count_rows works through the same loop, and parallel calls are all answered", async () => {
    const client = createFakeGeminiClient([
      callsReply(
        { name: "count_rows", args: { filters: [{ column: "Region", op: "equals", value: "North" }] } },
        { name: "aggregate", args: { aggregation: "mean", measure: "Units" } },
      ),
      finalReply(),
    ]);
    const result = await ask(client);
    assert.deepEqual(result.calculations.map((c) => c.tool), ["count_rows", "aggregate"]);
    assert.equal(result.calculations[0].result.matchingRows, 4);
    assert.equal(client.requests[1].contents[2].parts.length, 2);
  });

  test(`at most ${MAX_TOOL_CALLS} calculations; then only final_answer is offered`, async () => {
    const again = () => callsReply({ name: "aggregate", args: { aggregation: "count" } });
    const client = createFakeGeminiClient([again(), again(), again(), finalReply({ answer: "Done." })]);
    const result = await ask(client);
    assert.equal(result.calculations.length, MAX_TOOL_CALLS);
    assert.deepEqual(client.requests[3].allowedFunctionNames, ["final_answer"]);
    assert.equal(result.answer, "Done.");
  });

  test("a model that keeps calculating after the limit gets AI_BAD_RESPONSE, not an endless loop", async () => {
    const again = () => callsReply({ name: "aggregate", args: { aggregation: "count" } });
    const client = createFakeGeminiClient([again(), again(), again(), again(), again()]);
    await assert.rejects(ask(client), { code: "AI_BAD_RESPONSE" });
    assert.ok(client.requests.length <= MAX_TOOL_CALLS + 1);
  });

  test("final_answer mixed with a calculation is not accepted early", async () => {
    const client = createFakeGeminiClient([
      callsReply({ name: "final_answer", args: { answer: "guess", answerable: true, groundedFacts: [] } }, { name: "aggregate", args: { aggregation: "count" } }),
      finalReply({ answer: "Checked: 12 rows." }),
    ]);
    const result = await ask(client);
    assert.equal(result.answer, "Checked: 12 rows.");
    assert.match(client.requests[1].contents[2].parts[0].functionResponse.response.output.error, /on its own/);
  });
});
