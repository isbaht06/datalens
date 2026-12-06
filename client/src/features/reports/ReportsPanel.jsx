import { Database, FileText } from "lucide-react";
import { useState } from "react";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import EmptyState from "../../components/ui/EmptyState";
import { getActiveDatasetId, setActiveDatasetId } from "../../utils/activeDataset";
import PaginationBar from "../datasets/PaginationBar";
import { datasetLabel } from "../datasets/datasetProfile";
import { ErrorPanel, LoadingPanel } from "../datasets/StatePanels";
import { useDataset, useDatasetList } from "../datasets/useDatasetData";
import DeleteReportDialog from "./DeleteReportDialog";
import GenerateReportForm from "./GenerateReportForm";
import ReportList from "./ReportList";
import { useDeleteReport } from "./useDeleteReport";
import { useReportDownload } from "./useReportDownload";
import { useReportList, useSavedAnalysis } from "./useReports";

const PICKER_LIMIT = 100; // the server's maximum page size: the newest 100 datasets can be chosen
const HISTORY_PAGE_SIZE = 10;

// Reports overview (route /reports): choose a dataset, generate a report for it, and open earlier
// reports. Everything comes from the API; nothing here is sample data.
export default function ReportsPanel() {
  const datasets = useDatasetList(1, PICKER_LIMIT);
  const [chosen, setChosen] = useState(() => getActiveDatasetId());

  if (datasets.status === "loading") return <LoadingPanel label="Loading your datasets…" />;
  if (datasets.status === "error") return <ErrorPanel title="Could not load your datasets" error={datasets.error} onRetry={datasets.reload} />;

  const list = datasets.data.datasets;
  if (list.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Database}
          title="Upload a dataset first"
          description="Reports are built from the analysis of a dataset. Upload a CSV or Excel file, analyze it, then come back here."
          action={<Button to="/upload">Upload Dataset</Button>}
        />
      </Card>
    );
  }

  // The remembered dataset if it still exists, otherwise the newest one.
  const selected = list.find((dataset) => dataset.datasetId === chosen) ?? list[0];

  return (
    <div className="space-y-6">
      <Card>
        <label className="block">
          <span className="block text-sm font-semibold text-ink">Dataset</span>
          <select
            value={selected.datasetId}
            onChange={(event) => {
              setChosen(event.target.value);
              setActiveDatasetId(event.target.value);
            }}
            className="mt-1 h-10 w-full max-w-xl rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {list.map((dataset) => (
              <option key={dataset.datasetId} value={dataset.datasetId}>
                {datasetLabel(dataset)} · {dataset.rowCount.toLocaleString("en-US")} rows
              </option>
            ))}
          </select>
        </label>
        {datasets.data.totalDatasets > PICKER_LIMIT && (
          <p className="mt-2 text-xs text-muted">Showing the {PICKER_LIMIT} newest of {datasets.data.totalDatasets} datasets.</p>
        )}
      </Card>

      {/* key: another dataset always starts with a fresh form and history */}
      <DatasetReports key={selected.datasetId} datasetId={selected.datasetId} />
    </div>
  );
}

function DatasetReports({ datasetId }) {
  const dataset = useDataset(datasetId);
  const analysis = useSavedAnalysis(datasetId);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const history = useReportList({ datasetId, page, limit: HISTORY_PAGE_SIZE, refreshKey });
  const downloads = useReportDownload();
  const [notice, setNotice] = useState(null);
  const remove = useDeleteReport((report) => {
    setNotice(`Deleted the report "${report.title}".`);
    // Leaving the last report of a later page would show an empty page: step back one page.
    if (history.data?.reports.length === 1 && page > 1) setPage(page - 1);
    setRefreshKey((key) => key + 1);
  });

  const notAnalyzed = analysis.status === "error" && analysis.error?.code === "ANALYSIS_NOT_FOUND";

  return (
    <>
      {(dataset.status === "loading" || analysis.status === "loading") && <LoadingPanel label="Loading the saved analysis…" />}
      {dataset.status === "error" && <ErrorPanel title="Could not load this dataset" error={dataset.error} onRetry={dataset.reload} />}
      {analysis.status === "error" && !notAnalyzed && <ErrorPanel title="Could not load the analysis" error={analysis.error} onRetry={analysis.reload} />}

      {notAnalyzed && (
        <Card>
          <EmptyState
            icon={FileText}
            title="Analyze this dataset first"
            description="A report is built from the saved analysis, and this dataset has not been analyzed yet."
            action={<Button to={`/datasets/${encodeURIComponent(datasetId)}/analysis`}>Open Analysis</Button>}
          />
        </Card>
      )}

      {dataset.status === "success" && analysis.status === "success" && (
        <GenerateReportForm
          key={analysis.data.analysisId}
          datasetId={datasetId}
          columns={dataset.data.columns}
          analysis={analysis.data}
          onGenerated={() => {
            setPage(1);
            setNotice(null);
            setRefreshKey((key) => key + 1); // the new report appears in the history below
          }}
          onDownload={downloads.download}
        />
      )}

      <Card aria-labelledby="history-heading">
        <h2 id="history-heading" className="text-base font-semibold text-ink">Report history</h2>
        {notice && <p role="status" className="mt-2 text-sm text-success">{notice}</p>}
        {downloads.error && <p role="alert" className="mt-2 text-sm text-danger">{downloads.error.message}</p>}
        {history.status === "loading" && <LoadingPanel label="Loading reports…" />}
        {history.status === "error" && <ErrorPanel title="Could not load the reports" error={history.error} onRetry={history.reload} />}
        {history.status === "success" && (
          <>
            <ReportList reports={history.data.reports} onDownload={downloads.download} downloadingId={downloads.busyId} onDelete={remove.ask} />
            {history.data.totalReports > 0 && (
              <PaginationBar
                page={history.data.page}
                totalPages={history.data.totalPages}
                limit={history.data.limit}
                totalItems={history.data.totalReports}
                noun="reports"
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </Card>
      <DeleteReportDialog flow={remove} />
    </>
  );
}
