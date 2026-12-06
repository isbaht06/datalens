import mongoose from "mongoose";
import { config } from "../config/env.js";
import { isDatabaseConnected } from "../config/database.js";
import { AnalysisResult } from "../models/AnalysisResult.js";
import { Dataset } from "../models/Dataset.js";
import { Report } from "../models/Report.js";
import { aiError } from "../utils/aiErrors.js";
import { analysisError } from "../utils/analysisErrors.js";
import { AppError } from "../utils/AppError.js";
import { datasetError } from "../utils/datasetErrors.js";
import { paginate } from "../utils/pagination.js";
import { reportError } from "../utils/reportErrors.js";
import { resolveColumns } from "./analysis/resolveColumns.js";
import { createDefaultChartBuilder } from "./charts/index.js";
import { parseStoredDataset } from "./datasetRows.js";
import { isConnectionProblem, requireValidId, run } from "./dbGuards.js";
import { createAiSummarizer } from "./reports/aiSummary.js";
import { generatePdf } from "./reports/generatePdf.js";
import { REPORT_SECTIONS, parseReportBody } from "./reports/reportRequest.js";
import { buildReportFileName, deleteReportFile, readReportFile, saveReportFile } from "./storage/reportStorage.js";

// Report service (Day 11, module named after the UML control class ReportController, D7).
// It turns the NEWEST SAVED ANALYSIS of a dataset into a PDF:
//   check the request -> load dataset + analysis -> build the chosen charts from the real rows
//   -> (optional) AI summary -> save a Report record (generating) -> compose and draw the PDF
//   (Decorator pattern, services/reports) -> save the PDF file -> mark the record generated.
// Everything that can be refused (bad request, no analysis, a chart that cannot be drawn, an AI
// error) happens BEFORE any record or file exists, so a refused request leaves no trace. Only a
// failure while drawing or saving the PDF leaves a record, with status "failed" and its message.
// Models, storage folders, chart builder, AI summarizer, connection check, logger and clock can be
// replaced, so tests run without MongoDB or the internet.

const REPORT_ID_PATTERN = /^[a-f0-9]{24}$/;
const LABELS = Object.fromEntries(REPORT_SECTIONS.map((section) => [section.key, section.label]));

/** A report id is rejected before anything else, so it never reaches the database. */
function requireValidReportId(id) {
  if (typeof id !== "string" || !REPORT_ID_PATTERN.test(id)) throw reportError("INVALID_REPORT_ID");
}

// "Sales Q1 / final!" -> "sales-q1-final": the download file name never contains user characters
// that are unsafe in a header or a file system.
export function toPdfFileName(title) {
  const slug = String(title)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `datalens-${slug || "report"}.pdf`;
}

// The columns for the report text: name and type. A dataset saved before type detection (Day 4,
// Step 9) has type null; the saved statistics know the type, so it is taken from there.
function describeColumns(dataset, analysis) {
  const statsTypes = new Map((analysis.results?.statistics?.columns ?? []).map((column) => [column.index, column.type]));
  return dataset.columns.map((column) => ({
    index: column.index,
    name: column.name,
    type: column.type ?? statsTypes.get(column.index) ?? null,
  }));
}

// What the API returns for one report. Never includes storedFileName or any server path.
const toReportDto = (doc) => ({
  reportId: String(doc._id),
  datasetId: String(doc.datasetId),
  analysisId: String(doc.analysisId),
  analysisVersion: doc.analysisVersion,
  title: doc.title,
  datasetName: doc.datasetName,
  sheetName: doc.sheetName ?? null,
  sections: [...(doc.sections ?? [])],
  charts: (doc.charts ?? []).map((chart) => ({ ...chart })),
  chartCount: (doc.charts ?? []).length,
  status: doc.status,
  pageCount: doc.pageCount ?? null,
  sizeBytes: doc.sizeBytes ?? null,
  fileName: toPdfFileName(doc.title),
  errorMessage: doc.errorMessage ?? null,
  createdAt: doc.createdAt,
  generatedAt: doc.generatedAt ?? null,
});

