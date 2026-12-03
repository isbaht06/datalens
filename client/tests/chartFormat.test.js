import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { CHART_COLORS, OTHER_COLOR, chartFacts, chartFileName, chartSubtitle, formatAxisNumber, formatBinLabel, legendItems, niceAxis, sliceColor, truncateLabel } from "../src/features/charts/chartFormat.js";

describe("chart formatting", () => {
  test("axis numbers: compact from 1,000, precise below, nothing for non-numbers", () => {
    assert.equal(formatAxisNumber(12500), "12.5K");
    assert.equal(formatAxisNumber(2400), "2.4K");
    assert.equal(formatAxisNumber(850), "850");
    assert.equal(formatAxisNumber(0.125), "0.125");
    assert.equal(formatAxisNumber(null), "");
    assert.equal(formatAxisNumber(NaN), "");
  });

  test("niceAxis: zero-based, round bounds, whole ticks for counts", () => {
    assert.deepEqual(niceAxis(1800, 3366.67), { domain: [0, 4000], ticks: [0, 1000, 2000, 3000, 4000] });
    assert.deepEqual(niceAxis(-6, 3), { domain: [-6, 4], ticks: [-6, -4, -2, 0, 2, 4] });
    assert.deepEqual(niceAxis(0, 3, { integer: true }), { domain: [0, 3], ticks: [0, 1, 2, 3] });
    assert.deepEqual(niceAxis(-5, -1), { domain: [-5, 0], ticks: [-5, -4, -3, -2, -1, 0] });
    assert.deepEqual(niceAxis(0, 0), { domain: [0, 1], ticks: [0, 0.2, 0.4, 0.6, 0.8, 1] });
    assert.deepEqual(niceAxis(NaN, 5), { domain: ["auto", "auto"], ticks: undefined });
    const { ticks } = niceAxis(0, 0.9);
    assert.ok(ticks.every((t) => Number.isFinite(t)) && ticks.at(-1) >= 0.9);
  });

  test("long labels are shortened, short ones untouched", () => {
    assert.equal(truncateLabel("North"), "North");
    assert.equal(truncateLabel("A very long category label", 10), "A very lo…");
    assert.equal(truncateLabel(null), "");
  });

  test("histogram bins are labelled with their real edges", () => {
    assert.equal(formatBinLabel({ binStart: 1200, binEnd: 1920 }), "1,200 – 1,920");
  });

  test("file names are safe and readable", () => {
    assert.equal(chartFileName("Sum of Revenue by Region"), "datalens-sum-of-revenue-by-region.png");
    assert.equal(chartFileName("../../etc/passwd?"), "datalens-etc-passwd.png");
    assert.equal(chartFileName(""), "datalens-chart.png");
    assert.ok(chartFileName("x".repeat(200)).length < 80);
  });

  test("pie legend lists every slice with value and percent; Other is grey", () => {
    const chart = { chartType: "pie", series: [{ label: "Sum" }], data: [{ label: "South", value: 10100, percent: 30.5 }, { label: "Other", value: 500, percent: 1.5, isOther: true }] };
    const items = legendItems(chart);
    assert.deepEqual(items.map((i) => i.label), ["South (10,100, 30.5%)", "Other (500, 1.5%)"]);
    assert.equal(legendItems({ chartType: "pie", series: [], data: [{ label: "A", value: 1, percent: 30.5123 }] })[0].label, "A (1, 30.5%)"); // one decimal
    assert.deepEqual(items.map((i) => i.color), [CHART_COLORS[0], OTHER_COLOR]);
    assert.equal(sliceColor({ isOther: true }, 3), OTHER_COLOR);
    assert.equal(sliceColor({}, CHART_COLORS.length), CHART_COLORS[0]); // palette repeats
  });

  test("other charts have one legend entry per series; a scatter legend shows r", () => {
    const bar = { chartType: "bar", series: [{ label: "Sum of Revenue" }], data: [] };
    assert.deepEqual(legendItems(bar), [{ label: "Sum of Revenue", color: CHART_COLORS[0] }]);
    const scatter = { chartType: "scatter", series: [{ label: "Revenue vs Units" }], meta: { correlation: { status: "analyzed", r: 0.6946 } } };
    assert.equal(legendItems(scatter)[0].label, "Revenue vs Units (r = 0.69)");
  });

  test("subtitle and facts describe the real row use and the notes from the server", () => {
    const chart = { chartType: "bar", meta: { usedRecords: 10, totalRecords: 12, skippedMissing: 2 }, notes: ["Showing the top 2 of 4 groups by value."] };
    assert.equal(chartSubtitle(chart, "sales.csv"), "sales.csv · 10 of 12 rows used");
    assert.equal(chartSubtitle({ chartType: "line", meta: { usedRecords: 12, totalRecords: 12, granularity: "month" } }), "12 of 12 rows used · grouped by month");
    assert.deepEqual(chartFacts(chart), ["10 of 12 rows used; 2 skipped because a needed value is missing.", "Showing the top 2 of 4 groups by value."]);
    const scatter = { chartType: "scatter", meta: { pairCount: 12, skippedMissing: 0, correlation: { status: "skipped", reason: "NO_VARIANCE", n: 12, minPairs: 5 } }, notes: [] };
    assert.match(chartFacts(scatter)[1], /same value in every row/);
    const strong = { chartType: "scatter", meta: { pairCount: 12, skippedMissing: 0, correlation: { status: "analyzed", r: 0.6946, n: 12, strength: "strong" } }, notes: [] };
    assert.match(chartFacts(strong)[1], /0\.695.*does not show cause and effect/);
  });
});
