import mongoose from "mongoose";
import { config } from "../config/env.js";
import { isDatabaseConnected } from "../config/database.js";
import { Dataset } from "../models/Dataset.js";
import { datasetError } from "../utils/datasetErrors.js";
import { paginate } from "../utils/pagination.js";
import { isConnectionProblem, requireValidId, run } from "./dbGuards.js";
import { loadDatasetRows, parseStoredDataset } from "./datasetRows.js";
import { resolveColumns } from "./analysis/resolveColumns.js";
import { buildColumnDetails } from "./explorer/columnDetails.js";
import { inferColumnTypes } from "./profiling/inferColumnTypes.js";
import {
  buildStoredFileName,
  deleteOriginalFile,
  saveOriginalFile,
} from "./storage/fileStorage.js";

// Dataset service (decisions D29, D30, D31, D39, D41): save, list, open, read rows of and
// delete datasets. The model, the storage folder, the connection check and the logger can
// be replaced, so tests run without MongoDB. In production the defaults are used.

const MAX_ORIGINAL_NAME_LENGTH = 255; // same limit as the Dataset model

// What the list shows for each dataset. Never includes storedFileName, limits or paths.
const toSummary = (record) => ({
  datasetId: String(record._id),
  originalName: record.originalName,
  fileType: record.fileType,
  sheetName: record.sheetName ?? null,
  sizeBytes: record.sizeBytes,
  rowCount: record.rowCount,
  columnCount: record.columnCount,
  status: record.status,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

// The summary plus the worksheet names and the column profile.
const toDetail = (record) => ({
  ...toSummary(record),
  sheetNames: [...(record.sheetNames ?? [])],
  columns: (record.columns ?? []).map((column) => ({
    index: column.index,
    name: column.name,
    originalName: column.originalName,
    renamed: column.renamed,
    reason: column.reason ?? null,
    type: column.type ?? null, // filled by type inference in Step 9
  })),
});

export function createDatasetService({
  model = Dataset,
  baseDir = config.uploadDir,
  isConnected = isDatabaseConnected,
  logger = console,
  // Day 10: functions (datasetId) => Promise that delete records belonging to a dataset (chat
  // history). Empty by default so tests stay offline; app.js passes the real ones. They must be
  // safe to repeat, because a failed delete is retried (D39).
  relatedCleanups = [],
} = {}) {
  // Fail fast, before any database call, when the connection is down.
  const assertConnected = () => {
    if (!isConnected()) throw datasetError("DATABASE_UNAVAILABLE");
  };

  // Loads a record by id, or throws DATASET_NOT_FOUND (404).
  const findRecord = async (id) => {
    const record = await run(() => model.findById(id));
    if (!record) throw datasetError("DATASET_NOT_FOUND");
    return record;
  };

  // Cleanup must never hide the real error, so a failed cleanup is only logged.
  const removeStoredFile = async (storedFileName) => {
    try {
      await deleteOriginalFile(storedFileName, baseDir);
    } catch (cleanupError) {
      logger.error(
        `Could not remove stored file ${storedFileName}: ${cleanupError.message}`,
      );
    }
  };

  return {
    /**
     * Saves the original file unchanged, then the Dataset record.
     * If the record cannot be saved, the file is deleted again (D30).
     * @returns {Promise<{datasetId: string, status: string, createdAt: Date}>}
     */
    async createDataset({ originalName, sizeBytes, buffer, parsed, limits }) {
      // Fail early, before anything is written, when the database is down.
      assertConnected();

      const id = new mongoose.Types.ObjectId(); // becomes the dataset ID everywhere
      const storedFileName = await saveOriginalFile(
        { datasetId: id, fileType: parsed.fileType, buffer },
        baseDir,
      );

      try {
        const record = new model({
          _id: id,
          // Display text only; the stored file name never comes from it (D30).
          originalName: String(originalName)
            .trim()
            .slice(0, MAX_ORIGINAL_NAME_LENGTH),
          storedFileName,
          fileType: parsed.fileType,
          sheetName: parsed.sheetName,
          sheetNames: parsed.sheetNames,
          sizeBytes,
          rowCount: parsed.rowCount,
          columnCount: parsed.columnCount,
          // One type per column, inferred from the real parsed values (Step 9).
          columns: inferColumnTypes(parsed.columns, parsed.rows),
          limits: { maxRows: limits.maxRows, maxColumns: limits.maxColumns },
        });
        await record.save();
        return {
          datasetId: String(record._id),
          status: record.status,
          createdAt: record.createdAt,
        };
      } catch (error) {
        await removeStoredFile(storedFileName); // no orphan file after a failed save
        throw isConnectionProblem(error)
          ? datasetError("DATABASE_UNAVAILABLE")
          : error;
      }
    },

    /**
     * One page of the dataset history, newest first. `_id` breaks ties so pages never overlap.
     * @param {{page: number, limit: number}} paging  Already validated (utils/pagination.js)
     */
    async listDatasets({ page, limit }) {
      assertConnected();
      const totalItems = await run(() => model.countDocuments({}));
      const { totalPages, skip } = paginate({ page, limit, totalItems });
      const records = await run(() =>
        model
          .find({})
          .sort({ createdAt: -1, _id: -1 })
          .skip(skip)
          .limit(limit)
          .exec(),
      );
      return {
        datasets: records.map(toSummary),
        page,
        limit,
        totalDatasets: totalItems,
        totalPages,
      };
    },

    /** One dataset's metadata and column profile. */
    async getDataset(id) {
      requireValidId(id);
      assertConnected();
      return toDetail(await findRecord(id));
    },

    /**
     * One page of the dataset's real rows, re-read from the stored original file (D41).
     * `request` (Day 8) is the parsed Explorer query: search, filters and sort over ALL rows.
     */
    async getDatasetRows(id, { page, limit }, request = null) {
      requireValidId(id);
      assertConnected();
      const record = await findRecord(id);
      const result = await loadDatasetRows(
        record,
        { page, limit },
        { baseDir, logger },
        request,
      );
      return { datasetId: String(record._id), ...result };
    },

    /**
     * Per-column details for the Data Explorer (Day 8): the Day 5 statistics, calculated on
     * demand from the stored file, so no saved analysis is needed. Nothing is stored.
     */
    async getDatasetColumns(id) {
      requireValidId(id);
      assertConnected();
      const record = await findRecord(id);
      const parsed = await parseStoredDataset(record, { baseDir, logger });
      const columns = resolveColumns(record.columns, parsed.rows);
      return {
        datasetId: String(record._id),
        sheetName: parsed.sheetName,
        ...buildColumnDetails({ columns, rows: parsed.rows }),
      };
    },

    /**
     * Deletes the stored file FIRST, then the record (decision D39).
     *  - A missing file counts as already deleted, so retrying a half-finished delete works.
     *  - If the file cannot be deleted (other than "missing"), the error is thrown and the
     *    record stays, so the user can retry.
     *  - If the record cannot be deleted, the error is thrown; the file is already gone and
     *    a retry finishes the job.
     *  - The file name is rebuilt from the record's own _id and file type, so only this
     *    dataset's file can ever be removed, even if the record is damaged.
     */
    async deleteDataset(id) {
      requireValidId(id);
      assertConnected();
      const record = await findRecord(id);

      await deleteOriginalFile(
        buildStoredFileName(record._id, record.fileType),
        baseDir,
      );

      // Day 10: chat history. DAY 12: also analysis results and reports, here, before the record.
      for (const cleanup of relatedCleanups) await run(() => cleanup(record._id));

      await run(() => model.deleteOne({ _id: record._id }));
      return { datasetId: String(record._id), deleted: true };
    },
  };
}
