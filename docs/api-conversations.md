# DataLens API - AI chat and conversations (Days 9-10)

All responses use the standard envelope: `{ "success": true, "data": ... }` or
`{ "success": false, "error": { "code", "message" } }`. `:id` is the dataset id, `:conversationId` a conversation id (24 hex characters).

## POST /api/datasets/:id/chat
Body: `{ "message": "text, 1-1000 characters", "conversationId": "optional" }`.
Without `conversationId` a NEW conversation is created by this question. Status 200.

```json
{
  "datasetId": "...", "question": "...", "answer": "...", "answerable": true,
  "groundedFacts": ["..."], "limitations": null, "calculations": [], "model": "...", "analysisVersion": 1,
  "createdAt": "ISO time",
  "conversationId": "...",
  "conversation": { "conversationId", "datasetId", "title", "messageCount", "createdAt", "lastMessageAt" },
  "userMessage": { "messageId", "role": "user", "content", "createdAt" },
  "assistantMessage": { "messageId", "role": "assistant", "content", "createdAt", "answerable",
                        "groundedFacts", "limitations", "calculations", "model", "analysisVersion" }
}
```
The question and the answer are saved together, only after Gemini answered. Any error stores nothing.
Check order: INVALID_CHAT_MESSAGE 400, INVALID_CONVERSATION_ID 400, INVALID_DATASET_ID 400, AI_NOT_CONFIGURED 503,
DATABASE_UNAVAILABLE 503, DATASET_NOT_FOUND 404, CONVERSATION_NOT_FOUND 404, CONVERSATION_FULL 409 (100 messages),
CONVERSATION_LIMIT_REACHED 409 (50 conversations per dataset), ANALYSIS_REQUIRED 409, stored file errors,
AI_RATE_LIMITED 429, AI_TIMEOUT 504, AI_UNAVAILABLE 502, AI_BAD_RESPONSE 502.

## GET /api/datasets/:id/conversations
`{ datasetId, conversations: [conversation summary...], total }`, most recently active first, no messages. Empty list when none.

## GET /api/datasets/:id/conversations/:conversationId
`{ datasetId, conversation, messages: [userMessage, assistantMessage, ...] }`, oldest first.
Errors: INVALID_DATASET_ID / INVALID_CONVERSATION_ID 400, DATABASE_UNAVAILABLE 503, DATASET_NOT_FOUND 404,
CONVERSATION_NOT_FOUND 404 (also when the conversation belongs to another dataset).

## DELETE /api/datasets/:id/conversations/:conversationId
`{ conversationId, deleted: true }`. Messages are removed first, then the conversation, so a failed delete can be repeated.

## DELETE /api/datasets/:id (extended)
Unchanged response. Chat history of the dataset is now deleted too (after the stored file, before the dataset record).

## Limits
Message 1000 characters; conversation 100 messages (50 questions); 50 conversations per dataset; the last 6 messages
(600 characters each) are given to Gemini for follow-up questions. A conversation is created by its first successful answer.
