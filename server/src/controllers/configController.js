import { sendSuccess } from '../utils/response.js';
import { config } from '../config/env.js';

// GET /api/config – only public, non-secret settings the UI needs to display.
export function getPublicConfig(req, res) {
  sendSuccess(res, {
    maxUploadMb: config.maxUploadMb,
    allowedExtensions: config.allowedExtensions,
  });
}