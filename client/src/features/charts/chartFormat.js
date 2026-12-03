import { formatNumber, formatPercent } from "../analysis/analysisFormat.js";

// Display helpers for charts. Plain functions (node --test). Nothing here changes data:
// rounding and labels happen only for display.

// Blue first (the approved primary), then colours that stay distinguishable. Fixed hex values:
// they are drawn inside the SVG and into the exported PNG, where CSS variables do not exist.
export const CHART_COLORS = ["#2563EB", "#16A36A", "#F2B544", "#EF5350", "#8B5CF6", "#06B6D4", "#F97316", "#64748B", "#EC4899", "#84CC16"];
export const OTHER_COLOR = "#94A3B8";
export const AXIS_TEXT = "#475569";
export const GRID_COLOR = "#E8EDF5";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Axis tick: 12500 -> "12.5K", 2400 -> "2.4K"; below 1,000 the number keeps its precision; non-numbers -> "". */
export function formatAxisNumber(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  return Math.abs(value) >= 1000 ? compact.format(value) : formatNumber(value);
}

/** Shortens long category labels on an axis: "A very long label" -> "A very lon…". */
export function truncateLabel(label, max = 14) {
  const text = String(label ?? "");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Histogram bin label: "1,200 – 1,920". */
export function formatBinLabel(bin) {
  return `${formatNumber(bin.binStart)} – ${formatNumber(bin.binEnd)}`;
}

/** Colour of slice number i; the combined "Other" slice is always grey. */
export function sliceColor(slice, index) {
  return slice.isOther ? OTHER_COLOR : CHART_COLORS[index % CHART_COLORS.length];
}

/** Legend entries, shared by the on-screen legend and the exported PNG: [{ label, color }]. */
export function legendItems(chart) {
  if (chart.chartType === "pie") {
    return chart.data.map((slice, index) => ({
      label: `${slice.label} (${formatNumber(slice.value)}, ${formatPercent(slice.percent)})`,
      color: sliceColor(slice, index),
    }));
  }
  const r = chart.meta?.correlation?.status === "analyzed" ? ` (r = ${chart.meta.correlation.r.toFixed(2)})` : "";
  return chart.series.map((series) => ({ label: `${series.label}${chart.chartType === "scatter" ? r : ""}`, color: CHART_COLORS[0] }));
}

/** One line under the title: what was plotted and how many rows it used. */
export function chartSubtitle(chart, datasetLabel) {
  const meta = chart.meta ?? {};
  const parts = [];
  if (datasetLabel) parts.push(datasetLabel);
  if (chart.chartType === "scatter") parts.push(`${meta.pairCount} rows with both values`);
  else parts.push(`${meta.usedRecords} of ${meta.totalRecords} rows used`);
  if (chart.chartType === "line") parts.push(`grouped by ${meta.granularity}`);
  if (chart.chartType === "histogram") parts.push(`${meta.binCount} bins`);
  return parts.join(" · ");
}

/** Short facts shown under the chart (row use, skipped rows, hidden groups…). */
export function chartFacts(chart) {
  const meta = chart.meta ?? {};
  const facts = [];
  if (chart.chartType === "scatter") facts.push(`${formatNumber(meta.pairCount)} rows have both values; ${formatNumber(meta.skippedMissing)} rows were skipped (a value is missing).`);
  else facts.push(`${formatNumber(meta.usedRecords)} of ${formatNumber(meta.totalRecords)} rows used; ${formatNumber(meta.skippedMissing)} skipped because a needed value is missing.`);
  if (chart.chartType === "histogram") facts.push(`Values range from ${formatNumber(meta.min)} to ${formatNumber(meta.max)}; ${meta.binCount} equal-width bins of ${formatNumber(meta.binWidth)}.`);
  if (chart.chartType === "line" && meta.granularityMode === "auto") facts.push(`Granularity was chosen automatically from the date range (${meta.granularity}).`);
  if (chart.chartType === "scatter" && meta.correlation) {
    const c = meta.correlation;
    facts.push(
      c.status === "analyzed"
        ? `Pearson correlation r = ${c.r.toFixed(3)} (${c.strength}) over ${formatNumber(c.n)} rows. Correlation does not show cause and effect.`
        : `Correlation not calculated: ${c.reason === "NO_VARIANCE" ? "one column has the same value in every row" : c.reason === "TOO_FEW_PAIRS" ? `fewer than ${c.minPairs} complete pairs` : "the numbers are too large"}.`,
    );
  }
  return [...facts, ...(chart.notes ?? [])];
}

/**
 * Round axis bounds and ticks for bar-type charts. The axis always includes 0 (bar heights stay
 * honest) and ends on a round number: { domain: [0, 4000], ticks: [0, 1000, ..., 4000] }.
 * With { integer: true } (record counts) the step is a whole number of at least 1.
 */
export function niceAxis(min, max, { targetTicks = 5, integer = false } = {}) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { domain: ["auto", "auto"], ticks: undefined };
  let low = Math.min(0, min);
  let high = Math.max(0, max);
  if (high === low) high = low + 1;
  const rough = (high - low) / targetTicks;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / magnitude;
  let step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * magnitude;
  if (integer) step = Math.max(1, Math.ceil(step));
  low = Math.floor(low / step) * step;
  high = Math.ceil(high / step) * step;
  const count = Math.round((high - low) / step);
  const ticks = Array.from({ length: count + 1 }, (_, i) => Number((low + i * step).toPrecision(12)));
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks };
}

/** File name for a downloaded chart: "Sum of Revenue by Region" -> "sum-of-revenue-by-region.png". */
export function chartFileName(title) {
  const slug = String(title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `datalens-${slug || "chart"}.png`;
}
