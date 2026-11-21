import { useParams } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import ComingSoon from "../components/ui/ComingSoon";

// Route: /datasets/:id/assistant   (FR-07, FR-08)
export default function AIAssistantPage() {
  const { id } = useParams();

  return (
    <>
      <PageHeader
        title="AI Data Assistant"
        description={`Dataset ID: ${id}`}
        backTo={{
          to: `/datasets/${encodeURIComponent(id)}`,
          label: "Back to Dataset",
        }}
      />
      <ComingSoon
        title="Ask questions about your dataset"
        planned="Planned: Days 9 and 10"
        items={[
          "Answers grounded in verified statistics from this dataset",
          "Unsupported questions are declined, not guessed",
          "Chat history saved per dataset",
        ]}
      />
    </>
  );
}
