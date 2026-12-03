import { Router } from "express";
import { createGetChart } from "../controllers/chartController.js";

// Chart route, mounted under /api/datasets next to the dataset and analysis routes.
//   GET /:id/charts?type=&x=&y=&agg=&bins=&granularity=&limit=   one chart, calculated on demand
export function createChartRoutes(chartService) {
  const router = Router();
  router.get("/:id/charts", createGetChart(chartService));
  return router;
}
