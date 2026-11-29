import { Router } from "express";
import {
  createAnalyzeDataset,
  createGetAnalysis,
} from "../controllers/analysisController.js";

// Analysis routes, mounted under /api/datasets next to the dataset routes.
//   POST /:id/analyze    run the analysis, store a new version
//   GET  /:id/analysis   the newest stored analysis
export function createAnalysisRoutes(analysisService) {
  const router = Router();
  router.post("/:id/analyze", createAnalyzeDataset(analysisService));
  router.get("/:id/analysis", createGetAnalysis(analysisService));
  return router;
}
