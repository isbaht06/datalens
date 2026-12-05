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
import { parseConversationId } from "./ai/conversationRequest.js";
import { requireValidId, run } from "./dbGuards.js";

// Chat service (Day 9, module named after the UML control class AIController, D7): answers ONE
// question about a stored dataset with Gemini. It loads the dataset record, the newest saved
// analysis and the real rows, then hands them to answerQuestion(). With a `conversationService`
// (Day 10) the question and the answer are saved as one exchange AFTER Gemini answered, and the
// last messages of the conversation are given to Gemini for follow-up questions. Without it
// (the Day 9 behaviour, used by older tests) nothing is saved. Models, storage folder, Gemini client, toolbox, connection
// check and logger can be replaced so tests run without MongoDB or the internet.
export function createChatService({
  datasetModel = Dataset,
  analysisModel = AnalysisResult,
  conversationService = null,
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
     * @param {unknown} body  the request body: { message, conversationId? }
     * Order: invalid message (400), invalid conversation id (400), invalid id (400), AI not
     * configured (503), database down (503), unknown dataset (404), unknown/full conversation
     * (404/409), never analyzed (409), stored file problems, Gemini errors, then saving.
     */
    async answerQuestion(id, body) {
      const question = parseChatBody(body);
      const conversationId = parseConversationId(body);
      const askedAt = new Date(clock());
      requireValidId(id);
      if (!client.isConfigured) throw aiError("AI_NOT_CONFIGURED");
      if (!isConnected()) throw datasetError("DATABASE_UNAVAILABLE");

      const record = await run(() => datasetModel.findById(id));
      if (!record) throw datasetError("DATASET_NOT_FOUND");

      // Day 10: conversation limits are checked BEFORE a Gemini request is spent.
      const prepared = conversationService
        ? await conversationService.prepareExchange(record._id, conversationId)
        : { conversation: null, history: [] };

      const analysis = await run(() => analysisModel.findOne({ datasetId: record._id }).sort({ version: -1 }).exec());
      if (!analysis) throw aiError("ANALYSIS_REQUIRED");

      // The same stored-file loading as the rows, analysis and chart endpoints (D29, D41).
      const parsed = await parseStoredDataset(record, { baseDir, logger });
      const columns = resolveColumns(record.columns, parsed.rows);

      const answer = await answerQuestion(
        { question, record, columns, rows: parsed.rows, analysis, history: prepared.history },
        { client, toolbox, maxContextChars, timeoutMs, clock },
      );
      const result = { datasetId: String(record._id), ...answer, createdAt: new Date(clock()).toISOString() };
      if (!conversationService) return result;

      // Only a successful answer is stored (a failed request leaves no trace and no duplicate).
      const saved = await conversationService.saveExchange({
        datasetId: record._id,
        conversation: prepared.conversation,
        question,
        reply: answer,
        askedAt,
      });
      return { ...result, ...saved, conversationId: saved.conversation.conversationId };
    },
  };
}
