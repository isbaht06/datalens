import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config/env.js";
import { createApiRoutes } from "./routes/index.js";
import { createAnalysisService } from "./services/analysisService.js";
import { createChartService } from "./services/chartService.js";
import { createChatService } from "./services/chatService.js";
import { createConversationService } from "./services/conversationService.js";
import { createDatasetService } from "./services/datasetService.js";
import { createReportService } from "./services/reportService.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

// Builds the Express app. Kept separate from server.js so tests can import it.
// `datasetService` can be replaced in tests (decision D31). The default is the real
// MongoDB-backed service; creating it does not connect to anything. The same goes for
// `analysisService` (Day 5), `chartService` (Day 7) and `chatService` (Day 9, Gemini).
// `conversationService` (Day 10) stores the chat history; the default chat service saves into it and
// the default dataset service deletes the history together with the dataset.
// `reportService` (Day 11) generates, stores and serves the PDF reports.
export function createApp({
  conversationService = createConversationService(),
  datasetService = createDatasetService({ relatedCleanups: [(id) => conversationService.deleteForDataset(id)] }),
  analysisService = createAnalysisService(),
  chartService = createChartService(),
  chatService = createChatService({ conversationService }),
  reportService = createReportService(),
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

  app.use("/api", createApiRoutes({ datasetService, analysisService, chartService, chatService, conversationService, reportService }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
