import { useState } from "react";
import { Link } from "react-router-dom";
import { Database, FileText, Trash2, Upload } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";
import PageHeader from "../components/ui/PageHeader";
import ActivityList from "../features/activity/ActivityList";
import { useActivity } from "../features/activity/useActivity";
import DeleteDatasetDialog from "../features/datasets/DeleteDatasetDialog";
import { ErrorPanel, LoadingPanel } from "../features/datasets/StatePanels";
import { datasetLabel } from "../features/datasets/datasetProfile";
import { formatUploadDateTime } from "../features/datasets/datasetIdentity";
import { useDatasetList } from "../features/datasets/useDatasetData";
import { useDeleteDataset } from "../features/datasets/useDeleteDataset";
import { useReportList } from "../features/reports/useReports";

const RECENT_DATASETS = 5;

// Route: /dashboard. Everything on this page is read from the API: counts and lists come from the
// stored datasets and reports, and the activity list is derived from real uploads, analyses and
// generated reports (nothing is stored just for the activity).
export default function DashboardPage() {
  const datasets = useDatasetList(1, RECENT_DATASETS);
  const reports = useReportList({ page: 1, limit: 1 }); // only its total is used
  const activity = useActivity(10);
  const [notice, setNotice] = useState(null);
  // While a reload runs the useAsyncData status is "loading" but the old data is still there:
  // keep showing it instead of flashing a spinner.
  const data = datasets.status === "error" ? null : datasets.data;
  const remove = useDeleteDataset((dataset) => {
    setNotice(`Deleted ${dataset.originalName} and its related data.`);
    datasets.reload();
    reports.reload();
    activity.reload(); // the deleted dataset's events are gone
  });

  return (
    <>
      <PageHeader
        title="Overview"
        description="Your datasets, analyses and reports at a glance."
      />

      {notice && (
        <p
          role="status"
          className="mb-4 rounded-lg bg-success/10 px-4 py-2 text-sm text-ink"
        >
          {notice}
        </p>
      )}

      {datasets.status === "loading" && data === null && (
        <LoadingPanel label="Loading your overview…" />
      )}
      {datasets.status === "error" && (
        <ErrorPanel
          title="Could not load your datasets"
          error={datasets.error}
          onRetry={datasets.reload}
        />
      )}

      {data !== null && data.totalDatasets === 0 && (
        <Card>
          <EmptyState
            icon={Database}
            title="Your dashboard is empty"
            description="Upload a CSV or Excel file to see your datasets, analyses and reports here."
            action={
              <Button to="/upload" icon={Upload}>
                Upload Dataset
              </Button>
            }
          />
        </Card>
      )}

      {data !== null && data.totalDatasets > 0 && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Stat icon={Database} label="Datasets" value={data.totalDatasets} />
            <Stat
              icon={FileText}
              label="Reports"
              value={
                reports.status !== "error" && reports.data
                  ? reports.data.totalReports
                  : null
              }
              failed={reports.status === "error"}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card aria-labelledby="recent-datasets-heading">
              <div className="flex items-center justify-between gap-3">
                <h2
                  id="recent-datasets-heading"
                  className="text-base font-semibold text-ink"
                >
                  Recent datasets
                </h2>
                <Link
                  to="/datasets"
                  className="text-sm text-primary hover:underline"
                >
                  View all
                </Link>
              </div>
              <ul
                aria-label="Recent datasets"
                className="mt-2 divide-y divide-line"
              >
                {data.datasets.map((dataset) => (
                  <li
                    key={dataset.datasetId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/datasets/${encodeURIComponent(dataset.datasetId)}`}
                        className="wrap-anywhere text-sm font-medium text-ink hover:text-primary"
                      >
                        {datasetLabel(dataset)}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted">
                        {dataset.rowCount.toLocaleString()} rows ·{" "}
                        {dataset.columnCount.toLocaleString()} columns ·{" "}
                        {formatUploadDateTime(dataset.createdAt)}
                      </p>
                    </div>
                    <Button
                      variant="danger"
                      size="sm"
                      icon={Trash2}
                      onClick={() => remove.ask(dataset)}
                      aria-label={`Delete dataset: ${dataset.originalName}`}
                    >
                      Delete
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>

            <Card aria-labelledby="activity-heading">
              <h2
                id="activity-heading"
                className="text-base font-semibold text-ink"
              >
                Recent activity
              </h2>
              {activity.status === "loading" && activity.data === null && (
                <LoadingPanel label="Loading activity…" />
              )}
              {activity.status === "error" && (
                <ErrorPanel
                  title="Could not load the activity"
                  error={activity.error}
                  onRetry={activity.reload}
                />
              )}
              {activity.status !== "error" && activity.data !== null && (
                <ActivityList events={activity.data.events} />
              )}
            </Card>
          </div>
        </div>
      )}

      <DeleteDatasetDialog flow={remove} />
    </>
  );
}

function Stat({ icon: Icon, label, value, failed = false }) {
  return (
    <Card className="flex items-center gap-4">
      <span className="rounded-full bg-primary-soft p-3 text-primary">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div>
        <p className="text-sm text-muted">{label}</p>
        <p className="text-2xl font-semibold text-ink">
          {failed ? "–" : value === null ? "…" : value.toLocaleString()}
        </p>
        {failed && <p className="text-xs text-danger">Could not be loaded</p>}
      </div>
    </Card>
  );
}
