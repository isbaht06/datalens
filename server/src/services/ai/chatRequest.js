import { aiError } from "../../utils/aiErrors.js";

// Validates the body of POST /api/datasets/:id/chat: { "message": "..." }.
// The message is trimmed; control characters (except new lines and tabs) are removed.

export const MAX_QUESTION_LENGTH = 1000;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** @returns {string} the cleaned question. @throws INVALID_CHAT_MESSAGE (400) */
export function parseChatBody(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw aiError("INVALID_CHAT_MESSAGE", { detail: 'Send a JSON body like {"message": "your question"}.' });
  }
  if (typeof body.message !== "string") {
    throw aiError("INVALID_CHAT_MESSAGE", { detail: '"message" must be text.' });
  }
  const question = body.message.replace(CONTROL_CHARACTERS, "").trim();
  if (question === "") {
    throw aiError("INVALID_CHAT_MESSAGE", { detail: "The message is empty." });
  }
  if (question.length > MAX_QUESTION_LENGTH) {
    throw aiError("INVALID_CHAT_MESSAGE", {
      detail: `The message can have at most ${MAX_QUESTION_LENGTH} characters.`,
    });
  }
  return question;
}
