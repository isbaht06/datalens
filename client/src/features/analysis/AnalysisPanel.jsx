import { BarChart3, RefreshCw } from "lucide-react";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import EmptyState from "../../components/ui/EmptyState";
import { formatUploadDate } from "../datasets/datasetProfile";
import { ErrorPanel, LoadingPanel } from "../datasets/StatePanels";
import StatisticsView from "./StatisticsView";
import { useAnalysis } from "./useAnalysis";

// The Analysis screen content: loading, never analyzed, running, error and result states.
// Rendered inside DatasetScope, so the dataset is known to exist.
export default function AnalysisPanel({ datasetId }) {
  const { stored, run, start, neverAnalyzed, analysis } = useAnalysis(datasetId);
  const running = run.status === "running";

  // First load of an earlier result.
  if (stored.status === "loading" && !analysis && !running) {
    return <LoadingPanel label="Loading analysis…" />;
  }

  // The stored result could not be loaded for a reason other than "never analyzed".
  if (stored.status === "error" && !neverAnalyzed && !analysis) {
    return <ErrorPanel title="Could not load the analysis" error={stored.error} onRetry={stored.reload} />;
  }

  // Never analyzed (or the first run is in progress or failed).
  if (!analysis) {
    if (running) return <LoadingPanel label="Analyzing your dataset… this can take a few seconds for large files." />;
    return (
      <>
        {run.status === "error" && (
          <div className="mb-4">
            <ErrorPanel title="The analysis failed" error={run.error} onRetry={start} />
          </div>
        )}
        <Card>
          <EmptyState
            icon={BarChart3}
            title="This dataset has not been analyzed yet"
            description="Run the analysis to calculate statistics for every column. It reads the original uploaded file, so the results match your data exactly."
            action={
              <Button onClick={start} icon={BarChart3}>
                Run analysis
              </Button>
            }
          />
        </Card>
      </>
    );
  }

  // A result exists (stored, or just calculated).
  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          {running
            ? "Analyzing again…"
            : `Version ${analysis.version} · calculated ${formatUploadDate(analysis.computedAt)}`}
        </p>
        <Button variant="secondary" size="sm" icon={RefreshCw} loading={running} onClick={start}>
          Re-run analysis
        </Button>
      </Card>

      {run.status === "error" && (
        <ErrorPanel title="The new analysis failed. The previous result is shown below." error={run.error} onRetry={start} />
      )}

      <StatisticsView statistics={analysis.results.statistics} />
    </div>
  );
}
