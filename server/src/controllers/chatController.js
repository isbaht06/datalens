import { sendSuccess } from "../utils/response.js";

// Chat handler (module named after the UML control class AIController, D7). Built by a factory so
// the chat service can be replaced in tests (D31).

// POST /api/datasets/:id/chat   body { message, conversationId? }   one grounded answer, saved (Day 10)
export function createAskQuestion(chatService) {
  return async function askQuestion(req, res) {
    sendSuccess(res, await chatService.answerQuestion(req.params.id, req.body));
  };
}
