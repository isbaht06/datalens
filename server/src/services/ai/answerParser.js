import { aiError } from "../../utils/aiErrors.js";

// Validates the arguments of Gemini's final_answer call before anything reaches the browser.
// Anything malformed is AI_BAD_RESPONSE (502); we never return half-checked model output.

export const MAX_ANSWER_CHARS = 4000;
export const MAX_FACTS = 8;
export const MAX_FACT_CHARS = 300;
export const MAX_LIMITATION_CHARS = 500;

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * @param {unknown} args  the function-call arguments from Gemini
 * @returns {{answer: string, answerable: boolean, groundedFacts: string[], limitations: string|null}}
 */
export function parseFinalAnswer(args) {
  if (args === null || typeof args !== "object" || Array.isArray(args)) throw aiError("AI_BAD_RESPONSE");

  const answer = typeof args.answer === "string" ? args.answer.trim() : "";
  if (answer === "" || typeof args.answerable !== "boolean") throw aiError("AI_BAD_RESPONSE");
  if (!Array.isArray(args.groundedFacts) || args.groundedFacts.some((fact) => typeof fact !== "string")) {
    throw aiError("AI_BAD_RESPONSE");
  }

  const groundedFacts = args.groundedFacts
    .map((fact) => fact.trim())
    .filter((fact) => fact !== "")
    .slice(0, MAX_FACTS)
    .map((fact) => clip(fact, MAX_FACT_CHARS));

  const limitationText = typeof args.limitations === "string" ? args.limitations.trim() : "";
  return {
    answer: clip(answer, MAX_ANSWER_CHARS),
    answerable: args.answerable,
    groundedFacts,
    limitations: limitationText === "" ? null : clip(limitationText, MAX_LIMITATION_CHARS),
  };
}
