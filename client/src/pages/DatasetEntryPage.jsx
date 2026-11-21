import { Navigate } from "react-router-dom";
import { Database, Upload } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";
import PageHeader from "../components/ui/PageHeader";
import { getActiveDatasetId } from "../utils/activeDataset";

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
// - a dataset is selected  -> go to that dataset's page
// - no dataset is selected -> show a selection prompt (the dataset list arrives on Day 4)
export default function DatasetEntryPage({ section }) {
  const info = SECTIONS[section];
  const datasetId = getActiveDatasetId();

  if (datasetId) {
    return (
      <Navigate
        to={`/datasets/${encodeURIComponent(datasetId)}/${section}`}
        replace
      />
    );
  }

  return (
    <>
      <PageHeader title={info.title} description={info.description} />
      <Card>
        <EmptyState
          icon={Database}
          title="No dataset selected"
          description={`Choose a dataset to open ${info.title}. If you haven't uploaded one yet, start with an upload.`}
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
    </>
  );
}
