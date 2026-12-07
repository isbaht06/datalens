import { sendSuccess } from "../utils/response.js";
import { LIST_PAGINATION, parsePagination } from "../utils/pagination.js";
import { datasetError } from "../utils/datasetErrors.js";

// Report handlers (module named after the UML control class ReportController, D7).
// Built by factories so the report service can be replaced in tests (D31).

// POST /api/datasets/:id/reports   body { title?, sections, charts? }   -> 201 with the report
export const createGenerateReport = (service) => async (req, res) =>
  sendSuccess(res, await service.generateReport(req.params.id, req.body), 201);

// GET /api/reports?page=&limit=&datasetId=   the report history, newest first
export const createListReports = (service) => async (req, res) => {
  const paging = parsePagination(req.query, LIST_PAGINATION);
  // A repeated datasetId (?datasetId=a&datasetId=b arrives as an array) used to be ignored silently, which
  // listed EVERY report. It is rejected instead (Day 13), like every other malformed query value (D38).
  const rawDatasetId = req.query.datasetId;
  if (rawDatasetId !== undefined && typeof rawDatasetId !== "string") throw datasetError("INVALID_DATASET_ID");
  const datasetId = rawDatasetId === undefined || rawDatasetId === "" ? null : rawDatasetId;
  sendSuccess(res, await service.listReports({ ...paging, datasetId }));
};

// GET /api/reports/:reportId   one report's metadata
export const createGetReport = (service) => async (req, res) =>
  sendSuccess(res, await service.getReport(req.params.reportId));

// Sends the PDF bytes. `disposition` is "inline" (shown in the page) or "attachment" (saved).
// The file name is built from letters, digits and dashes only, so it is safe in a header.
const createSendPdf = (service, disposition) => async (req, res) => {
  const { buffer, fileName } = await service.readReportPdf(req.params.reportId);
  res.status(200);
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `${disposition}; filename="${fileName}"`,
    "Content-Length": String(buffer.length),
    "Cache-Control": "private, no-store",
  });
  res.end(buffer);
};

// GET /api/reports/:reportId/preview    the PDF for viewing
export const createPreviewReport = (service) => createSendPdf(service, "inline");
// GET /api/reports/:reportId/download   the PDF as a download
export const createDownloadReport = (service) => createSendPdf(service, "attachment");

// DELETE /api/reports/:reportId   removes the report record and its stored PDF (Day 12)
export const createDeleteReport = (service) => async (req, res) =>
  sendSuccess(res, await service.deleteReport(req.params.reportId));
