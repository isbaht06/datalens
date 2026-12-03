import { LineChart as LineIcon, Link2, Tags } from "lucide-react";
import { useMemo, useState } from "react";
import ChartPanel from "../charts/ChartPanel";
import { cardClass } from "../datasets/styles";
import { formatNumber, formatPercent } from "./analysisFormat";
import {
  GRANULARITY_WORDS, TREND_WORDS, buildCorrelationMatrix, comparisonSentence, correlationSentence, heatColor, proportionWidth, skipReasonText, trendSentence, trendToChart,
} from "./patternFormat";

// Patterns & Trends tab (FR-05): correlation, date trends and category patterns, from
// results.correlations, results.trends and results.patterns. Every number comes from the API
// result; nothing is predicted and no cause is claimed. Unsupported analyses say why.

const TH = "py-2 pr-4 font-medium whitespace-nowrap";
const TD = "py-2 pr-4 whitespace-nowrap";

function Section({ id, icon: Icon, title, intro, children }) {
  return (
    <section className={cardClass} aria-labelledby={id}>
      <h2 id={id} className="flex items-center gap-2 text-base font-semibold text-ink">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" /> {title}
      </h2>
      {intro && <p className="mb-4 mt-1 text-xs text-muted">{intro}</p>}
      {children}
    </section>
  );
}

const Unsupported = ({ children }) => <p className="rounded-xl bg-app-bg p-4 text-sm text-ink">{children}</p>;

// ---------------- correlation ----------------

