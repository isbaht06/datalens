import { Router } from "express";
import healthRoutes from "./healthRoutes.js";
import configRoutes from "./configRoutes.js";
import datasetRoutes from "./datasetRoutes.js";

// All API routes are registered here and mounted under /api in app.js.
const router = Router();
router.use("/health", healthRoutes);
router.use("/config", configRoutes);
router.use("/datasets", datasetRoutes);

export default router;
