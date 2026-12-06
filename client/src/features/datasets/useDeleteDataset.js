import { useCallback } from "react";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { deleteDataset } from "../../services/api";
import { clearActiveDatasetId } from "../../utils/activeDataset";

/** Delete flow for datasets. `onDeleted(dataset)` runs after the server confirmed the deletion. */
export function useDeleteDataset(onDeleted) {
  const remove = useCallback((dataset) => deleteDataset(dataset.datasetId), []);
  const done = useCallback(
    (dataset) => {
      clearActiveDatasetId(dataset.datasetId); // the sidebar must not point at a deleted dataset
      onDeleted?.(dataset);
    },
    [onDeleted],
  );
  return useDeleteFlow(remove, done);
}
