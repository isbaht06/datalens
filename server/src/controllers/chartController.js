import { sendSuccess } from "../utils/response.js";

// Chart handler (part of the UML control class AnalysisController, which "generates charts").
// Built by a factory so the chart service can be replaced in tests (D31).

// GET /api/datasets/:id/charts?type=&x=&y=&agg=&bins=&granularity=&limit=
export function createGetChart(chartService) {
  return async function getChart(req, res) {
    sendSuccess(res, await chartService.buildChart(req.params.id, req.query));
  };
}
