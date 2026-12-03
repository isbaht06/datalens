import { useParams } from "react-router-dom";
import AnalysisPanel from "../features/analysis/AnalysisPanel";
import DatasetScope from "../features/datasets/DatasetScope";

// Route: /datasets/:id/analysis   (FR-03 to FR-06: statistics, quality, patterns and trends, outliers, visualizations)
export default function AnalysisPage() {
  const { id } = useParams();

  return (
    <DatasetScope id={id} title="Analysis">
      <AnalysisPanel datasetId={id} />
    </DatasetScope>
  );
}
