import { sendSuccess } from "../utils/response.js";
import { uploadError } from "../utils/uploadErrors.js";
import { config } from "../config/env.js";
import {
  getExtension,
  getParserCreator,
} from "../services/parsing/parserSelector.js";

// How many rows the upload response includes so the user can check the data at once.
const PREVIEW_ROWS = 10;

// Builds the handler for POST /api/datasets/upload  (multipart: "file", optional "sheet").
// The dataset service is passed in (decision D31), so tests can use an in-memory fake.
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
