import { useParams } from "react-router-dom";
import DatasetScope from "../features/datasets/DatasetScope";
import AssistantPanel from "../features/assistant/AssistantPanel";

// Route: /datasets/:id/assistant   (FR-07, FR-08)
export default function AIAssistantPage() {
  const { id } = useParams();

  return (
    <DatasetScope id={id} title="AI Data Assistant">
      {/* key: another dataset always starts with a fresh assistant */}
      <AssistantPanel key={id} datasetId={id} />
    </DatasetScope>
  );
}
