import { sendSuccess } from "../utils/response.js";

// Analysis handlers (module named after the UML control class AnalysisController, D7).
// Built by factories so the analysis service can be replaced in tests (D31).

// POST /api/datasets/:id/analyze   runs the analysis and returns the new version (201)
export function createAnalyzeDataset(analysisService) {
  return async function analyzeDataset(req, res) {
    sendSuccess(res, await analysisService.analyzeDataset(req.params.id), 201);
  };
}

// GET /api/datasets/:id/analysis   the newest stored analysis (404 if none yet)
export function createGetAnalysis(analysisService) {
  return async function getAnalysis(req, res) {
    sendSuccess(res, await analysisService.getLatestAnalysis(req.params.id));
  };
}
