import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "../components/layout/AppLayout";
import DashboardPage from "../pages/DashboardPage";
import UploadPage from "../pages/UploadPage";
import DatasetsPage from "../pages/DatasetsPage";
import DatasetPreviewPage from "../pages/DatasetPreviewPage";
import AnalysisPage from "../pages/AnalysisPage";
import DataExplorerPage from "../pages/DataExplorerPage";
import AIAssistantPage from "../pages/AIAssistantPage";
import DatasetEntryPage from "../pages/DatasetEntryPage";
import ReportsPage from "../pages/ReportsPage";
import ReportDetailPage from "../pages/ReportDetailPage";
import NotFoundPage from "../pages/NotFoundPage";

// The complete route table. Screen states (loading, error, empty...) live inside pages as
// components or tabs; they are not separate routes.
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* The landing page is built in Step 5; until then "/" opens the dashboard. */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/upload" element={<UploadPage />} />
          <Route path="/datasets" element={<DatasetsPage />} />

          {/* Dataset pages: the only implementation of each section. */}
          <Route path="/datasets/:id" element={<DatasetPreviewPage />} />
          <Route path="/datasets/:id/analysis" element={<AnalysisPage />} />
          <Route path="/datasets/:id/explorer" element={<DataExplorerPage />} />
          <Route path="/datasets/:id/assistant" element={<AIAssistantPage />} />

          {/* Sidebar entry routes: forward to the dataset page, or ask for a dataset. */}
          <Route
            path="/analysis"
            element={<DatasetEntryPage section="analysis" />}
          />
          <Route
            path="/explorer"
            element={<DatasetEntryPage section="explorer" />}
          />
          <Route
            path="/assistant"
            element={<DatasetEntryPage section="assistant" />}
          />

          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/reports/:id" element={<ReportDetailPage />} />

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
