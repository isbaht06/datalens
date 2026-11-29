import { useParams } from "react-router-dom";
import AnalysisPanel from "../features/analysis/AnalysisPanel";
import DatasetScope from "../features/datasets/DatasetScope";

// Route: /datasets/:id/analysis   (FR-03, FR-04; quality, patterns and charts arrive on Days 6 and 7)
export default function AnalysisPage() {
  const { id } = useParams();

  return (
    <DatasetScope id={id} title="Analysis">
      <AnalysisPanel datasetId={id} />
    </DatasetScope>
  );
}
