import { sendSuccess } from "../utils/response.js";
import { parseExplorerQuery } from "../services/explorer/explorerQuery.js";
import { uploadError } from "../utils/uploadErrors.js";
import { config } from "../config/env.js";
import {
  getExtension,
  getParserCreator,
} from "../services/parsing/parserSelector.js";
import {
  LIST_PAGINATION,
  ROWS_PAGINATION,
  parsePagination,
} from "../utils/pagination.js";

// How many rows the upload response includes so the user can check the data at once.
const PREVIEW_ROWS = 10;

// Handlers are built by factories so the dataset service is passed in (decision D31):
// tests can use a stub or a service with a fake model. Express 5 sends errors thrown in
// async handlers to the error handler, so no try/catch is needed here.

// POST /api/datasets/upload  (multipart: "file", optional "sheet")
export function createUploadDataset(datasetService) {
  return async function uploadDataset(req, res) {
    if (!req.file) {
      throw uploadError("NO_FILE");
    }

    const extension = getExtension(req.file.originalname);
    const creator = getParserCreator(extension); // Factory Method: CSV or XLSX creator
    const sheet =
      typeof req.body?.sheet === "string" ? req.body.sheet.trim() : "";
    const limits = { maxRows: config.maxRows, maxColumns: config.maxColumns };

    // parseFile() runs every validation and throws a ready-made AppError on any problem.
    // Nothing is saved unless the file passes all of them (decision D30).
    const dataset = creator.parseFile(
      { buffer: req.file.buffer, sheet: sheet || undefined },
      limits,
    );

    // Saves the original file unchanged, then the Dataset record in MongoDB.
    const saved = await datasetService.createDataset({
      originalName: req.file.originalname,
      sizeBytes: req.file.size,
      buffer: req.file.buffer,
      parsed: dataset,
      limits,
    });

    sendSuccess(
      res,
      {
        datasetId: saved.datasetId,
        status: saved.status,
        createdAt: saved.createdAt,
        fileName: req.file.originalname,
        sizeBytes: req.file.size,
        fileType: dataset.fileType,
        sheetName: dataset.sheetName,
        sheetNames: dataset.sheetNames,
        rowCount: dataset.rowCount,
        columnCount: dataset.columnCount,
        columns: dataset.columns,
        preview: dataset.rows.slice(0, PREVIEW_ROWS),
      },
      201, // 201 Created: a new dataset now exists
    );
  };
}

// GET /api/datasets?page=&limit=   (history, newest first)
export function createListDatasets(datasetService) {
  return async function listDatasets(req, res) {
    const paging = parsePagination(req.query, LIST_PAGINATION); // 400 if invalid
    sendSuccess(res, await datasetService.listDatasets(paging));
  };
}

// GET /api/datasets/:id   (metadata and column profile)
export function createGetDataset(datasetService) {
  return async function getDataset(req, res) {
    sendSuccess(res, await datasetService.getDataset(req.params.id));
  };
}

// GET /api/datasets/:id/rows?page=&limit=   (real rows from the stored file, decision D41)
// Day 8 adds optional search, searchColumn, filters, sortBy, sortDir and hasMissing; without
// them the response is the same as before (plus additive fields).
export function createGetDatasetRows(datasetService) {
  return async function getDatasetRows(req, res) {
    const paging = parsePagination(req.query, ROWS_PAGINATION); // 400 if invalid
    const request = parseExplorerQuery(req.query); // 400 INVALID_EXPLORER_QUERY if invalid
    sendSuccess(
      res,
      await datasetService.getDatasetRows(req.params.id, paging, request),
    );
  };
}

// GET /api/datasets/:id/columns   (per-column details for the Data Explorer, Day 8)
export function createGetDatasetColumns(datasetService) {
  return async function getDatasetColumns(req, res) {
    sendSuccess(res, await datasetService.getDatasetColumns(req.params.id));
  };
}

// DELETE /api/datasets/:id   (stored file first, then the record, decision D39)
export function createDeleteDataset(datasetService) {
  return async function deleteDataset(req, res) {
    sendSuccess(res, await datasetService.deleteDataset(req.params.id));
  };
}
