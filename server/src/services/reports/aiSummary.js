import { config } from "../../config/env.js";
import { aiError } from "../../utils/aiErrors.js";
import { answerQuestion } from "../ai/answerQuestion.js";
import { createGeminiClient } from "../ai/geminiClient.js";
import { createToolbox } from "../ai/tools/index.js";

// The optional AI Summary of a report (Day 11). It reuses the Day 9 assistant unchanged: the same
// bounded, verified context built from the saved analysis, the same rules (no own arithmetic, no
// predictions, untrusted data) and the same answer validation. Only the QUESTION is fixed here.
// The client and toolbox can be replaced, so tests run without the internet.

export const SUMMARY_QUESTION =
  "Write a short summary of this dataset for a report: what it contains, the main data-quality issues (missing values, duplicate rows), and the most notable patterns, trends, correlations or outliers. Use only the facts in the analysis.";

export function createAiSummarizer({
  client = createGeminiClient(),
  toolbox = createToolbox(),
  maxContextChars = config.aiMaxContextChars,
  timeoutMs = config.geminiTimeoutMs,
  clock = () => Date.now(),
} = {}) {
  return {
    isConfigured: client.isConfigured,

    /**
     * @returns {Promise<{answer: string, groundedFacts: string[], limitations: string|null, model: string}>}
     * @throws {AppError} AI_* codes (rate limit, timeout, unavailable, unusable answer)
     */
    async summarize({ record, columns, rows, analysis }) {
      const reply = await answerQuestion(
        { question: SUMMARY_QUESTION, record, columns, rows, analysis },
        { client, toolbox, maxContextChars, timeoutMs, clock },
      );
      // "I cannot answer" is not a summary: refuse instead of printing it in the report.
      if (!reply.answerable) throw aiError("AI_BAD_RESPONSE");
      return { answer: reply.answer, groundedFacts: reply.groundedFacts, limitations: reply.limitations ?? null, model: reply.model };
    },
  };
}
