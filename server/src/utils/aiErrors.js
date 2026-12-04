import { AppError } from "./AppError.js";

// Errors for the AI assistant endpoint (Day 9), in the same style as datasetErrors.js.
// Usage:  throw aiError("AI_TIMEOUT");
// Dataset-level problems (bad id, unknown dataset, database down, stored file problems)
// reuse the codes in datasetErrors.js and fileStorage.js.
//
// Messages are friendly and generic ON PURPOSE: raw Gemini errors can contain details we must
// not show to the browser. The technical detail is logged on the server instead.

const DEFINITIONS = {
  INVALID_CHAT_MESSAGE: {
    status: 400,
    // `detail` says which rule failed, e.g. "The message is too long."
    message: ({ detail = "Send a question as text." } = {}) => `Invalid message. ${detail}`,
  },
  AI_NOT_CONFIGURED: {
    status: 503,
    message: () => "The AI assistant is not set up on the server (no Gemini API key). Ask the administrator to configure it.",
  },
  ANALYSIS_REQUIRED: {
    status: 409,
    message: () => "Analyze this dataset first, then ask your question. The assistant answers from the saved analysis.",
  },
  AI_RATE_LIMITED: {
    status: 429,
    message: () => "The AI service is busy or its quota is used up. Please wait a minute and try again.",
  },
  AI_TIMEOUT: {
    status: 504,
    message: () => "The AI service took too long to answer. Please try again, or ask a simpler question.",
  },
  AI_UNAVAILABLE: {
    status: 502,
    message: () => "The AI service is not available right now. Please try again in a moment.",
  },
  AI_BAD_RESPONSE: {
    status: 502,
    message: () => "The AI service did not return a usable answer. Please try rephrasing your question.",
  },
};

export const AI_ERROR_CODES = Object.freeze(Object.keys(DEFINITIONS));

/** Builds an AppError for a known AI error code. `params` fills in the message. */
export function aiError(code, params = {}) {
  const definition = DEFINITIONS[code];
  if (!definition) throw new Error(`Unknown AI error code: ${code}`);
  return new AppError(definition.status, code, definition.message(params));
}
