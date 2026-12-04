import { GoogleGenAI } from "@google/genai";
import { config } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";
import { aiError } from "../../utils/aiErrors.js";

// The ONLY file that talks to the Gemini SDK (Day 9). It adds three things around the SDK:
//   1. a timeout that really stops waiting,
//   2. friendly, stable error codes (the raw SDK error is only logged, never sent to the browser),
//   3. a small plain result, so the rest of the code (and the tests) never touch SDK types.
// The API key is read from the server environment only. The SDK object is created on first use,
// so the server starts, and every other feature works, even when no key is configured.

const MAX_OUTPUT_TOKENS = 4096;
const TEMPERATURE = 0.2; // low: we want faithful explanations, not creativity
// Finish reasons that mean "the model refused or was cut off by a safety filter".
const BLOCKED_REASONS = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY"]);

/** Turns any SDK/network failure into an AppError. Technical detail is logged, not returned. */
export function mapGeminiError(error, logger = console) {
  if (error instanceof AppError) return error;

  const status = Number(error?.status ?? error?.code);
  const message = String(error?.message ?? error ?? "");
  if (error?.name === "AbortError" || error?.name === "TimeoutError") return aiError("AI_TIMEOUT");
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(message)) return aiError("AI_RATE_LIMITED");

  // Status and a short message only: never the prompt, the dataset or the key.
  logger.error(`Gemini request failed (status ${Number.isFinite(status) ? status : "none"}, ${error?.name ?? "Error"}): ${message.slice(0, 300)}`);
  return aiError("AI_UNAVAILABLE");
}

export function createGeminiClient({
  apiKey = config.geminiApiKey,
  model = config.geminiModel,
  timeoutMs = config.geminiTimeoutMs,
  createSdk = (key) => new GoogleGenAI({ apiKey: key }),
  logger = console,
} = {}) {
  const key = String(apiKey ?? "").trim();
  let sdk = null;

  return {
    model,
    isConfigured: key !== "",

    /**
     * One request to Gemini.
     * @param {object} request
     * @param {string} request.systemInstruction
     * @param {object[]} request.contents  conversation so far (user / model turns)
     * @param {object[]} request.functionDeclarations  tools Gemini may call
     * @param {string[]} request.allowedFunctionNames  the model MUST call one of these
     * @param {number} [request.timeoutMs]  overrides the default for this call
     * @returns {Promise<{content: object|null, functionCalls: Array<{name: string, args: object, id?: string}>, text: string, finishReason: string|null}>}
     */
    async generate({ systemInstruction, contents, functionDeclarations, allowedFunctionNames, timeoutMs: callTimeoutMs }) {
      if (!key) throw aiError("AI_NOT_CONFIGURED");
      const limit = Math.max(1, Math.floor(callTimeoutMs ?? timeoutMs));
      const controller = new AbortController();
      let timer;

      try {
        sdk ??= createSdk(key);
        const call = sdk.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction,
            temperature: TEMPERATURE,
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            abortSignal: controller.signal,
            tools: [{ functionDeclarations }],
            // The model must answer through one of our functions (tools, or final_answer).
            toolConfig: { functionCallingConfig: { mode: "ANY", allowedFunctionNames } },
          },
        });
        // Also race a timer: if the SDK ignored the abort signal we still stop waiting.
        const deadline = new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(aiError("AI_TIMEOUT"));
          }, limit);
        });
        call.catch(() => {}); // a late failure after the timeout must not become an unhandled rejection
        const response = await Promise.race([call, deadline]);

        const candidate = response?.candidates?.[0];
        const finishReason = candidate?.finishReason ?? null;
        if (response?.promptFeedback?.blockReason || BLOCKED_REASONS.has(finishReason)) {
          throw aiError("AI_BAD_RESPONSE");
        }
        return {
          content: candidate?.content ?? null,
          functionCalls: (response?.functionCalls ?? []).map((callItem) => ({
            name: callItem.name,
            args: callItem.args ?? {},
            id: callItem.id,
          })),
          // Read text from the parts ourselves: the SDK's `.text` getter prints a warning whenever
          // the reply also contains a function call.
          text: (candidate?.content?.parts ?? [])
            .filter((part) => typeof part.text === "string" && !part.thought)
            .map((part) => part.text)
            .join(""),
          finishReason,
        };
      } catch (error) {
        throw mapGeminiError(error, logger);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
