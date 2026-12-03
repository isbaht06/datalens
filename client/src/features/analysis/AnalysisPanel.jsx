import { BarChart3, RefreshCw } from "lucide-react";
import { Suspense, lazy } from "react";
import { useSearchParams } from "react-router-dom";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import EmptyState from "../../components/ui/EmptyState";
import { formatUploadDate } from "../datasets/datasetProfile";
import { ErrorPanel, LoadingPanel } from "../datasets/StatePanels";
import AnalysisTabs from "./AnalysisTabs";
import OutliersView from "./OutliersView";
import QualityView from "./QualityView";
import StatisticsView from "./StatisticsView";
import { DEFAULT_TAB, chartColumns, hasOutlierResults, hasPatternResults, hasQualityResults, resolveTab } from "./tabRules";
import { useAnalysis } from "./useAnalysis";

// The chart libraries are large, so the two tabs that draw charts load on first use only.
const PatternsView = lazy(() => import("./PatternsView"));
const VisualizationExplorer = lazy(() => import("../charts/VisualizationExplorer"));

// Shown instead of a tab whose results are missing: analyses saved on Day 5 have statistics only.
function RerunNotice({ what, onRerun, running }) {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-ink">
        This analysis was saved before {what} existed. Re-run the analysis to add it. Your data and earlier results are kept.
      </p>
      <Button size="sm" icon={RefreshCw} loading={running} onClick={onRerun}>
        Re-run analysis
      </Button>
    </Card>
  );
}

// The Analysis screen content: loading, never analyzed, running, error and result states,
// with Statistics, Data Quality, Patterns & Trends, Outliers and Visualizations tabs
// (tab kept in the URL as ?tab=).
// Rendered inside DatasetScope, so the dataset is known to exist.
export default function AnalysisPanel({ datasetId }) {
  const { stored, run, start, neverAnalyzed, analysis } = useAnalysis(datasetId);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = resolveTab(searchParams.get("tab"));
  const running = run.status === "running";

  const changeTab = (next) =>
    setSearchParams(next === DEFAULT_TAB ? {} : { tab: next }, { replace: true });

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
            description="Run the analysis to calculate statistics, missing values, duplicate rows, outliers, correlations, trends and patterns. It reads the original uploaded file, so the results match your data exactly."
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

  const { results } = analysis;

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

      <AnalysisTabs active={tab} onChange={changeTab} />
      <div id="analysis-tabpanel" role="tabpanel" aria-labelledby={`analysis-tab-${tab}`} className="space-y-6">
        {tab === "statistics" && <StatisticsView statistics={results.statistics} />}
        {tab === "quality" &&
          (hasQualityResults(results) ? (
            <QualityView missing={results.missing} duplicates={results.duplicates} />
          ) : (
            <RerunNotice what="missing-value and duplicate checks" onRerun={start} running={running} />
          ))}
        {tab === "patterns" &&
          (hasPatternResults(results) ? (
            <Suspense fallback={<LoadingPanel label="Loading charts…" />}>
              <PatternsView correlations={results.correlations} trends={results.trends} patterns={results.patterns} />
            </Suspense>
          ) : (
            <RerunNotice what="correlation, trend and pattern analysis" onRerun={start} running={running} />
          ))}
        {tab === "outliers" &&
          (hasOutlierResults(results) ? (
            <OutliersView outliers={results.outliers} />
          ) : (
            <RerunNotice what="outlier detection" onRerun={start} running={running} />
          ))}
        {/* Charts are calculated on demand from the file, so this tab works for every saved version. */}
        {tab === "visualizations" && (
          <Suspense fallback={<LoadingPanel label="Loading charts…" />}>
            <VisualizationExplorer key={datasetId} datasetId={datasetId} columns={chartColumns(results)} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
