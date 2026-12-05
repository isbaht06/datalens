import { Router } from "express";
import { createAskQuestion } from "../controllers/chatController.js";
import {
  createDeleteConversation,
  createGetConversation,
  createListConversations,
} from "../controllers/conversationController.js";

// AI assistant routes, mounted under /api/datasets next to the dataset routes.
//   POST   /:id/chat                              ask a question; body { message, conversationId? }
//   GET    /:id/conversations                     the dataset's saved conversations
//   GET    /:id/conversations/:conversationId     one conversation with its messages
//   DELETE /:id/conversations/:conversationId     delete a conversation and its messages
export function createChatRoutes(chatService, conversationService) {
  const router = Router();
  router.post("/:id/chat", createAskQuestion(chatService));
  router.get("/:id/conversations", createListConversations(conversationService));
  router.get("/:id/conversations/:conversationId", createGetConversation(conversationService));
  router.delete("/:id/conversations/:conversationId", createDeleteConversation(conversationService));
  return router;
}
