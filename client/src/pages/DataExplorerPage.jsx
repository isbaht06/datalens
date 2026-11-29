import { useParams } from "react-router-dom";
import ComingSoon from "../components/ui/ComingSoon";
import DatasetScope from "../features/datasets/DatasetScope";

// Route: /datasets/:id/explorer
export default function DataExplorerPage() {
  const { id } = useParams();

  return (
    <DatasetScope id={id} title="Data Explorer">
      <ComingSoon
        title="Browse the full dataset"
        planned="Planned: Day 8"
        items={[
          "Search, sort, filter and paginate across all rows",
          "Column explorer and row details",
          "Rows with missing values highlighted",
        ]}
      />
    </DatasetScope>
  );
}
