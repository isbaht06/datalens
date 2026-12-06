import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SECTIONS, MAX_REPORT_CHARTS, REPORT_SECTIONS, availableSections, buildReportBody, chartAddProblems, describeChart, describeReportError,
  formatFileSize, formatReportDate, keepAvailable, sectionLabels, statusInfo, toggleSection, validateReportForm,
} from "../src/features/reports/reportRules.js";
import { defaultSelection } from "../src/features/charts/chartRules.js";

// Columns like the sales_small.csv sample: Date, Region, Product, Units, Revenue.
const COLUMNS = [
  { index: 0, name: "Date", type: "date" },
  { index: 1, name: "Region", type: "categorical" },
  { index: 2, name: "Product", type: "categorical" },
  { index: 3, name: "Units", type: "numeric" },
  { index: 4, name: "Revenue", type: "numeric" },
];
const FULL = { statistics: {}, missing: {}, duplicates: {}, outliers: {}, patterns: {}, trends: {}, correlations: {} };
const bar = () => ({ ...defaultSelection("bar", COLUMNS), y: 4, aggregation: "sum" });

describe("sections", () => {
  test("the sections match the server's keys and report order", () => {
    assert.deepEqual(REPORT_SECTIONS.map((s) => s.key), ["overview", "statistics", "quality", "patterns", "outliers", "charts", "aiSummary"]);
    assert.ok(!DEFAULT_SECTIONS.includes("aiSummary") && !DEFAULT_SECTIONS.includes("charts"));
  });

  test("a full analysis offers every section; an old one blocks what it cannot supply", () => {
    assert.ok(availableSections(FULL).every((section) => section.available));
    const old = availableSections({ statistics: {} });
    const state = Object.fromEntries(old.map((section) => [section.key, section.available]));
    assert.deepEqual(state, { overview: true, statistics: true, quality: false, patterns: false, outliers: false, charts: true, aiSummary: true });
    assert.match(old.find((s) => s.key === "quality").reason, /Run the analysis again/);
    assert.equal(availableSections(null).find((s) => s.key === "statistics").available, false);
  });

  test("toggling keeps the report order; keepAvailable drops blocked sections", () => {
    assert.deepEqual(toggleSection(["outliers"], "overview"), ["overview", "outliers"]);
    assert.deepEqual(toggleSection(["overview", "outliers"], "overview"), ["outliers"]);
    assert.deepEqual(keepAvailable([...DEFAULT_SECTIONS], availableSections({ statistics: {} })), ["overview", "statistics"]);
    assert.deepEqual(sectionLabels(["overview", "aiSummary"]), ["Overview", "AI Summary"]);
  });
});

describe("validateReportForm and buildReportBody", () => {
  const form = (overrides = {}) => ({ title: "", sections: ["overview"], charts: [], ...overrides });

  test("a valid form has no problems", () => {
    assert.deepEqual(validateReportForm(form(), availableSections(FULL)), []);
  });

  test("explains each problem", () => {
    const available = availableSections({ statistics: {} });
    assert.match(validateReportForm(form({ sections: [] }), available)[0], /at least one section/);
    assert.match(validateReportForm(form({ sections: ["charts"] }), available)[0], /Add at least one chart/);
    assert.match(validateReportForm(form({ sections: ["quality"] }), available)[0], /Data Quality: .*too old/);
    assert.match(validateReportForm(form({ title: "x".repeat(121) }), available)[0], /at most 120/);
    const many = Array.from({ length: MAX_REPORT_CHARTS + 1 }, () => bar());
    assert.match(validateReportForm(form({ sections: ["charts"], charts: many }), available).join(), /at most 6 charts/);
  });

  test("the request body has the title only when given, and charts only with the Charts section", () => {
    assert.deepEqual(buildReportBody(form({ title: "  Q1  " })), { sections: ["overview"], title: "Q1" });
    assert.deepEqual(buildReportBody(form({ title: "   " })), { sections: ["overview"] });
    assert.equal(buildReportBody(form({ charts: [bar()] })).charts, undefined);
    const body = buildReportBody(form({ sections: ["overview", "charts"], charts: [bar()] }));
    assert.deepEqual(body.charts, [{ type: "bar", x: 1, y: 4, agg: "sum", limit: 10 }]);
  });
});

