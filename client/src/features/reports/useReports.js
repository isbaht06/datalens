import { useCallback, useEffect, useReducer, useRef } from "react";
import { useAsyncData } from "../../hooks/useAsyncData";
import { generateReport, getAnalysis, getReport, getReports } from "../../services/api";

// Thin wrappers around useAsyncData and the generate action for the Reports screens.
// When a parameter changes a new request starts and answers to the old one are ignored.

/** The newest saved analysis of a dataset (rejects with ANALYSIS_NOT_FOUND when never analyzed). */
export function useSavedAnalysis(datasetId) {
  const load = useCallback(() => getAnalysis(datasetId), [datasetId]);
  return useAsyncData(load);
}

/** One page of the report history (all datasets, or one when datasetId is given). `refreshKey` reloads it. */
export function useReportList({ datasetId, page, limit, refreshKey = 0 }) {
  // refreshKey only changes the loader identity so useAsyncData runs again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => getReports({ datasetId, page, limit }), [datasetId, page, limit, refreshKey]);
  return useAsyncData(load);
}

export function useReport(reportId) {
  const load = useCallback(() => getReport(reportId), [reportId]);
  return useAsyncData(load);
}

const IDLE = { status: "idle", report: null, error: null };
function reducer(state, action) {
  switch (action.type) {
    case "start":
      return { status: "generating", report: null, error: null };
    case "done":
      return { status: "success", report: action.report, error: null };
    case "fail":
      return { status: "error", report: null, error: action.error };
    default:
      return IDLE;
  }
}

/**
 * The generate action with its screen state: idle -> generating -> success | error.
 * A second request while one is running is ignored (no duplicate reports), and an answer that
 * arrives after the screen was left or reset is dropped.
 */
export function useGenerateReport(datasetId) {
  const [state, dispatch] = useReducer(reducer, IDLE);
  const token = useRef(0);
  const running = useRef(false);

  useEffect(() => {
    // Leaving the screen invalidates any request still in flight.
    return () => {
      token.current += 1;
    };
  }, []);

  const run = useCallback(
    async (body) => {
      if (running.current) return null;
      running.current = true;
      const mine = ++token.current;
      dispatch({ type: "start" });
      try {
        const report = await generateReport(datasetId, body);
        if (mine === token.current) dispatch({ type: "done", report });
        return report;
      } catch (error) {
        if (mine === token.current) dispatch({ type: "fail", error });
        return null;
      } finally {
        running.current = false;
      }
    },
    [datasetId],
  );

  const reset = useCallback(() => {
    token.current += 1;
    dispatch({ type: "reset" });
  }, []);

  return { ...state, run, reset };
}
