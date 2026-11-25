import { sendSuccess } from "../utils/response.js";
import { config } from "../config/env.js";
import { getDatabaseState } from "../config/database.js";

// GET /api/health – lets the frontend (and you) confirm the backend is alive.
// `status` means "the API process is running". `database` reports MongoDB separately.
export function getHealth(req, res) {
  sendSuccess(res, {
    status: "ok",
    service: "datalens-api",
    environment: config.nodeEnv,
    database: getDatabaseState(),
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
