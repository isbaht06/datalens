import { aiError } from "../../utils/aiErrors.js";
import { parseFinalAnswer } from "./answerParser.js";
import { buildContext } from "./contextBuilder.js";
import { FINAL_ANSWER_DECLARATION, FINAL_ANSWER_TOOL, SYSTEM_INSTRUCTION, buildUserPrompt } from "./promptBuilder.js";

// One question, answered from the REAL dataset (PRD FR-07 and FR-08). No database access here:
// chatService.js loads the dataset and the saved analysis, this module does the AI part, and the
// real-key smoke script (scripts/smokeGemini.js) calls it directly.
//
// Flow:
//   1. build the bounded, verified context (contextBuilder),
//   2. ask Gemini; it must answer through a function call:
//        aggregate / count_rows  -> the SERVER calculates and the result goes back to Gemini
//        final_answer            -> the structured answer, validated before it is returned,
//   3. at most MAX_TOOL_CALLS calculations per question, then final_answer is forced.

export const MAX_TOOL_CALLS = 3;
const MAX_ROUNDS = MAX_TOOL_CALLS + 1; // the last round can only call final_answer
const MAX_RECORDED_JSON = 2000; // size cap for one recorded tool input/result

// Keeps what the API returns small: oversize values are replaced by a marker.
const bounded = (value) => {
  const text = JSON.stringify(value) ?? "null";
  return text.length <= MAX_RECORDED_JSON ? JSON.parse(text) : { truncated: true };
};

/**
 * @param {object} input
 * @param {string} input.question  already validated (parseChatBody)
 * @param {object} input.record  dataset metadata (originalName, fileType, sheetName, rowCount, columnCount)
 * @param {{role: string, content: string}[]} [input.history]  earlier messages of the conversation (Day 10)
 * @param {Array} input.columns  resolved columns
 * @param {Array[]} input.rows  full parsed rows
 * @param {{version: number, computedAt: any, results: object}} input.analysis  newest saved analysis
 * @param {object} deps
 * @param {object} deps.client  the Gemini client (geminiClient.js; a fake in tests)
 * @param {object} deps.toolbox  createToolbox()
 * @param {number} deps.maxContextChars
 * @param {number} deps.timeoutMs  total time allowed for the whole question
 * @param {() => number} [deps.clock]
 * @returns {Promise<{question, answer, answerable, groundedFacts, limitations, calculations, model, analysisVersion}>}
 */
export async function answerQuestion(
  { question, record, columns, rows, analysis, history = [] },
  { client, toolbox, maxContextChars, timeoutMs, clock = () => Date.now() },
) {
  const { text: contextText } = buildContext({ record, columns, rows, analysis }, maxContextChars);
  const contents = [{ role: "user", parts: [{ text: buildUserPrompt(question, contextText, history) }] }];

  const deadline = clock() + timeoutMs;
  const calculations = [];
  let toolCallsLeft = MAX_TOOL_CALLS;

  for (let round = 1; round <= MAX_ROUNDS; round += 1) {
    const mayCalculate = toolCallsLeft > 0 && round < MAX_ROUNDS;
    const declarations = mayCalculate ? [FINAL_ANSWER_DECLARATION, ...toolbox.declarations] : [FINAL_ANSWER_DECLARATION];

    const remaining = deadline - clock();
    if (remaining <= 0) throw aiError("AI_TIMEOUT");

    const reply = await client.generate({
      systemInstruction: SYSTEM_INSTRUCTION,
      contents,
      functionDeclarations: declarations,
      allowedFunctionNames: declarations.map((declaration) => declaration.name),
      timeoutMs: remaining,
    });

    const calls = reply.functionCalls ?? [];
    if (calls.length === 0) throw aiError("AI_BAD_RESPONSE"); // plain text is not accepted

    // final_answer on its own: validate and return.
    if (calls.length === 1 && calls[0].name === FINAL_ANSWER_TOOL) {
      return {
        question,
        ...parseFinalAnswer(calls[0].args),
        calculations,
        model: client.model,
        analysisVersion: analysis.version,
      };
    }

    // Otherwise run the requested calculations and send the results back.
    contents.push(reply.content ?? { role: "model", parts: calls.map((call) => ({ functionCall: { name: call.name, args: call.args } })) });
    const responseParts = [];
    for (const call of calls) {
      let output;
      if (call.name === FINAL_ANSWER_TOOL) {
        output = { error: "Call final_answer on its own, after you have the calculation results." };
      } else if (toolCallsLeft <= 0) {
        output = { error: "The calculation limit for this question was reached. Call final_answer now." };
      } else {
        toolCallsLeft -= 1;
        const outcome = toolbox.run(call.name, call.args, { columns, rows });
        output = outcome.ok ? outcome.result : { error: outcome.error };
        calculations.push({
          tool: call.name,
          input: bounded(call.args),
          ...(outcome.ok ? { result: bounded(outcome.result) } : { error: outcome.error }),
        });
      }
      responseParts.push({ functionResponse: { name: call.name, ...(call.id ? { id: call.id } : {}), response: { output } } });
    }
    contents.push({ role: "user", parts: responseParts });
  }

  throw aiError("AI_BAD_RESPONSE"); // Gemini never delivered a final answer
}
