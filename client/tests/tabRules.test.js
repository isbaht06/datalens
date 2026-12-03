import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  ANALYSIS_TABS,
  chartColumns,
  hasOutlierResults,
  hasPatternResults,
  hasQualityResults,
  resolveTab,
} from "../src/features/analysis/tabRules.js";
import { barWidth, cellText, rowPreview, skipReasonText } from "../src/features/analysis/qualityFormat.js";

describe("analysis tabs", () => {
  test("five tabs in HUD order: statistics, quality, patterns, outliers, visualizations", () => {
    assert.deepEqual(ANALYSIS_TABS.map((t) => t.id), ["statistics", "quality", "patterns", "outliers", "visualizations"]);
    assert.deepEqual(ANALYSIS_TABS.map((t) => t.label), ["Statistics", "Data Quality", "Patterns & Trends", "Outliers", "Visualizations"]);
  });
  test("resolveTab accepts known ids and falls back to statistics", () => {
    assert.equal(resolveTab("quality"), "quality");
    assert.equal(resolveTab("outliers"), "outliers");
    assert.equal(resolveTab("patterns"), "patterns");
    assert.equal(resolveTab("visualizations"), "visualizations");
    for (const bad of [null, undefined, "", "nope", "QUALITY"]) assert.equal(resolveTab(bad), "statistics");
  });
  test("a Day 5 analysis (statistics only) has no quality or outlier results", () => {
    const day5 = { statistics: {} };
    assert.equal(hasQualityResults(day5), false);
    assert.equal(hasOutlierResults(day5), false);
    assert.equal(hasQualityResults(undefined), false);
  });
  test("quality needs both missing and duplicates", () => {
    assert.equal(hasQualityResults({ missing: {} }), false);
    assert.equal(hasQualityResults({ missing: {}, duplicates: {} }), true);
    assert.equal(hasOutlierResults({ outliers: {} }), true);
  });
  test("Day 7 results need all three keys; Day 5 and Day 6 analyses get the re-run notice", () => {
    const day6 = { statistics: {}, missing: {}, duplicates: {}, outliers: {} };
    assert.equal(hasPatternResults(day6), false);
    assert.equal(hasPatternResults({ correlations: {}, trends: {} }), false);
    assert.equal(hasPatternResults({ ...day6, correlations: {}, trends: {}, patterns: {} }), true);
    assert.equal(hasPatternResults(undefined), false);
  });
  test("the explorer's columns come from the saved statistics (old versions included)", () => {
    const results = { statistics: { columns: [{ index: 0, name: "Date", type: "date", details: { kind: "date" } }, { index: 1, name: "Units", type: "numeric", missingCount: 0 }] } };
    assert.deepEqual(chartColumns(results), [{ index: 0, name: "Date", type: "date" }, { index: 1, name: "Units", type: "numeric" }]);
    assert.deepEqual(chartColumns({}), []);
    assert.deepEqual(chartColumns(undefined), []);
  });
});

describe("quality formatting", () => {
  test("skip reasons are readable", () => {
    assert.equal(skipReasonText("TOO_FEW_VALUES", 4), "Fewer than 4 valid values");
    assert.match(skipReasonText("NO_SPREAD"), /IQR is 0/);
    assert.equal(skipReasonText("???"), "Not analyzed");
  });
  test("missing example cells show as (empty)", () => {
    assert.equal(cellText(null), "(empty)");
    assert.equal(cellText(undefined), "(empty)");
    assert.equal(cellText("Lahore"), "Lahore");
    assert.equal(cellText(0), "0");
  });
  test("rowPreview shows 6 cells and marks the rest", () => {
    assert.equal(rowPreview(["Bilal", "Karachi", null, "95"]), "Bilal · Karachi · (empty) · 95");
    assert.equal(rowPreview(["a", "b", "c", "d", "e", "f", "g"]), "a · b · c · d · e · f …");
  });
  test("barWidth clamps and keeps small values visible", () => {
    assert.equal(barWidth(0), 0);
    assert.equal(barWidth(NaN), 0);
    assert.equal(barWidth(0.1), 2);
    assert.equal(barWidth(30), 30);
    assert.equal(barWidth(150), 100);
  });
});
