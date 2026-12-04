import { useEffect } from "react";
import { Database } from "lucide-react";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import {
  clearActiveDatasetId,
  setActiveDatasetId,
} from "../../utils/activeDataset";
import { datasetLabel, isDatasetGoneError } from "./datasetProfile";
import { ErrorPanel, LoadingPanel } from "./StatePanels";
import { useDataset } from "./useDatasetData";

// Wraps the dataset-scoped pages (Analysis, Data Explorer, AI Assistant). It loads the dataset
// ONCE, shows its real file name (and worksheet) in the header instead of the raw id, and
// renders the page content only when the dataset exists. The id stays in the URL, the API
// calls and local storage; users never need to read it.
export default function DatasetScope({ id, title, children }) {
  // key={id}: opening another dataset starts with fresh state, never showing the previous one.
  return (
    <Scope key={id} id={id} title={title}>
      {children}
    </Scope>
  );
}

function Scope({ id, title, children }) {
  const dataset = useDataset(id);
  const gone = dataset.status === "error" && isDatasetGoneError(dataset.error);

  // Remember the opened dataset for the sidebar; forget it when it no longer exists.
  useEffect(() => {
    if (dataset.status === "success") setActiveDatasetId(id);
    else if (gone) clearActiveDatasetId(id);
  }, [dataset.status, gone, id]);

  return (
    <>
      <PageHeader
        title={title}
        description={
          dataset.data ? (
            // overflow-wrap:anywhere lets a very long file name wrap inside the header.
            <span className="wrap-anywhere">
              {datasetLabel(dataset.data)}
            </span>
          ) : undefined
        }
        // A deleted dataset has no page to go back to, so go to the list instead.
        backTo={
          gone
            ? { to: "/datasets", label: "Back to My Datasets" }
            : {
                to: `/datasets/${encodeURIComponent(id)}`,
                label: "Back to Dataset",
              }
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

      {/* children may be a function that receives the loaded dataset (the Data Explorer uses it). */}
      {dataset.status === "success" &&
        (typeof children === "function" ? children(dataset.data) : children)}
    </>
  );
}
