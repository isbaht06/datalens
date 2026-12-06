import { Router } from "express";
import { createGetActivity } from "../controllers/activityController.js";

// Dashboard activity (Day 12), mounted under /api/activity.
//   GET /api/activity?limit=   the most recent real events, newest first
export function createActivityRoutes(activityService) {
  const router = Router();
  router.get("/", createGetActivity(activityService));
  return router;
}
