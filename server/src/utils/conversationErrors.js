import { AppError } from "./AppError.js";

// Errors for the conversation endpoints (Day 10), same style as aiErrors.js.
// Dataset-level problems reuse datasetErrors.js; AI problems reuse aiErrors.js.
export const MAX_MESSAGES_PER_CONVERSATION = 100; // 50 questions and 50 answers
export const MAX_CONVERSATIONS_PER_DATASET = 50;

const DEFINITIONS = {
  INVALID_CONVERSATION_ID: { status: 400, message: () => "The conversation id is not valid." },
  CONVERSATION_NOT_FOUND: {
    status: 404,
    message: () => "No conversation was found for this dataset. It may have been deleted.",
  },
  CONVERSATION_FULL: {
    status: 409,
    message: () =>
      `This conversation has reached its limit of ${MAX_MESSAGES_PER_CONVERSATION} messages. Start a new conversation to continue.`,
  },
  CONVERSATION_LIMIT_REACHED: {
    status: 409,
    message: () =>
      `This dataset already has ${MAX_CONVERSATIONS_PER_DATASET} conversations. Delete one before starting a new conversation.`,
  },
};

export const CONVERSATION_ERROR_CODES = Object.freeze(Object.keys(DEFINITIONS));

export function conversationError(code) {
  const definition = DEFINITIONS[code];
  if (!definition) throw new Error(`Unknown conversation error code: ${code}`);
  return new AppError(definition.status, code, definition.message());
}
