import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Database, Trash2 } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";
import PageHeader from "../components/ui/PageHeader";
import DeleteDatasetDialog from "../features/datasets/DeleteDatasetDialog";
import ColumnProfile from "../features/datasets/ColumnProfile";
import DatasetOverview from "../features/datasets/DatasetOverview";
import RowsPreview from "../features/datasets/RowsPreview";
import { ErrorPanel, LoadingPanel } from "../features/datasets/StatePanels";
import { analysisPath } from "../features/datasets/datasetIdentity";
import {
  datasetLabel,
  isDatasetGoneError,
} from "../features/datasets/datasetProfile";
import { useDataset } from "../features/datasets/useDatasetData";
import { useDeleteDataset } from "../features/datasets/useDeleteDataset";
import {
  clearActiveDatasetId,
  setActiveDatasetId,
} from "../utils/activeDataset";

// Route: /datasets/:id   (dataset overview, column profile and data preview)
export default function DatasetPreviewPage() {
  const { id } = useParams();
  // key={id}: opening another dataset starts with fresh state, never showing the previous one.
  return <DatasetPreview key={id} id={id} />;
}

//dataset load
function DatasetPreview({ id }) {
  const dataset = useDataset(id);
  const navigate = useNavigate();
  const remove = useDeleteDataset(() => navigate("/datasets"));
  const gone = dataset.status === "error" && isDatasetGoneError(dataset.error);

  // Remember the opened dataset for the sidebar; forget it when it no longer exists.
  useEffect(() => {
    if (dataset.status === "success") setActiveDatasetId(id);
    else if (gone) clearActiveDatasetId(id);
  }, [dataset.status, gone, id]);

  return (
    <>
      <PageHeader
        title="Dataset Preview"
        description={
          dataset.data ? (
            <span className="wrap-anywhere">{datasetLabel(dataset.data)}</span>
          ) : undefined
        }
        backTo={{ to: "/datasets", label: "Back to My Datasets" }}
        // Shown only once the dataset has loaded, so the link always points at a real dataset.
        actions={
          dataset.status === "success" ? (
            <>
              <Button to={analysisPath(id)}>Analyze Dataset</Button>
              <Button
                variant="danger"
                icon={Trash2}
                onClick={() => remove.ask(dataset.data)}
              >
                Delete
              </Button>
            </>
          ) : undefined
        }
      />

      {dataset.status === "loading" && (
        <LoadingPanel label="Loading dataset…" />
      )}

      {gone && (
        <Card>
          <EmptyState
            icon={Database}
            title="Dataset not found"
            description="This dataset does not exist. It may have been deleted, or the link is not valid."
            action={
              <Button to="/datasets" variant="secondary">
                My Datasets
              </Button>
            }
          />
        </Card>
      )}

      {dataset.status === "error" && !gone && (
        <ErrorPanel
          title="Could not load this dataset"
          error={dataset.error}
          onRetry={dataset.reload}
        />
      )}

      {dataset.status === "success" && (
        <div className="space-y-6">
          <DatasetOverview dataset={dataset.data} />
          <ColumnProfile columns={dataset.data.columns} />
          <RowsPreview datasetId={id} columns={dataset.data.columns} />
        </div>
      )}

      <DeleteDatasetDialog flow={remove} />
    </>
  );
}
