import { Router } from "express";
import { receiveUpload } from "../middleware/uploadMiddleware.js";
import { createUploadDataset } from "../controllers/datasetController.js";

// Dataset routes. The dataset service is passed in so tests can replace it (D31).
export function createDatasetRoutes(datasetService) {
  const router = Router();
  router.post("/upload", receiveUpload, createUploadDataset(datasetService));
  return router;
}