export function createReportService({
  datasetModel = Dataset,
  analysisModel = AnalysisResult,
  reportModel = Report,
  baseDir = config.uploadDir,
  reportDir = config.reportDir,
  chartBuilder = createDefaultChartBuilder(),
  summarizer = createAiSummarizer(),
  isConnected = isDatabaseConnected,
  logger = console,
  clock = () => Date.now(),
} = {}) {
  const assertConnected = () => {
    if (!isConnected()) throw datasetError("DATABASE_UNAVAILABLE");
  };

  const findReport = async (id) => {
    const record = await run(() => reportModel.findById(id));
    if (!record) throw reportError("REPORT_NOT_FOUND");
    return record;
  };

  // Cleanup must never hide the real error, so a failed cleanup is only logged.
  const removeFile = async (reportId) => {
    try {
      await deleteReportFile(buildReportFileName(reportId), reportDir);
    } catch (cleanupError) {
      logger.error(`Could not remove report file for ${reportId}: ${cleanupError.message}`);
    }
  };

  // Records why a report failed. A failed status update must never hide the real error.
  const markFailed = async (report, error) => {
    try {
      report.status = "failed";
      report.storedFileName = null;
      report.errorCode = error instanceof AppError ? error.code : "REPORT_GENERATION_FAILED";
      report.errorMessage = error instanceof AppError ? error.message : reportError("REPORT_GENERATION_FAILED").message;
      await report.save();
    } catch (statusError) {
      logger.error(`Could not mark report ${report._id} as failed: ${statusError.message}`);
    }
  };

  return {
    /**
     * Generates a PDF report for a dataset from its newest saved analysis.
     * @param {string} datasetId
     * @param {unknown} body  { title?, sections, charts? } (see parseReportBody)
     * Order: invalid id (400), invalid request (400), AI summary without a key (503), database down
     * (503), unknown dataset (404), never analyzed (404), analysis too old for a section (409),
     * stored file problems, unsuitable chart (400), AI errors, then PDF problems (500).
     */
    async generateReport(datasetId, body) {
      requireValidId(datasetId);
      const request = parseReportBody(body);
      const wantsAi = request.sections.includes("aiSummary");
      if (wantsAi && !summarizer.isConfigured) throw aiError("AI_NOT_CONFIGURED");
      assertConnected();

      const dataset = await run(() => datasetModel.findById(datasetId));
      if (!dataset) throw datasetError("DATASET_NOT_FOUND");
      const analysis = await run(() => analysisModel.findOne({ datasetId: dataset._id }).sort({ version: -1 }).exec());
      if (!analysis) throw analysisError("ANALYSIS_NOT_FOUND");

      // A saved analysis from before Day 6/7 lacks some results; never print a hole or invent numbers.
      const missing = REPORT_SECTIONS.filter(
        (section) => request.sections.includes(section.key) && section.analysis.some((key) => !analysis.results?.[key]),
      );
      if (missing.length > 0) throw reportError("ANALYSIS_OUTDATED", { sections: missing.map((section) => section.label) });

      // Rows are needed only for charts and the AI summary (the rest comes from the saved analysis).
      let charts = [];
      let aiSummary = null;
      if (request.charts.length > 0 || wantsAi) {
        const parsed = await parseStoredDataset(dataset, { baseDir, logger });
        const columns = resolveColumns(dataset.columns, parsed.rows);
        charts = request.charts.map((chartRequest) => chartBuilder.build(chartRequest, { columns, rows: parsed.rows }));
        if (wantsAi) aiSummary = await summarizer.summarize({ record: dataset, columns, rows: parsed.rows, analysis });
      }

      const title = request.title ?? `Analysis report - ${dataset.originalName}`.slice(0, 120);
      const generatedAt = new Date(clock());
      const reportId = new mongoose.Types.ObjectId();
      const report = new reportModel({
        _id: reportId,
        datasetId: dataset._id,
        analysisId: analysis._id,
        analysisVersion: analysis.version,
        title,
        datasetName: dataset.originalName,
        sheetName: dataset.sheetName ?? null,
        sections: request.sections,
        charts: request.charts,
        status: "generating",
      });
      await run(() => report.save());

      try {
        const { buffer, pageCount } = generatePdf({
          title,
          sections: request.sections,
          record: {
            originalName: dataset.originalName,
            fileType: dataset.fileType,
            sheetName: dataset.sheetName ?? null,
            rowCount: dataset.rowCount,
            columnCount: dataset.columnCount,
            sizeBytes: dataset.sizeBytes,
            createdAt: dataset.createdAt,
            columns: describeColumns(dataset, analysis),
          },
          analysis: { version: analysis.version, computedAt: analysis.computedAt, results: analysis.results },
          generatedAt,
          charts,
          aiSummary,
        });
        // Only now is the PDF real: the record says "generated" after the file is safely on disk.
        report.storedFileName = await saveReportFile(reportId, buffer, reportDir);
        report.sizeBytes = buffer.length;
        report.pageCount = pageCount;
        report.status = "generated";
        report.generatedAt = generatedAt;
        await run(() => report.save());
        return toReportDto(report);
      } catch (error) {
        await removeFile(reportId);
        if (!(error instanceof AppError)) logger.error(`Report ${reportId} failed: ${error.stack ?? error.message}`);
        const shown = isConnectionProblem(error) ? datasetError("DATABASE_UNAVAILABLE") : error instanceof AppError ? error : reportError("REPORT_GENERATION_FAILED");
        await markFailed(report, shown);
        throw shown;
      }
    },

    /**
     * One page of the report history, newest first. `datasetId` (optional) keeps one dataset's reports.
     * @param {{page: number, limit: number, datasetId?: string|null}} options  page and limit already validated
     */
    async listReports({ page, limit, datasetId = null }) {
      if (datasetId !== null) requireValidId(datasetId);
      assertConnected();
      const filter = datasetId === null ? {} : { datasetId };
      const totalItems = await run(() => reportModel.countDocuments(filter));
      const { totalPages, skip } = paginate({ page, limit, totalItems });
      const records = await run(() => reportModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).exec());
      return { reports: records.map(toReportDto), page, limit, totalReports: totalItems, totalPages };
    },

    /** One report's metadata. */
    async getReport(reportId) {
      requireValidReportId(reportId);
      assertConnected();
      return toReportDto(await findReport(reportId));
    },

    /**
     * Deletes one report (Day 12): the PDF file FIRST, then the record (same order as D39).
     *  - A PDF that is already gone counts as deleted, so a half-finished delete can be retried.
     *  - If the file cannot be removed, REPORT_DELETE_FAILED is thrown and the record stays.
     * The file name is rebuilt from the record's own id, so only this report's PDF is touched.
     */
    async deleteReport(reportId) {
      requireValidReportId(reportId);
      assertConnected();
      const report = await findReport(reportId);
      try {
        await deleteReportFile(buildReportFileName(report._id), reportDir);
      } catch (error) {
        logger.error(`Could not remove report file for ${report._id}: ${error.message}`);
        throw reportError("REPORT_DELETE_FAILED");
      }
      await run(() => reportModel.deleteOne({ _id: report._id }));
      return { reportId: String(report._id), deleted: true };
    },

    /**
     * Dataset deletion (Day 12): removes every report of one dataset, PDF files first, then the
     * records. Safe to repeat. A file that cannot be removed stops the cleanup with an error and the
     * records stay, so the dataset delete is retried as a whole (D39, D82).
     */
    async deleteForDataset(datasetId) {
      const reports = await run(() => reportModel.find({ datasetId }).exec());
      for (const report of reports) {
        await deleteReportFile(buildReportFileName(report._id), reportDir);
      }
      await run(() => reportModel.deleteMany({ datasetId }));
    },

    /**
     * The stored PDF of a generated report, for preview and download. The file name is rebuilt from
     * the record's own id, so only this report's file can ever be read.
     * @returns {Promise<{buffer: Buffer, fileName: string}>}
     */
    async readReportPdf(reportId) {
      requireValidReportId(reportId);
      assertConnected();
      const report = await findReport(reportId);
      if (report.status !== "generated") throw reportError("REPORT_NOT_READY", { status: report.status });
      const buffer = await readReportFile(buildReportFileName(report._id), reportDir);
      return { buffer, fileName: toPdfFileName(report.title) };
    },
  };
}
