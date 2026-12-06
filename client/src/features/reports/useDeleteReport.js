import { useCallback } from "react";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { deleteReport } from "../../services/api";

/** Delete flow for reports. `onDeleted(report)` runs after the server confirmed the deletion. */
export function useDeleteReport(onDeleted) {
  const remove = useCallback((report) => deleteReport(report.reportId), []);
  return useDeleteFlow(remove, onDeleted);
}