function CorrelationSection({ correlations }) {
  const matrix = useMemo(() => buildCorrelationMatrix(correlations), [correlations]);
  const analyzed = correlations.pairs.filter((pair) => pair.status === "analyzed");
  const skipped = correlations.pairs.filter((pair) => pair.status === "skipped");

  return (
    <Section
      id="correlation-heading"
      icon={Link2}
      title="Correlation between numeric columns"
      intro="Pearson correlation (r) runs from -1 to +1 and measures how closely two columns move together in a straight line. It does not show that one column causes another, and a few extreme values can change it a lot."
    >
      {correlations.pairs.length === 0 ? (
        <Unsupported>
          {correlations.measureCount < 2
            ? "Correlation needs at least two numeric columns (IDs and codes are not counted). This dataset has fewer."
            : "No pair of numeric columns could be compared."}
        </Unsupported>
      ) : (
        <div className="space-y-5">
          <div className="overflow-x-auto">
            <table className="text-sm">
              <caption className="sr-only">Pearson correlation matrix of the numeric columns</caption>
              <thead>
                <tr>
                  <td />
                  {matrix.columns.map((column) => (
                    <th key={column.index} scope="col" className="max-w-32 truncate px-2 pb-2 text-left text-xs font-medium text-muted" title={column.name}>{column.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.rows.map((row) => (
                  <tr key={row.column.index}>
                    <th scope="row" className="max-w-40 truncate py-1 pr-3 text-left text-xs font-medium text-ink" title={row.column.name}>{row.column.name}</th>
                    {row.cells.map((cell) => {
                      if (cell.kind === "self") return <td key={cell.column.index} className="h-10 min-w-16 rounded bg-app-bg px-2 text-center text-xs text-muted">1</td>;
                      if (cell.kind === "skipped") {
                        return <td key={cell.column.index} className="h-10 min-w-16 px-2 text-center text-xs text-muted" title={`Not calculated: ${skipReasonText(cell.reason)}`}>n/a</td>;
                      }
                      return (
                        <td key={cell.column.index} className="h-10 min-w-16 rounded px-2 text-center text-xs font-semibold text-ink" style={{ backgroundColor: heatColor(cell.r) }} title={`${row.column.name} and ${cell.column.name}: r = ${cell.r.toFixed(3)} (${cell.strength}), ${formatNumber(cell.n)} rows`}>
                          {cell.r.toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted">Blue: the columns rise together. Red: one rises as the other falls. Darker means closer to -1 or +1. n/a: not calculated.</p>
          </div>

          {analyzed.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-ink">Strongest relationships</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">
                {analyzed.slice(0, 5).map((pair) => (
                  <li key={`${pair.aIndex}-${pair.bIndex}`}>{correlationSentence(pair)}</li>
                ))}
              </ul>
            </div>
          )}

          {(skipped.length > 0 || correlations.skippedColumns.length > 0) && (
            <div className="text-xs text-muted">
              <p className="font-semibold text-ink">Not calculated</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {skipped.map((pair) => (
                  <li key={`${pair.aIndex}-${pair.bIndex}`}>{pair.aName} and {pair.bName}: {skipReasonText(pair.reason)}.</li>
                ))}
                {correlations.skippedColumns.map((column) => (
                  <li key={column.index}>{column.name}: {skipReasonText(column.reason)}.</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-muted">Each pair uses only the rows where both values are present (at least {correlations.minPairs} are needed).</p>
        </div>
      )}
    </Section>
  );
}

// ---------------- trends ----------------

function TrendCard({ dateColumn }) {
  const analyzedSeries = dateColumn.series.filter((series) => series.status === "analyzed");
  const [key, setKey] = useState(analyzedSeries[0]?.key);
  const series = analyzedSeries.find((candidate) => candidate.key === key) ?? analyzedSeries[0];
  const chart = series ? trendToChart(dateColumn, series) : null;

  return (
    <div className="space-y-4 rounded-xl border border-line p-4">
      <div>
        <h3 className="text-sm font-semibold text-ink">{GRANULARITY_WORDS[dateColumn.granularity]} trends by {dateColumn.name}</h3>
        <p className="mt-1 text-xs text-muted">
          {dateColumn.firstPeriod} to {dateColumn.lastPeriod} · {dateColumn.populatedPeriods} periods with data
          {dateColumn.emptyPeriods > 0 ? ` · ${dateColumn.emptyPeriods} without data (gaps, not zero)` : ""}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Direction of each series over time</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className={TH}>Series</th>
              <th scope="col" className={TH}>Direction</th>
              <th scope="col" className={TH}>First</th>
              <th scope="col" className={TH}>Last</th>
              <th scope="col" className={TH}>Change</th>
            </tr>
          </thead>
          <tbody>
            {dateColumn.series.map((row) => (
              <tr key={row.key} className="border-b border-line last:border-0">
                <th scope="row" className="py-2 pr-4 font-medium text-ink">{row.label}</th>
                {row.trend ? (
                  <>
                    <td className={TD}>{TREND_WORDS[row.trend.direction]}</td>
                    <td className={TD}>{formatNumber(row.trend.firstValue)}</td>
                    <td className={TD}>{formatNumber(row.trend.lastValue)}</td>
                    <td className={TD}>{row.trend.changePercent === null ? "—" : formatPercent(row.trend.changePercent)}</td>
                  </>
                ) : (
                  <td colSpan={4} className="py-2 pr-4 text-xs text-muted">Not analyzed: {skipReasonText(row.reason)}.</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {series && (
        <div className="space-y-3">
          <label className="block max-w-xs">
            <span className="block text-xs font-semibold text-ink">Show series</span>
            <select className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary" value={series.key} onChange={(e) => setKey(e.target.value)}>
              {analyzedSeries.map((option) => (
                <option key={option.key} value={option.key}>{option.label}</option>
              ))}
            </select>
          </label>
          <p className="text-sm text-ink" aria-live="polite">{trendSentence(series, dateColumn)}</p>
          <ChartPanel key={`${dateColumn.index}-${series.key}`} chart={chart} />
        </div>
      )}
    </div>
  );
}

function TrendSection({ trends }) {
  const analyzed = trends.dateColumns.filter((column) => column.status === "analyzed");
  const skipped = [...trends.dateColumns.filter((column) => column.status === "skipped"), ...trends.skippedColumns];
  return (
    <Section
      id="trends-heading"
      icon={LineIcon}
      title="Trends over time"
      intro="Rows are grouped by day, month or year (chosen from the date range). A trend describes what already happened in the data; it is not a forecast. Periods without data are gaps and are never counted as zero."
    >
      {trends.status === "unsupported" && analyzed.length === 0 ? (
        <Unsupported>
          No trend could be calculated: {skipReasonText(trends.reason)}.
          {skipped.length > 0 && ` (${skipped.map((column) => `${column.name}: ${skipReasonText(column.reason)}`).join("; ")})`}
        </Unsupported>
      ) : (
        <div className="space-y-4">
          {analyzed.map((dateColumn) => (
            <TrendCard key={dateColumn.index} dateColumn={dateColumn} />
          ))}
          {skipped.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
              {skipped.map((column) => (
                <li key={column.index}>{column.name}: not analyzed, {skipReasonText(column.reason)}.</li>
              ))}
            </ul>
          )}
          {trends.omittedMeasures > 0 && (
            <p className="text-xs text-muted">Only the first 5 numeric columns are trended here. Use the Visualizations tab for the other {trends.omittedMeasures}.</p>
          )}
        </div>
      )}
    </Section>
  );
}

// ---------------- category patterns ----------------

function Frequency({ category }) {
  const max = category.topValues[0]?.count ?? 0;
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-ink">{category.name}</h3>
      <p className="mb-2 text-xs text-muted">{category.distinctCount} different values in {formatNumber(category.validCount)} rows</p>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Most frequent values of {category.name}</caption>
        <tbody>
          {category.topValues.map((item) => (
            <tr key={item.value} className="border-b border-line last:border-0">
              <th scope="row" className="max-w-40 truncate py-1.5 pr-3 font-medium text-ink" title={item.value}>{item.value}</th>
              <td className="py-1.5 pr-3 tabular-nums">{formatNumber(item.count)}</td>
              <td className="py-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-12 shrink-0 text-xs tabular-nums text-muted">{formatPercent(item.percent)}</span>
                  <div className="h-2 w-24 shrink-0 rounded-full bg-line" aria-hidden="true"><div className="h-2 rounded-full bg-primary" style={{ width: `${proportionWidth(item.count, max)}%` }} /></div>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {category.otherCount > 0 && <p className="mt-1 text-xs text-muted">{formatNumber(category.otherCount)} more rows have other values.</p>}
    </div>
  );
}

function Comparison({ comparison }) {
  if (comparison.status === "skipped") {
    return (
      <p className="text-xs text-muted">
        {comparison.measureName} by {comparison.categoryName}: not compared, {skipReasonText(comparison.reason)}.
      </p>
    );
  }
  const max = Math.max(...comparison.groups.map((group) => group.mean));
  return (
    <div className="min-w-0 rounded-xl border border-line p-4">
      <h3 className="text-sm font-semibold text-ink">Average {comparison.measureName} by {comparison.categoryName}</h3>
      <p className="mb-2 mt-1 text-xs text-ink">{comparisonSentence(comparison)}</p>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Average {comparison.measureName} for each {comparison.categoryName}</caption>
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            <th scope="col" className={TH}>{comparison.categoryName}</th>
            <th scope="col" className={TH}>Rows</th>
            <th scope="col" className={TH}>Average</th>
          </tr>
        </thead>
        <tbody>
          {comparison.groups.map((group) => (
            <tr key={group.value} className="border-b border-line last:border-0">
              <th scope="row" className="max-w-40 truncate py-1.5 pr-3 font-medium text-ink" title={group.value}>{group.value}</th>
              <td className="py-1.5 pr-3 tabular-nums">{formatNumber(group.count)}</td>
              <td className="py-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-20 shrink-0 tabular-nums">{formatNumber(group.mean)}</span>
                  <div className="h-2 w-20 shrink-0 rounded-full bg-line" aria-hidden="true"><div className="h-2 rounded-full bg-primary" style={{ width: `${proportionWidth(group.mean, max)}%` }} /></div>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {comparison.omittedGroups > 0 && <p className="mt-1 text-xs text-muted">{comparison.omittedGroups} more groups with lower averages are not shown.</p>}
      <p className="mt-1 text-xs text-muted">Based on {formatNumber(comparison.usedRecords)} rows with both values.</p>
    </div>
  );
}

function CategorySection({ patterns }) {
  return (
    <Section
      id="categories-heading"
      icon={Tags}
      title="Category patterns"
      intro="How often each value occurs, and how the average of each numeric column differs between groups. The differences are descriptive: they are not tested for significance and do not show cause."
    >
      {patterns.categories.length === 0 ? (
        <Unsupported>
          No category column could be summarized.
          {patterns.skippedColumns.length > 0 && ` (${patterns.skippedColumns.map((column) => `${column.name}: ${skipReasonText(column.reason)}`).join("; ")})`}
        </Unsupported>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            {patterns.categories.map((category) => (
              <Frequency key={category.index} category={category} />
            ))}
          </div>

          {patterns.comparisons.length > 0 ? (
            <div className="space-y-3">
              <div className="grid gap-4 lg:grid-cols-2">
                {patterns.comparisons.map((comparison) => (
                  <Comparison key={`${comparison.categoryIndex}-${comparison.measureIndex}`} comparison={comparison} />
                ))}
              </div>
              {patterns.omittedCombinations > 0 && (
                <p className="text-xs text-muted">
                  Showing the first {patterns.maxComparisons} of {patterns.totalCombinations} combinations (in column order). {patterns.omittedCombinations} are not shown; use the Visualizations tab to chart any other combination.
                </p>
              )}
            </div>
          ) : (
            <Unsupported>There is no numeric column to compare between groups, so only value counts are shown.</Unsupported>
          )}

          {patterns.skippedColumns.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
              {patterns.skippedColumns.map((column) => (
                <li key={column.index}>{column.name}: not summarized, {skipReasonText(column.reason)}.</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Section>
  );
}

export default function PatternsView({ correlations, trends, patterns }) {
  return (
    <div className="space-y-6">
      <CorrelationSection correlations={correlations} />
      <TrendSection trends={trends} />
      <CategorySection patterns={patterns} />
    </div>
  );
}
