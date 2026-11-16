import { sendSuccess } from "../utils/response.js";
import { config } from "../config/env.js";

// GET /api/health – lets the frontend (and you) confirm the backend is alive.
export function getHealth(req, res) {
  sendSuccess(res, {
    status: "ok",
    service: "datalens-api",
    environment: config.nodeEnv,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
