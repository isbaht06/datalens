import { useCallback } from "react";
import { useAsyncData } from "../../hooks/useAsyncData";
import { getDataset, getDatasetRows, getDatasets } from "../../services/api";

// Thin wrappers around useAsyncData: each builds a stable loader for its parameters.
// When a parameter changes, a new request starts and answers to the old one are ignored.

export function useDataset(id) {
  const load = useCallback(() => getDataset(id), [id]);
  return useAsyncData(load);
}

export function useDatasetRows(id, page, limit) {
  const load = useCallback(
    () => getDatasetRows(id, { page, limit }),
    [id, page, limit],
  );
  return useAsyncData(load);
}

export function useDatasetList(page, limit) {
  const load = useCallback(() => getDatasets({ page, limit }), [page, limit]);
  return useAsyncData(load);
}
