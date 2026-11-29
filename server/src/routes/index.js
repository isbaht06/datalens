import { Router } from "express";
import healthRoutes from "./healthRoutes.js";
import configRoutes from "./configRoutes.js";
import { createAnalysisRoutes } from "./analysisRoutes.js";
import { createDatasetRoutes } from "./datasetRoutes.js";

// All API routes are registered here and mounted under /api in app.js.
export function createApiRoutes({ datasetService, analysisService }) {
  const router = Router();
  router.use("/health", healthRoutes);
  router.use("/config", configRoutes);
  router.use("/datasets", createDatasetRoutes(datasetService));
  router.use("/datasets", createAnalysisRoutes(analysisService));
  return router;
}
