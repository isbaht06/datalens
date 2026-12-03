import { config } from "../config/env.js";
import { isDatabaseConnected } from "../config/database.js";
import { Dataset } from "../models/Dataset.js";
import { datasetError } from "../utils/datasetErrors.js";
import { resolveColumns } from "./analysis/resolveColumns.js";
import { createDefaultChartBuilder } from "./charts/index.js";
import { parseChartQuery } from "./charts/chartRequest.js";
import { parseStoredDataset } from "./datasetRows.js";
import { requireValidId, run } from "./dbGuards.js";

// Chart service (Day 7): builds ONE chart on demand from the real rows of a stored dataset.
// It reads the same stored file as the rows and analysis endpoints (D29, D41: the original is
// re-parsed with the stored sheet and limits, and the counts are checked), so charts always use
// the uploaded data. Nothing is saved: a chart is a calculation, not a record.
// The dataset model, storage folder, builder, connection check and logger can be replaced
// so tests run without MongoDB.
export function createChartService({
  datasetModel = Dataset,
  baseDir = config.uploadDir,
  builder = createDefaultChartBuilder(),
  isConnected = isDatabaseConnected,
  logger = console,
} = {}) {
  return {
    /**
     * @param {string} id  dataset id
     * @param {object} query  the raw query string object (see parseChartQuery)
     * Order: invalid id (400), invalid parameters (400), database down (503), unknown dataset
     * (404), unreadable file, then the chart rules (400 INVALID_CHART_REQUEST).
     */
    async buildChart(id, query) {
      requireValidId(id);
      const request = parseChartQuery(query);
      if (!isConnected()) throw datasetError("DATABASE_UNAVAILABLE");

      const record = await run(() => datasetModel.findById(id));
      if (!record) throw datasetError("DATASET_NOT_FOUND");

      const parsed = await parseStoredDataset(record, { baseDir, logger });
      const columns = resolveColumns(record.columns, parsed.rows);
      const chart = builder.build(request, { columns, rows: parsed.rows });
      return { datasetId: String(record._id), ...chart };
    },
  };
}
