import { Router } from "express";
import { receiveUpload } from "../middleware/uploadMiddleware.js";
import { uploadDataset } from "../controllers/datasetController.js";

const router = Router();
router.post("/upload", receiveUpload, uploadDataset);

export default router;
