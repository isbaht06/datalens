import { useParams } from "react-router-dom";
import ComingSoon from "../components/ui/ComingSoon";
import DatasetScope from "../features/datasets/DatasetScope";

// Route: /datasets/:id/analysis   (FR-03 to FR-06)
export default function AnalysisPage() {
  const { id } = useParams();

  return (
    <DatasetScope id={id} title="Analysis">
      <ComingSoon
        title="Automatic analysis"
        planned="Planned: Days 5 to 7"
        items={[
          "Statistics for numeric, categorical and date columns",
          "Missing values, duplicate rows and outliers",
          "Patterns, trends, correlations and interactive charts",
        ]}
      />
    </DatasetScope>
  );
}
