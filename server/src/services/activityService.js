import { isDatabaseConnected } from "../config/database.js";
import { AnalysisResult } from "../models/AnalysisResult.js";
import { Dataset } from "../models/Dataset.js";
import { Report } from "../models/Report.js";
import { datasetError } from "../utils/datasetErrors.js";
import { run } from "./dbGuards.js";

// Recent activity for the dashboard (Day 12). Nothing is stored for it: the events are DERIVED on
// every request from records that already exist, so they can never be invented:
//   dataset_uploaded    <- Dataset.createdAt
//   analysis_completed  <- AnalysisResult.computedAt (every saved version)
//   report_generated    <- Report.generatedAt (status "generated" only)
// Consequence: when a dataset or report is deleted, its events disappear with it. That is
// deliberate (no audit log). Models, connection check and logger can be replaced in tests.

export const ACTIVITY_DEFAULT_LIMIT = 10;
export const ACTIVITY_MAX_LIMIT = 50;

/** Reads ?limit=. Plain digits 1..50 only; anything else is INVALID_PAGINATION (400), like D38. */
export function parseActivityLimit(raw) {
  if (raw === undefined) return ACTIVITY_DEFAULT_LIMIT;
  if (typeof raw !== "string" || !/^[0-9]+$/.test(raw)) {
    throw datasetError("INVALID_PAGINATION", { detail: "limit must be a whole number such as 10." });
  }
  const limit = Number(raw);
  if (limit < 1 || limit > ACTIVITY_MAX_LIMIT) {
    throw datasetError("INVALID_PAGINATION", { detail: `limit must be between 1 and ${ACTIVITY_MAX_LIMIT}.` });
  }
  return limit;
}

const plural = (count, word) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
const toIso = (value) => new Date(value).toISOString();

export function createActivityService({
  datasetModel = Dataset,
  analysisModel = AnalysisResult,
  reportModel = Report,
  isConnected = isDatabaseConnected,
} = {}) {
  return {
    /**
     * The newest `limit` events over all three sources, newest first.
     * Each source is read newest-first with the same limit, so the merged top `limit` is exact.
     * @returns {Promise<{events: object[], limit: number}>}
     */
    async getRecentActivity({ limit = ACTIVITY_DEFAULT_LIMIT } = {}) {
      if (!isConnected()) throw datasetError("DATABASE_UNAVAILABLE");

      const [datasets, analyses, reports] = await Promise.all([
        run(() => datasetModel.find({}).sort({ createdAt: -1, _id: -1 }).limit(limit).exec()),
        // The saved results can be large and are not needed here.
        run(() => analysisModel.find({}).select("datasetId version computedAt").sort({ computedAt: -1, _id: -1 }).limit(limit).exec()),
        run(() => reportModel.find({ status: "generated" }).sort({ generatedAt: -1, _id: -1 }).limit(limit).exec()),
      ]);

      // Analyses only know the dataset id: take the name from the datasets already read, and look
      // up the rest in one query.
      const names = new Map(datasets.map((d) => [String(d._id), d.originalName]));
      const unknown = [...new Set(analyses.map((a) => String(a.datasetId)))].filter((id) => !names.has(id));
      if (unknown.length > 0) {
        const more = await run(() => datasetModel.find({ _id: { $in: unknown } }).select("originalName").exec());
        for (const d of more) names.set(String(d._id), d.originalName);
      }

      const events = [];
      for (const d of datasets) {
        events.push({
          id: `dataset_uploaded:${d._id}`,
          type: "dataset_uploaded",
          timestamp: toIso(d.createdAt),
          datasetId: String(d._id),
          datasetName: d.originalName,
          reportId: null,
          description: `Uploaded ${d.originalName} (${plural(d.rowCount, "row")}, ${plural(d.columnCount, "column")})`,
        });
      }
      for (const a of analyses) {
        const name = names.get(String(a.datasetId));
        if (name === undefined) continue; // its dataset is gone: nothing sensible to show
        events.push({
          id: `analysis_completed:${a._id}`,
          type: "analysis_completed",
          timestamp: toIso(a.computedAt),
          datasetId: String(a.datasetId),
          datasetName: name,
          reportId: null,
          description: `Analyzed ${name} (version ${a.version})`,
        });
      }
      for (const r of reports) {
        events.push({
          id: `report_generated:${r._id}`,
          type: "report_generated",
          timestamp: toIso(r.generatedAt ?? r.createdAt),
          datasetId: String(r.datasetId),
          datasetName: r.datasetName,
          reportId: String(r._id),
          description: `Generated report "${r.title}" for ${r.datasetName}`,
        });
      }

      // Newest first; the id breaks ties so the order is always the same.
      events.sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : a.id < b.id ? 1 : -1));
      return { events: events.slice(0, limit), limit };
    },
  };
}
