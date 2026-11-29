import { useParams } from "react-router-dom";
import ComingSoon from "../components/ui/ComingSoon";
import DatasetScope from "../features/datasets/DatasetScope";

// Route: /datasets/:id/assistant   (FR-07, FR-08)
export default function AIAssistantPage() {
  const { id } = useParams();

  return (
    <DatasetScope id={id} title="AI Data Assistant">
      <ComingSoon
        title="Ask questions about your dataset"
        planned="Planned: Days 9 and 10"
        items={[
          "Answers grounded in verified statistics from this dataset",
          "Unsupported questions are declined, not guessed",
          "Chat history saved per dataset",
        ]}
      />
    </DatasetScope>
  );
}
