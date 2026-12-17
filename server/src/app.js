import express from "express";
import cors from "cors"; //controls which browser origins can read the API
import helmet from "helmet"; //http secuirty headers
import { config } from "./config/env.js";
import { createApiRoutes } from "./routes/index.js";
import { createActivityService } from "./services/activityService.js";
import { createAnalysisService } from "./services/analysisService.js";
import { createChartService } from "./services/chartService.js";
import { createChatService } from "./services/chatService.js";
import { createConversationService } from "./services/conversationService.js";
import { buildDatasetCleanups } from "./services/datasetCleanups.js";
import { createDatasetService } from "./services/datasetService.js";
import { createReportService } from "./services/reportService.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

// Builds the Express app. Kept separate from server.js so tests can import it.
// `datasetService` can be replaced in tests (decision D31). The default is the real
// MongoDB-backed service; creating it does not connect to anything. The same goes for
// `analysisService` (Day 5), `chartService` (Day 7) and `chatService` (Day 9, Gemini).
// `conversationService` (Day 10) stores the chat history; the default chat service saves into it and
// the default dataset service deletes the history together with the dataset.
// `reportService` (Day 11) generates, stores and serves the PDF reports; `activityService` (Day 12)
// builds the dashboard's recent activity from the stored records.
export function createApp({
  conversationService = createConversationService(),
  analysisService = createAnalysisService(),
  reportService = createReportService(),
  // Day 12: deleting a dataset also deletes its chat history, reports (record + PDF) and saved
  // analyses (services/datasetCleanups.js).
  datasetService = createDatasetService({
    relatedCleanups: buildDatasetCleanups({ conversationService, reportService, analysisService }),
  }),
  chartService = createChartService(),
  chatService = createChatService({ conversationService }),
  activityService = createActivityService(),
} = {}) {
  const app = express();

  // Security headers. Cross-origin resource policy is relaxed so the React
  // app on another port can read API responses and, later, download PDFs.
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

  // CORS is NOT authentication. It is a browser rule that stops other websites
  // from reading our API through a visitor's browser. curl, Postman and scripts
  // ignore it completely. DataLens has no login by design (course demo).
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || origin === config.clientOrigin)
          return callback(null, true);
        return callback(null, false); // no CORS headers => browser blocks it
      },
      methods: ["GET", "POST", "DELETE", "OPTIONS"],
    }),
  );

  app.use(express.json({ limit: "1mb" })); // file uploads use Multer

  app.use("/api", createApiRoutes({ datasetService, analysisService, chartService, chatService, conversationService, reportService, activityService }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
