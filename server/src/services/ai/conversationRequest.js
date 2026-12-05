import { conversationError } from "../../utils/conversationErrors.js";

const ID_PATTERN = /^[a-f0-9]{24}$/; // an ObjectId in text form

/** Rejects a malformed conversation id (400). Used by the URL routes. */
export function requireConversationId(id) {
  if (typeof id !== "string" || !ID_PATTERN.test(id)) throw conversationError("INVALID_CONVERSATION_ID");
  return id;
}

/**
 * Reads the optional `conversationId` of POST /chat. Missing or null means "start a new
 * conversation". @returns {string|null} @throws INVALID_CONVERSATION_ID (400)
 */
export function parseConversationId(body) {
  const value = body !== null && typeof body === "object" ? body.conversationId : undefined;
  if (value === undefined || value === null) return null;
  return requireConversationId(value);
}
