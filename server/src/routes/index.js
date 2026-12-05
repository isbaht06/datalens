import { Router } from "express";
import healthRoutes from "./healthRoutes.js";
import configRoutes from "./configRoutes.js";
import { createAnalysisRoutes } from "./analysisRoutes.js";
import { createChartRoutes } from "./chartRoutes.js";
import { createChatRoutes } from "./chatRoutes.js";
import { createDatasetRoutes } from "./datasetRoutes.js";

// All API routes are registered here and mounted under /api in app.js.
export function createApiRoutes({ datasetService, analysisService, chartService, chatService, conversationService }) {
  const router = Router();
  router.use("/health", healthRoutes);
  router.use("/config", configRoutes);
  router.use("/datasets", createDatasetRoutes(datasetService));
  router.use("/datasets", createAnalysisRoutes(analysisService));
  router.use("/datasets", createChartRoutes(chartService));
  router.use("/datasets", createChatRoutes(chatService, conversationService));
  return router;
}
