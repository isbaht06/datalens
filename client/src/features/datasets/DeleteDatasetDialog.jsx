import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { describeDeleteError } from "../../utils/deleteRules";
import { datasetLabel } from "./datasetProfile";

// Confirmation for deleting a dataset. `flow` comes from useDeleteDataset.
export default function DeleteDatasetDialog({ flow }) {
  if (flow.target === null) return null;
  return (
    <ConfirmDialog
      title="Delete this dataset?"
      busy={flow.busy}
      error={flow.error ? describeDeleteError(flow.error, "dataset") : null}
      onConfirm={flow.confirm}
      onCancel={flow.cancel}
    >
      <p>
        <strong className="wrap-anywhere">{datasetLabel(flow.target)}</strong> and everything built from it will be
        permanently deleted: the uploaded file, saved analyses, AI conversations, and generated reports with their PDF files.
        This cannot be undone.
      </p>
    </ConfirmDialog>
  );
}
