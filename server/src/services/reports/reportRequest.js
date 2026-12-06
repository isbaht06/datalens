import { reportError } from "../../utils/reportErrors.js";
import { parseChartQuery } from "../charts/chartRequest.js";

// Validates the body of POST /api/datasets/:id/reports (Day 11):
//   { title?: string, sections: string[], charts?: object[] }
//   title     1-120 characters after trimming (optional; the service builds a default)
//   sections  at least one of REPORT_SECTIONS, no repeats
//   charts    up to MAX_CHARTS chart requests, written exactly like the query of GET /charts
//             (type, x, y, agg, bins, granularity, limit); needed when "charts" is selected
// Chart requests go through the SAME parser as the Visualizations tab (parseChartQuery), so a chart
// that cannot be drawn on screen cannot be put in a report either.

export const MAX_TITLE_CHARS = 120;
export const MAX_CHARTS = 6;

/** Sections in the fixed order they appear in the PDF. `analysis` lists the saved-analysis keys a section needs. */
export const REPORT_SECTIONS = Object.freeze([
  { key: "overview", label: "Overview", analysis: [] },
  { key: "statistics", label: "Statistics", analysis: ["statistics"] },
  { key: "quality", label: "Data Quality", analysis: ["missing", "duplicates"] },
  { key: "patterns", label: "Patterns & Trends", analysis: ["patterns", "trends", "correlations"] },
  { key: "outliers", label: "Outliers", analysis: ["outliers"] },
  { key: "charts", label: "Charts", analysis: [] },
  { key: "aiSummary", label: "AI Summary", analysis: [] },
]);
export const SECTION_KEYS = REPORT_SECTIONS.map((section) => section.key);

const fail = (detail) => reportError("INVALID_REPORT_REQUEST", { detail });

// Removes control characters and extra spaces so a title is always one clean line.
const cleanText = (text) => text.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();

/** @returns {{title: string|null, sections: string[], charts: object[]}} sections in PDF order */
export function parseReportBody(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw fail("Send a JSON object with the sections to include.");
  }

  let title = null;
  if (body.title !== undefined && body.title !== null) {
    if (typeof body.title !== "string") throw fail("The title must be text.");
    title = cleanText(body.title);
    if (title.length === 0) title = null;
    else if (title.length > MAX_TITLE_CHARS) throw fail(`The title is too long (maximum ${MAX_TITLE_CHARS} characters).`);
  }

  if (!Array.isArray(body.sections) || body.sections.length === 0) throw fail("Choose at least one section.");
  const requested = new Set();
  for (const key of body.sections) {
    if (typeof key !== "string" || !SECTION_KEYS.includes(key)) {
      throw fail(`Unknown section. Use: ${SECTION_KEYS.join(", ")}.`);
    }
    if (requested.has(key)) throw fail(`The section "${key}" is listed twice.`);
    requested.add(key);
  }
  const sections = SECTION_KEYS.filter((key) => requested.has(key)); // fixed PDF order

  const rawCharts = body.charts ?? [];
  if (!Array.isArray(rawCharts)) throw fail("The charts must be a list.");
  if (rawCharts.length > MAX_CHARTS) throw fail(`Choose at most ${MAX_CHARTS} charts.`);
  if (requested.has("charts") && rawCharts.length === 0) {
    throw fail("Add at least one chart, or remove the Charts section.");
  }
  if (!requested.has("charts") && rawCharts.length > 0) {
    throw fail("Charts were given but the Charts section is not selected.");
  }
  const charts = rawCharts.map((chart) => {
    if (chart === null || typeof chart !== "object" || Array.isArray(chart)) throw fail("Each chart must be an object.");
    // null means "not set" for a client; the shared parser expects the field to be absent.
    const query = Object.fromEntries(Object.entries(chart).filter(([, value]) => value !== null && value !== undefined));
    return parseChartQuery(query); // throws INVALID_CHART_REQUEST with a readable message
  });

  return { title, sections, charts };
}
