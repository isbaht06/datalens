import { Router } from "express";
import {
  createDeleteReport,
  createDownloadReport,
  createGenerateReport,
  createGetReport,
  createListReports,
  createPreviewReport,
} from "../controllers/reportController.js";

// Report routes (Day 11), mounted under /api.
//   POST /datasets/:id/reports     generate a PDF report from the dataset's newest saved analysis
//   GET  /reports                  report history (?page=&limit=&datasetId=)
//   GET  /reports/:reportId        one report's metadata
//   GET  /reports/:reportId/preview    the PDF, Content-Disposition: inline
//   GET  /reports/:reportId/download   the PDF, Content-Disposition: attachment
//   DELETE /reports/:reportId      delete the record and its PDF (Day 12)
// DELETE is already allowed by the CORS setting of app.js.
export function createReportRoutes(reportService) {
  const router = Router();
  router.post("/datasets/:id/reports", createGenerateReport(reportService));
  router.get("/reports", createListReports(reportService));
  router.get("/reports/:reportId", createGetReport(reportService));
  router.get("/reports/:reportId/preview", createPreviewReport(reportService));
  router.get("/reports/:reportId/download", createDownloadReport(reportService));
  router.delete("/reports/:reportId", createDeleteReport(reportService));
  return router;
}
