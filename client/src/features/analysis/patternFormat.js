import { formatNumber, formatPercent } from "./analysisFormat.js";

// Display helpers for the Patterns & Trends tab. Plain functions (node --test).
// They turn stored Day 7 results into text, matrix cells and a chart object. No data is created.

const SKIP_REASONS = {
  TOO_FEW_PAIRS: "fewer than 5 rows have both values",
  NO_VARIANCE: "one of the columns has the same value in every row",
  NON_FINITE: "the numbers are too large to calculate safely",
  COLUMN_LIMIT: "only the first columns are analyzed to keep results readable",
  INSUFFICIENT_PERIODS: "fewer than 4 periods contain data",
  TOO_MANY_PERIODS: "the data has too many periods to summarize",
  NO_VALID_DATES: "no valid dates were found",
  NO_DATE_COLUMN: "no column contains dates (they must be written like 2024-03-15)",
  NO_USABLE_DATE_COLUMN: "no date column has enough periods with data",
  SINGLE_VALUE: "every row has the same value",
  HIGH_CARDINALITY: "it has more than 25 different values",
  IDENTIFIER: "it looks like an ID or code, not a category",
  NOT_ENOUGH_GROUPS: "fewer than 2 groups have values",
};

/** Plain-language reason for a skip code. Unknown codes are shown as they are. */
export const skipReasonText = (reason) => SKIP_REASONS[reason] ?? String(reason ?? "not available");

export const GRANULARITY_WORDS = { day: "Daily", month: "Monthly", year: "Yearly" };

// ---- correlation ----

/**
 * Square matrix of the analyzed columns for the heat table.
 * @returns {{ columns: Array<{index, name}>, rows: Array<{column, cells: Array<object>}> }}
 *   cell kinds: "self" (the diagonal), "pair" (r, n, strength) and "skipped" (reason)
 */
export function buildCorrelationMatrix(correlations) {
  const lookup = new Map();
  for (const pair of correlations.pairs) {
    lookup.set(`${pair.aIndex}:${pair.bIndex}`, pair);
    lookup.set(`${pair.bIndex}:${pair.aIndex}`, pair);
  }
  const rows = correlations.columns.map((rowColumn) => ({
    column: rowColumn,
    cells: correlations.columns.map((column) => {
      if (column.index === rowColumn.index) return { kind: "self", column };
      const pair = lookup.get(`${rowColumn.index}:${column.index}`);
      if (!pair) return { kind: "skipped", column, reason: "NO_VARIANCE" };
      return pair.status === "analyzed"
        ? { kind: "pair", column, r: pair.r, n: pair.n, strength: pair.strength }
        : { kind: "skipped", column, reason: pair.reason, n: pair.n };
    }),
  }));
  return { columns: correlations.columns, rows };
}

/** Background colour of a matrix cell: blue for positive r, red for negative, stronger = darker. */
export function heatColor(r) {
  const alpha = (0.1 + 0.6 * Math.min(1, Math.abs(r))).toFixed(2);
  return r >= 0 ? `rgba(37, 99, 235, ${alpha})` : `rgba(239, 83, 80, ${alpha})`;
}

/** "Visits and Signups: very strong positive relationship (r = 0.999, 10 rows)". */
export function correlationSentence(pair) {
  const direction = pair.direction === "negative" ? "negative" : "positive";
  const kind = pair.strength === "negligible" ? "negligible relationship" : `${pair.strength} ${direction} relationship`;
  return `${pair.aName} and ${pair.bName}: ${kind} (r = ${pair.r.toFixed(3)}, ${formatNumber(pair.n)} rows)`;
}

// ---- trends ----

export const TREND_WORDS = { rising: "Rising", falling: "Falling", flat: "Flat", unclear: "No clear pattern" };

/** One or two sentences that describe a trend without predicting anything. */
export function trendSentence(series, dateColumn) {
  const { trend } = series;
  const span = `${dateColumn.firstPeriod} to ${dateColumn.lastPeriod}`;
  const moved = `from ${formatNumber(trend.firstValue)} to ${formatNumber(trend.lastValue)}`;
  const percent = trend.changePercent === null ? "" : ` (${trend.change >= 0 ? "+" : ""}${formatPercent(trend.changePercent)})`;
  const fit = trend.r2 === null ? "" : ` R² = ${trend.r2.toFixed(2)}.`;
  switch (trend.direction) {
    case "rising":
    case "falling":
      return `${TREND_WORDS[trend.direction]}: from ${span}, ${series.label} went ${moved}${percent}. A straight line fits the periods well.${fit}`;
    case "flat":
      return `Flat: from ${span}, ${series.label} stayed about the same (${moved}). The fitted line changes by less than 5% of the typical value.`;
    default:
      return `No clear pattern: ${series.label} moves up and down from ${span} (${moved}${percent}) without following a straight line.${fit}`;
  }
}

/** A line-chart object (same shape as the chart API) built from a stored trend series. */
export function trendToChart(dateColumn, series) {
  const populated = series.points.filter((point) => point.value !== null).length;
  return {
    chartType: "line",
    title: `${series.label} by ${dateColumn.granularity}`,
    x: { index: dateColumn.index, name: dateColumn.name, type: "date" },
    y: null,
    aggregation: series.aggregation,
    data: series.points,
    series: [{ key: "value", label: series.label }],
    meta: {
      usedRecords: series.usedRecords,
      totalRecords: series.usedRecords,
      skippedMissing: 0,
      granularity: dateColumn.granularity,
      granularityMode: dateColumn.granularityMode,
      periodCount: populated,
      emptyPeriods: dateColumn.emptyPeriods,
    },
    notes:
      dateColumn.emptyPeriods > 0
        ? [`${dateColumn.emptyPeriods} ${dateColumn.granularity}(s) have no data. They are shown as gaps, not as zero.`]
        : [],
  };
}

// ---- category comparisons ----

/** "Highest: South (average 3,367, 3 rows). Lowest: West (average 1,800, 2 rows)." */
export function comparisonSentence(comparison) {
  const { highest, lowest } = comparison;
  return `Highest average: ${highest.value} (${formatNumber(highest.mean)}, ${formatNumber(highest.count)} rows). Lowest: ${lowest.value} (${formatNumber(lowest.mean)}, ${formatNumber(lowest.count)} rows).`;
}

/** Width in percent for a proportional bar; negative values and zero maxima draw no bar. */
export function proportionWidth(value, max) {
  if (!(max > 0) || !(value > 0)) return 0;
  return Math.min(100, (value / max) * 100);
}

