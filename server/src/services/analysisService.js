import { config } from "../config/env.js";
import { isDatabaseConnected } from "../config/database.js";
import { AnalysisResult } from "../models/AnalysisResult.js";
import { Dataset } from "../models/Dataset.js";
import { analysisError } from "../utils/analysisErrors.js";
import { datasetError } from "../utils/datasetErrors.js";
import { createDefaultEngine } from "./analysis/index.js";
import { parseStoredDataset } from "./datasetRows.js";
import { isConnectionProblem, requireValidId, run } from "./dbGuards.js";
import { inferColumnType } from "./profiling/inferColumnTypes.js";

// Analysis service (Day 5): runs the analysis engine on the REAL rows of a stored dataset,
// saves the result as a new AnalysisResult version, and keeps Dataset.status up to date
// (uploaded -> analyzing -> analyzed, or failed). The models, storage folder, engine,
// connection check and logger can be replaced so tests run without MongoDB.

// What the API returns for one analysis run.
const toAnalysisDto = (doc) => ({
  analysisId: String(doc._id),
  datasetId: String(doc.datasetId),
  version: doc.version,
  computedAt: doc.computedAt,
  durationMs: doc.durationMs,
  strategies: [...(doc.strategies ?? [])],
  results: doc.results,
});

// Uses the type saved at upload (D44). Datasets saved before type inference have type null:
// infer it from the rows instead. A column whose cells are all missing stays null.
function resolveColumns(storedColumns, rows) {
  return storedColumns.map((column) => ({
    index: column.index,
    name: column.name,
    originalName: column.originalName,
    type:
      column.type ??
      inferColumnType(
        rows.map((row) => row[column.index]),
        column.name,
      ),
  }));
}

export function createAnalysisService({
  datasetModel = Dataset,
  analysisModel = AnalysisResult,
  baseDir = config.uploadDir,
  engine = createDefaultEngine(),
  isConnected = isDatabaseConnected,
  logger = console,
  clock = () => Date.now(),
} = {}) {
  const assertConnected = () => {
    if (!isConnected()) throw datasetError("DATABASE_UNAVAILABLE");
  };

  const findDataset = async (id) => {
    const record = await run(() => datasetModel.findById(id));
    if (!record) throw datasetError("DATASET_NOT_FOUND");
    return record;
  };

  const latestFor = (datasetId) =>
    run(() =>
      analysisModel.findOne({ datasetId }).sort({ version: -1 }).exec(),
    );

  // A failed status update must never hide the real error, so it is only logged.
  const markFailed = async (record) => {
    try {
      record.status = "failed";
      await record.save();
    } catch (statusError) {
      logger.error(
        `Could not mark dataset ${record._id} as failed: ${statusError.message}`,
      );
    }
  };

  return {
    /**
     * Analyzes a dataset and stores the result as the next version.
     * Status: analyzing while running, then analyzed, or failed if anything goes wrong.
     * If a re-analysis fails, the previous version stays available.
     */
    async analyzeDataset(id) {
      requireValidId(id);
      assertConnected();
      const record = await findDataset(id);

      record.status = "analyzing";
      await run(() => record.save());

      try {
        const startedAt = clock();
        // The same stored-file loading the rows endpoint uses (D29, D41).
        const parsed = await parseStoredDataset(record, { baseDir, logger });
        const columns = resolveColumns(record.columns, parsed.rows);
        const results = engine.run({ columns, rows: parsed.rows });
        const durationMs = Math.max(0, clock() - startedAt);

        const previous = await latestFor(record._id);
        const saved = await run(() =>
          analysisModel.create({
            datasetId: record._id,
            version: (previous?.version ?? 0) + 1,
            strategies: engine.strategyKeys,
            results,
            durationMs,
            computedAt: new Date(startedAt),
          }),
        );

        record.status = "analyzed";
        await run(() => record.save());
        return toAnalysisDto(saved);
      } catch (error) {
        await markFailed(record);
        throw isConnectionProblem(error)
          ? datasetError("DATABASE_UNAVAILABLE")
          : error;
      }
    },

    /** The newest stored analysis of a dataset. ANALYSIS_NOT_FOUND (404) if never analyzed. */
    async getLatestAnalysis(id) {
      requireValidId(id);
      assertConnected();
      const record = await findDataset(id);
      const latest = await latestFor(record._id);
      if (!latest) throw analysisError("ANALYSIS_NOT_FOUND");
      return toAnalysisDto(latest);
    },
  };
}
