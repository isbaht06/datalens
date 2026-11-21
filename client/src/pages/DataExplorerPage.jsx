import { useParams } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import ComingSoon from "../components/ui/ComingSoon";

// Route: /datasets/:id/explorer
export default function DataExplorerPage() {
  const { id } = useParams();

  return (
    <>
      <PageHeader
        title="Data Explorer"
        description={`Dataset ID: ${id}`}
        backTo={{
          to: `/datasets/${encodeURIComponent(id)}`,
          label: "Back to Dataset",
        }}
      />
      <ComingSoon
        title="Browse the full dataset"
        planned="Planned: Day 8"
        items={[
          "Search, sort, filter and paginate across all rows",
          "Column explorer and row details",
          "Rows with missing values highlighted",
        ]}
      />
    </>
  );
}