describe("charts in the report", () => {
  test("a valid new chart can be added; duplicates and the limit are refused", () => {
    assert.deepEqual(chartAddProblems(bar(), [], COLUMNS), []);
    assert.match(chartAddProblems(bar(), [bar()], COLUMNS)[0], /already in the report/);
    const six = ["bar", "pie", "line", "histogram", "scatter"].map((type) => defaultSelection(type, COLUMNS)).concat([{ ...bar(), aggregation: "mean" }]);
    assert.match(chartAddProblems({ ...bar(), aggregation: "max" }, six, COLUMNS).join(), /at most 6 charts/);
  });

  test("an invalid selection is refused with the Visualization Explorer's reason", () => {
    const bad = { ...defaultSelection("histogram", COLUMNS), x: 1 }; // a category column
    assert.ok(chartAddProblems(bad, [], COLUMNS).length > 0);
  });

  test("charts are described with real column names, or column numbers when the names are unknown", () => {
    assert.equal(describeChart(bar(), COLUMNS), "Bar: Sum of Revenue by Region");
    assert.equal(describeChart(defaultSelection("pie", COLUMNS), COLUMNS), "Pie / donut: Count of records by Region");
    assert.equal(describeChart(defaultSelection("histogram", COLUMNS), COLUMNS), "Histogram: distribution of Units");
    assert.equal(describeChart({ ...defaultSelection("scatter", COLUMNS) }, COLUMNS), "Scatter: Revenue vs Units");
    // a chart stored on a report uses the server's field names (aggregation, not agg)
    assert.equal(describeChart({ type: "line", x: 0, y: 4, aggregation: "mean" }, COLUMNS), "Line: Average of Revenue over Date");
    assert.equal(describeChart({ type: "bar", x: 2, y: null, aggregation: "count" }, null), "Bar: Count of records by column 3");
  });
});

describe("wording and formatting", () => {
  test("status words never depend on colour alone", () => {
    assert.deepEqual(statusInfo("generated"), { label: "Ready", tone: "success" });
    assert.equal(statusInfo("generating").label, "Generating");
    assert.equal(statusInfo("failed").tone, "danger");
    assert.equal(statusInfo("odd").label, "odd");
  });

  test("file sizes and dates", () => {
    assert.equal(formatFileSize(512), "512 B");
    assert.equal(formatFileSize(2048), "2.0 KB");
    assert.equal(formatFileSize(3 * 1024 * 1024), "3.00 MB");
    assert.equal(formatFileSize(null), "-"); // a missing size is not "0 B"
    assert.equal(formatFileSize(0), "0 B");
    assert.equal(formatReportDate("nope"), "-");
    assert.match(formatReportDate("2026-12-05T13:40:00Z"), /2026/);
  });

  test("errors say what to do next", () => {
    assert.equal(describeReportError({ code: "ANALYSIS_NOT_FOUND" }).action, "analysis");
    assert.equal(describeReportError({ code: "ANALYSIS_OUTDATED" }).action, "analysis");
    assert.match(describeReportError({ code: "AI_RATE_LIMITED" }).hint, /Untick AI Summary/);
    assert.match(describeReportError({ code: "INVALID_CHART_REQUEST" }).hint, /chart/);
    assert.equal(describeReportError({ code: "DATASET_NOT_FOUND" }).action, "datasets");
    assert.equal(describeReportError({ code: "NETWORK_ERROR" }).action, "retry");
    assert.equal(describeReportError(null).action, "retry");
  });
});
