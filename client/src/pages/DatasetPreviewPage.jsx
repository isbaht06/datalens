import { useParams } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import ComingSoon from "../components/ui/ComingSoon";

// Route: /datasets/:id   (dataset overview, column profile and data preview)
export default function DatasetPreviewPage() {
  const { id } = useParams();

  return (
    <>
      <PageHeader
        title="Dataset Preview"
        description={`Dataset ID: ${id}`}
        backTo={{ to: "/datasets", label: "Back to My Datasets" }}
      />
      <ComingSoon
        title="Dataset overview, column profile and preview"
        planned="Planned: Day 4"
        items={[
          "Rows, columns, size and upload date",
          "Detected column types and missing counts",
          "A paginated table of the real rows",
        ]}
      />
    </>
  );
}
