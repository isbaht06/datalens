import { sendSuccess } from "../utils/response.js";

// Conversation handlers (Day 10), built by factories so the service can be replaced in tests (D31).

// GET /api/datasets/:id/conversations
export const createListConversations = (service) => async (req, res) =>
  sendSuccess(res, await service.listConversations(req.params.id));

// GET /api/datasets/:id/conversations/:conversationId
export const createGetConversation = (service) => async (req, res) =>
  sendSuccess(res, await service.getConversation(req.params.id, req.params.conversationId));

// DELETE /api/datasets/:id/conversations/:conversationId
export const createDeleteConversation = (service) => async (req, res) =>
  sendSuccess(res, await service.deleteConversation(req.params.id, req.params.conversationId));
