import { AGGREGATION_LABELS, CHART_TYPES, buildChartParams, validateSelection } from "../charts/chartRules.js";

// Rules and wording for the Reports screens. Plain functions (tested with node --test). They MIRROR
// the server (server/src/services/reports/reportRequest.js and reportService.js) so a wrong choice
// is explained before a request is sent; the server stays the authority and re-checks everything.

export const MAX_REPORT_CHARTS = 6;
export const MAX_TITLE_CHARS = 120;

// The sections, in the order they appear in the PDF. `needs` are the saved-analysis results a
// section is built from (an analysis saved before Day 6/7 lacks some of them).
export const REPORT_SECTIONS = Object.freeze([
  { key: "overview", label: "Overview", description: "Dataset size, file details and the column list.", needs: [] },
  { key: "statistics", label: "Statistics", description: "Numeric, category, date and true/false column statistics.", needs: ["statistics"] },
  { key: "quality", label: "Data Quality", description: "Missing values and duplicate rows.", needs: ["missing", "duplicates"] },
  { key: "patterns", label: "Patterns & Trends", description: "Category comparisons, correlations and trends over time.", needs: ["patterns", "trends", "correlations"] },
  { key: "outliers", label: "Outliers", description: "Potential outliers found with the IQR rule.", needs: ["outliers"] },
  { key: "charts", label: "Charts", description: "The charts you pick below, drawn from your real data.", needs: [] },
  { key: "aiSummary", label: "AI Summary", description: "A short summary written by Gemini, clearly labelled as AI text.", needs: [] },
]);

// What a new report includes unless the user changes it (the AI summary is always opt-in).
export const DEFAULT_SECTIONS = Object.freeze(["overview", "statistics", "quality", "patterns", "outliers"]);

const ORDER = REPORT_SECTIONS.map((section) => section.key);
export const sectionLabel = (key) => REPORT_SECTIONS.find((section) => section.key === key)?.label ?? key;
export const sectionLabels = (keys) => (keys ?? []).map(sectionLabel);

/** Every section with `available` (true/false) and, when false, the reason. `results` = saved analysis results. */
export function availableSections(results) {
  return REPORT_SECTIONS.map((section) => {
    const missing = section.needs.some((key) => !results?.[key]);
    return {
      ...section,
      available: !missing,
      reason: missing ? "The saved analysis is too old for this section. Run the analysis again." : null,
    };
  });
}

/** Adds or removes one section; the result is always in report order. */
export function toggleSection(selected, key) {
  const next = new Set(selected);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return ORDER.filter((candidate) => next.has(candidate));
}

/** Keeps only sections that are available (used when the analysis changes under the form). */
export function keepAvailable(selected, sections) {
  const allowed = new Set(sections.filter((section) => section.available).map((section) => section.key));
  return selected.filter((key) => allowed.has(key));
}

/** Problems with the form as readable sentences. An empty list means it can be sent. */
export function validateReportForm({ title, sections, charts }, available = availableSections(null)) {
  const problems = [];
  if (title.trim().length > MAX_TITLE_CHARS) problems.push(`The title can have at most ${MAX_TITLE_CHARS} characters.`);
  if (sections.length === 0) problems.push("Choose at least one section.");
  for (const key of sections) {
    const section = available.find((candidate) => candidate.key === key);
    if (section && !section.available) problems.push(`${section.label}: ${section.reason}`);
  }
  if (sections.includes("charts") && charts.length === 0) problems.push("Add at least one chart, or untick the Charts section.");
  if (charts.length > MAX_REPORT_CHARTS) problems.push(`Choose at most ${MAX_REPORT_CHARTS} charts.`);
  return problems;
}

/** The request body for POST /api/datasets/:id/reports. Charts are sent only with the Charts section. */
export function buildReportBody({ title, sections, charts }) {
  const body = { sections: [...sections] };
  const cleanTitle = title.trim();
  if (cleanTitle !== "") body.title = cleanTitle;
  if (sections.includes("charts")) body.charts = charts.map(buildChartParams);
  return body;
}

/** Can this chart selection be added? Returns problems (a duplicate or an invalid selection). */
export function chartAddProblems(selection, charts, columns) {
  const problems = validateSelection(selection, columns);
  if (charts.length >= MAX_REPORT_CHARTS) problems.push(`A report can have at most ${MAX_REPORT_CHARTS} charts.`);
  const key = JSON.stringify(buildChartParams(selection));
  if (charts.some((chart) => JSON.stringify(buildChartParams(chart)) === key)) problems.push("This chart is already in the report.");
  return problems;
}

/** "Bar chart: Sum of Revenue by Region" from a selection (or a stored chart request) and the columns. */
export function describeChart(chart, columns) {
  const name = (index) => columns?.find((column) => column.index === Number(index))?.name ?? `column ${Number(index) + 1}`;
  const type = CHART_TYPES.find((candidate) => candidate.id === chart.type)?.label ?? chart.type;
  const agg = chart.aggregation ?? chart.agg ?? null;
  const y = chart.y ?? null;
  const measure = y !== null && y !== undefined ? `${AGGREGATION_LABELS[agg] ?? agg} of ${name(y)}` : null;
  switch (chart.type) {
    case "scatter":
      return `${type}: ${name(y)} vs ${name(chart.x)}`;
    case "histogram":
      return `${type}: distribution of ${name(chart.x)}`;
    case "line":
      return `${type}: ${measure ?? "Count of records"} over ${name(chart.x)}`;
    default:
      return `${type}: ${measure ?? "Count of records"} by ${name(chart.x)}`;
  }
}

export const REPORT_STATUS = Object.freeze({
  generated: { label: "Ready", tone: "success" },
  generating: { label: "Generating", tone: "warning" },
  failed: { label: "Failed", tone: "danger" },
});
export const statusInfo = (status) => REPORT_STATUS[status] ?? { label: String(status), tone: "warning" };

export function formatFileSize(bytes) {
  if (bytes === null || bytes === undefined) return "-";
  const number = Number(bytes);
  if (!Number.isFinite(number) || number < 0) return "-";
  if (number < 1024) return `${number} B`;
  if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KB`;
  return `${(number / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatReportDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

const AI_CODES = ["AI_NOT_CONFIGURED", "AI_RATE_LIMITED", "AI_TIMEOUT", "AI_UNAVAILABLE", "AI_BAD_RESPONSE"];

/**
 * What to tell the user when generating (or loading) a report failed, and what they can do about it.
 * `action` is one of "analysis" (go run the analysis), "datasets" (pick another dataset) or "retry".
 */
export function describeReportError(error) {
  const code = error?.code;
  if (code === "ANALYSIS_NOT_FOUND" || code === "ANALYSIS_OUTDATED") {
    return { title: "The analysis is needed first", hint: "Reports are built from the saved analysis. Run the analysis, then generate the report again.", action: "analysis" };
  }
  if (AI_CODES.includes(code)) {
    return { title: "The AI summary could not be written", hint: "Untick AI Summary to generate the report without it, or try again later.", action: "retry" };
  }
  if (code === "INVALID_CHART_REQUEST") {
    return { title: "One of the charts cannot be drawn", hint: "Change or remove that chart, then try again.", action: "retry" };
  }
  if (code === "DATASET_NOT_FOUND") {
    return { title: "This dataset no longer exists", hint: "It may have been deleted. Choose another dataset.", action: "datasets" };
  }
  return { title: "The report could not be generated", hint: "Please try again.", action: "retry" };
}
