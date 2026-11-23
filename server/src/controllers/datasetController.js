import { sendSuccess } from "../utils/response.js";
import { uploadError } from "../utils/uploadErrors.js";
import { config } from "../config/env.js";
import {
  getExtension,
  getParserCreator,
} from "../services/parsing/parserSelector.js";

// How many rows the upload response includes so the user can check the data at once.
const PREVIEW_ROWS = 10;

// POST /api/datasets/upload  (multipart: "file", optional "sheet")
// Validates and parses the file. Nothing is saved yet: Day 4 adds MongoDB and file storage.
export function uploadDataset(req, res) {
  if (!req.file) {
    throw uploadError("NO_FILE");
  }

  const extension = getExtension(req.file.originalname);
  const creator = getParserCreator(extension); // Factory Method: CSV or XLSX creator
  const sheet =
    typeof req.body?.sheet === "string" ? req.body.sheet.trim() : "";

  // parseFile() runs every validation and throws a ready-made AppError on any problem.
  const dataset = creator.parseFile(
    { buffer: req.file.buffer, sheet: sheet || undefined },
    { maxRows: config.maxRows, maxColumns: config.maxColumns },
  );

  sendSuccess(res, {
    fileName: req.file.originalname,
    sizeBytes: req.file.size,
    fileType: dataset.fileType,
    sheetName: dataset.sheetName,
    sheetNames: dataset.sheetNames,
    rowCount: dataset.rowCount,
    columnCount: dataset.columnCount,
    columns: dataset.columns,
    preview: dataset.rows.slice(0, PREVIEW_ROWS),
  });
}
