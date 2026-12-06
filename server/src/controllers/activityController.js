import { sendSuccess } from "../utils/response.js";
import { parseActivityLimit } from "../services/activityService.js";

// GET /api/activity?limit=   (default 10, at most 50)
export const createGetActivity = (service) => async (req, res) =>
  sendSuccess(res, await service.getRecentActivity({ limit: parseActivityLimit(req.query?.limit) }));
