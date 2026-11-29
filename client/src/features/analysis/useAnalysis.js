import { useCallback, useState } from "react";
import { useAsyncData } from "../../hooks/useAsyncData";
import { getAnalysis, runAnalysis } from "../../services/api";

// Loads the newest stored analysis of a dataset and can start a new run.
//   stored:  the GET result. An ANALYSIS_NOT_FOUND error means "never analyzed" (not a failure).
//   run:     idle | running | done | error, for the analysis started from this page.
//   analysis: what to show: the result of this page's run, otherwise the stored one.
export function useAnalysis(datasetId) {
  const load = useCallback(() => getAnalysis(datasetId), [datasetId]);
  const stored = useAsyncData(load);
  const [run, setRun] = useState({ status: "idle", analysis: null, error: null });

  const start = useCallback(async () => {
    setRun((previous) => ({ ...previous, status: "running", error: null }));
    try {
      const analysis = await runAnalysis(datasetId);
      setRun({ status: "done", analysis, error: null });
    } catch (error) {
      setRun((previous) => ({ ...previous, status: "error", error }));
    }
  }, [datasetId]);

  const neverAnalyzed = stored.status === "error" && stored.error?.code === "ANALYSIS_NOT_FOUND";
  return {
    stored,
    run,
    start,
    neverAnalyzed,
    analysis: run.analysis ?? stored.data,
  };
}
