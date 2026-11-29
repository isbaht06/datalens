import { Router } from "express";
import { receiveUpload } from "../middleware/uploadMiddleware.js";
import {
  createDeleteDataset,
  createGetDataset,
  createGetDatasetRows,
  createListDatasets,
  createUploadDataset,
} from "../controllers/datasetController.js";

// Dataset routes, mounted under /api/datasets. The dataset service is passed in so tests
// can replace it (decision D31).
//   GET    /                  history, newest first
//   POST   /upload            upload and save a dataset
//   GET    /:id               metadata and column profile
//   GET    /:id/rows          paginated real rows
//   DELETE /:id               delete the dataset and its stored file
export function createDatasetRoutes(datasetService) {
  const router = Router();
  router.get("/", createListDatasets(datasetService));
  router.post("/upload", receiveUpload, createUploadDataset(datasetService));
  router.get("/:id", createGetDataset(datasetService));
  router.get("/:id/rows", createGetDatasetRows(datasetService));
  router.delete("/:id", createDeleteDataset(datasetService));
  return router;
}
