import { Router } from "express";
import { createAskQuestion } from "../controllers/chatController.js";

// AI assistant routes, mounted under /api/datasets next to the dataset routes.
//   POST /:id/chat   ask one question about the dataset (grounded in its saved analysis)
// GET /:id/chat (history) arrives with chat persistence on Day 10.
export function createChatRoutes(chatService) {
  const router = Router();
  router.post("/:id/chat", createAskQuestion(chatService));
  return router;
}
