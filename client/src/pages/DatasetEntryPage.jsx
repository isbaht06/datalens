import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Database, Upload } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";
import PageHeader from "../components/ui/PageHeader";
import { ErrorPanel, LoadingPanel } from "../features/datasets/StatePanels";
import { isDatasetGoneError } from "../features/datasets/datasetProfile";
import { useAsyncData } from "../hooks/useAsyncData";
import { getDataset } from "../services/api";
import {
  clearActiveDatasetId,
  getActiveDatasetId,
} from "../utils/activeDataset";

// What each sidebar entry route represents. The real pages live under /datasets/:id/<section>.
const SECTIONS = {
  analysis: {
    title: "Analysis",
    description: "Statistics, data quality, patterns and charts for a dataset.",
  },
  explorer: {
    title: "Data Explorer",
    description: "Browse, search, sort and filter the records of a dataset.",
  },
  assistant: {
    title: "AI Assistant",
    description: "Ask questions about a dataset in plain language.",
  },
};

// Routes: /analysis, /explorer, /assistant. Contains no page logic:
// - the stored dataset still exists -> go to that dataset's page
// - none is stored, or it was deleted -> show a selection prompt (the stored id is cleared)
export default function DatasetEntryPage({ section }) {
  const info = SECTIONS[section];
  const [activeId] = useState(getActiveDatasetId); // read once when the page opens

  // Check that the stored dataset still exists before forwarding to it.
  const verify = useCallback(
    () => (activeId ? getDataset(activeId) : Promise.resolve(null)),
    [activeId],
  );
  const check = useAsyncData(verify);
  const gone = check.status === "error" && isDatasetGoneError(check.error);

  useEffect(() => {
    if (gone) clearActiveDatasetId(activeId);
  }, [gone, activeId]);

  if (activeId && check.status === "success") {
    return (
      <Navigate
        to={`/datasets/${encodeURIComponent(activeId)}/${section}`}
        replace
      />
    );
  }

  return (
    <>
      <PageHeader title={info.title} description={info.description} />

      {activeId && check.status === "loading" && (
        <LoadingPanel label="Opening your dataset…" />
      )}

      {activeId && check.status === "error" && !gone && (
        <ErrorPanel
          title="Could not open your dataset"
          error={check.error}
          onRetry={check.reload}
        />
      )}

      {(!activeId || gone) && (
        <Card>
          <EmptyState
            icon={Database}
            title="No dataset selected"
            description={
              gone
                ? `The dataset you opened last no longer exists. Choose another dataset to open ${info.title}.`
                : `Choose a dataset to open ${info.title}. If you haven't uploaded one yet, start with an upload.`
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button to="/datasets" variant="secondary">
                  My Datasets
                </Button>
                <Button to="/upload" icon={Upload}>
                  Upload Dataset
                </Button>
              </div>
            }
          />
        </Card>
      )}
    </>
  );
}
