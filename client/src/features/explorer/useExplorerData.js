import { useCallback, useEffect, useMemo, useState } from "react";
import { getDatasetColumns, getDatasetRows } from "../../services/api";

// Data hooks of the Data Explorer. Both ignore answers to outdated requests and derive their
// loading state from "which request has been answered", so no state is set inside an effect.

/**
 * One page of rows for the given request parameters (buildRowsParams). `waiting` is true while
 * the data on screen belongs to an older request, so the table can dim instead of flashing.
 */
export function useExplorerRows(datasetId, params) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: null, data: null, error: null });
  const requestKey = useMemo(() => `${attempt}|${JSON.stringify(params)}`, [attempt, params]);

  useEffect(() => {
    let ignore = false;
    getDatasetRows(datasetId, params).then(
      (data) => {
        if (!ignore) setResult({ key: requestKey, data, error: null });
      },
      (error) => {
        if (!ignore) setResult((previous) => ({ key: requestKey, data: previous.data, error }));
      },
    );
    return () => {
      ignore = true;
    };
  }, [datasetId, params, requestKey]);

  const answered = result.key === requestKey;
  const status = !answered ? "loading" : result.error ? "error" : "success";
  return {
    status,
    data: result.data,
    error: answered ? result.error : null,
    waiting: !answered,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  };
}

/**
 * Column details (GET /columns). Nothing is requested until `wanted` is true, because the
 * server re-reads the whole file for it: the Columns tab and the filter form ask for it.
 */
export function useColumnProfile(datasetId, wanted) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ attempt: -1, data: null, error: null });

  useEffect(() => {
    if (!wanted) return undefined;
    let ignore = false;
    getDatasetColumns(datasetId).then(
      (data) => {
        if (!ignore) setResult({ attempt, data, error: null });
      },
      (error) => {
        if (!ignore) setResult({ attempt, data: null, error });
      },
    );
    return () => {
      ignore = true;
    };
  }, [datasetId, wanted, attempt]);

  const answered = result.attempt === attempt;
  const status = !wanted ? "idle" : !answered ? "loading" : result.error ? "error" : "success";
  return {
    status,
    data: answered ? result.data : null,
    error: answered ? result.error : null,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  };
}
