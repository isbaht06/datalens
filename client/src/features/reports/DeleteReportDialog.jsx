import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { describeDeleteError } from "../../utils/deleteRules";

// Confirmation for deleting a report. `flow` comes from useDeleteReport.
export default function DeleteReportDialog({ flow }) {
  if (flow.target === null) return null;
  return (
    <ConfirmDialog
      title="Delete this report?"
      busy={flow.busy}
      error={flow.error ? describeDeleteError(flow.error, "report") : null}
      onConfirm={flow.confirm}
      onCancel={flow.cancel}
    >
      <p>
        <strong className="wrap-anywhere">{flow.target.title}</strong> and its PDF file will be permanently deleted.
        The dataset and its analysis are not affected.
      </p>
    </ConfirmDialog>
  );
}
