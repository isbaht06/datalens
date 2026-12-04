import { config } from "../config/env.js";
import { isDatabaseConnected } from "../config/database.js";
import { AnalysisResult } from "../models/AnalysisResult.js";
import { Dataset } from "../models/Dataset.js";
import { aiError } from "../utils/aiErrors.js";
import { datasetError } from "../utils/datasetErrors.js";
import { resolveColumns } from "./analysis/resolveColumns.js";
import { answerQuestion } from "./ai/answerQuestion.js";
import { parseChatBody } from "./ai/chatRequest.js";
import { createGeminiClient } from "./ai/geminiClient.js";
import { createToolbox } from "./ai/tools/index.js";
import { parseStoredDataset } from "./datasetRows.js";
import { requireValidId, run } from "./dbGuards.js";

// Chat service (Day 9, module named after the UML control class AIController, D7): answers ONE
// question about a stored dataset with Gemini. It loads the dataset record, the newest saved
// analysis and the real rows, then hands them to answerQuestion(). Nothing is saved yet: chat
// persistence arrives on Day 10. Models, storage folder, Gemini client, toolbox, connection
// check and logger can be replaced so tests run without MongoDB or the internet.
export function createChatService({
  datasetModel = Dataset,
  analysisModel = AnalysisResult,
  baseDir = config.uploadDir,
  client = createGeminiClient(),
  toolbox = createToolbox(),
  isConnected = isDatabaseConnected,
  logger = console,
  maxContextChars = config.aiMaxContextChars,
  timeoutMs = config.geminiTimeoutMs,
  clock = () => Date.now(),
} = {}) {
  return {
    /**
     * @param {string} id  dataset id
     * @param {unknown} body  the request body: { message }
     * Order: invalid message (400), invalid id (400), AI not configured (503), database down (503),
     * unknown dataset (404), never analyzed (409), stored file problems, then Gemini errors.
     */
    async answerQuestion(id, body) {
      const question = parseChatBody(body);
      requireValidId(id);
      if (!client.isConfigured) throw aiError("AI_NOT_CONFIGURED");
      if (!isConnected()) throw datasetError("DATABASE_UNAVAILABLE");

      const record = await run(() => datasetModel.findById(id));
      if (!record) throw datasetError("DATASET_NOT_FOUND");

      const analysis = await run(() => analysisModel.findOne({ datasetId: record._id }).sort({ version: -1 }).exec());
      if (!analysis) throw aiError("ANALYSIS_REQUIRED");

      // The same stored-file loading as the rows, analysis and chart endpoints (D29, D41).
      const parsed = await parseStoredDataset(record, { baseDir, logger });
      const columns = resolveColumns(record.columns, parsed.rows);

      const answer = await answerQuestion(
        { question, record, columns, rows: parsed.rows, analysis },
        { client, toolbox, maxContextChars, timeoutMs, clock },
      );
      return { datasetId: String(record._id), ...answer, createdAt: new Date(clock()).toISOString() };
    },
  };
}
