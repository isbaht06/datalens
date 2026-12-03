import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCorrelationMatrix, comparisonSentence, correlationSentence, heatColor, proportionWidth, skipReasonText, trendSentence, trendToChart,
} from "../src/features/analysis/patternFormat.js";

const pair = (aIndex, bIndex, extra) => ({ aIndex, aName: `c${aIndex}`, bIndex, bName: `c${bIndex}`, n: 10, ...extra });

describe("correlation matrix", () => {
  const correlations = {
    columns: [{ index: 2, name: "c2" }, { index: 3, name: "c3" }, { index: 4, name: "c4" }],
    pairs: [
      pair(2, 3, { status: "analyzed", r: 0.9986, strength: "very strong", direction: "positive" }),
      pair(2, 4, { status: "analyzed", r: -0.15, strength: "negligible", direction: "negative" }),
      pair(3, 4, { status: "skipped", reason: "NO_VARIANCE" }),
    ],
  };
  const matrix = buildCorrelationMatrix(correlations);

  test("is square and symmetric; the diagonal is marked", () => {
    assert.equal(matrix.rows.length, 3);
    assert.deepEqual(matrix.rows.map((row) => row.cells.map((c) => c.kind)), [["self", "pair", "pair"], ["pair", "self", "skipped"], ["pair", "skipped", "self"]]);
    assert.equal(matrix.rows[0].cells[1].r, matrix.rows[1].cells[0].r);
    assert.equal(matrix.rows[1].cells[2].reason, "NO_VARIANCE");
  });

  test("colours: blue for positive, red for negative, darker when stronger", () => {
    assert.match(heatColor(1), /^rgba\(37, 99, 235, 0\.70\)$/);
    assert.match(heatColor(-1), /^rgba\(239, 83, 80, 0\.70\)$/);
    assert.match(heatColor(0), /0\.10\)$/);
  });

  test("sentences name the strength and never claim a cause", () => {
    assert.equal(correlationSentence(correlations.pairs[0]), "c2 and c3: very strong positive relationship (r = 0.999, 10 rows)");
    assert.equal(correlationSentence(correlations.pairs[1]), "c2 and c4: negligible relationship (r = -0.150, 10 rows)");
    assert.ok(!/caus/i.test(correlationSentence(correlations.pairs[0])));
  });
});

describe("trend text and chart", () => {
  const dateColumn = { index: 0, name: "Date", granularity: "month", granularityMode: "auto", firstPeriod: "2024-01", lastPeriod: "2024-06", emptyPeriods: 1 };
  const series = (direction, extra = {}) => ({
    key: "mean:2", label: "Average of Visits", aggregation: "mean", usedRecords: 10,
    trend: { direction, firstValue: 110, lastValue: 260, change: 150, changePercent: 136.36, r2: 0.98, ...extra },
    points: [{ period: "2024-01", value: 110, count: 2 }, { period: "2024-02", value: null, count: 0 }],
  });

  test("rising/falling, flat and unclear are described differently and never as a forecast", () => {
    assert.match(trendSentence(series("rising"), dateColumn), /^Rising: from 2024-01 to 2024-06, Average of Visits went from 110 to 260 \(\+136\.4%\)/);
    assert.match(trendSentence(series("flat", { r2: null }), dateColumn), /^Flat:.*less than 5%/);
    assert.match(trendSentence(series("unclear", { r2: 0.31 }), dateColumn), /^No clear pattern:.*R² = 0\.31/);
    for (const direction of ["rising", "falling", "flat", "unclear"]) assert.ok(!/will|forecast|predict/i.test(trendSentence(series(direction), dateColumn)));
    assert.ok(!trendSentence(series("rising", { changePercent: null }), dateColumn).includes("%)"));
  });

  test("a stored trend becomes a line chart that keeps its gaps (null values)", () => {
    const chart = trendToChart(dateColumn, series("rising"));
    assert.equal(chart.chartType, "line");
    assert.equal(chart.title, "Average of Visits by month");
    assert.equal(chart.data[1].value, null);
    assert.equal(chart.meta.periodCount, 1);
    assert.match(chart.notes[0], /gaps, not as zero/);
    assert.equal(trendToChart({ ...dateColumn, emptyPeriods: 0 }, series("flat")).notes.length, 0);
  });
});

describe("other helpers", () => {
  test("comparison sentence names highest and lowest groups", () => {
    const text = comparisonSentence({ highest: { value: "South", mean: 3366.67, count: 3 }, lowest: { value: "West", mean: 1800, count: 2 } });
    assert.equal(text, "Highest average: South (3,366.67, 3 rows). Lowest: West (1,800, 2 rows).");
  });

  test("skip reasons are readable; unknown codes are shown as given", () => {
    assert.match(skipReasonText("NO_VARIANCE"), /same value in every row/);
    assert.match(skipReasonText("NO_DATE_COLUMN"), /2024-03-15/);
    assert.equal(skipReasonText("SOMETHING_NEW"), "SOMETHING_NEW");
    assert.equal(skipReasonText(undefined), "not available");
  });

  test("bar widths never go negative or above 100", () => {
    assert.equal(proportionWidth(50, 100), 50);
    assert.equal(proportionWidth(-5, 100), 0);
    assert.equal(proportionWidth(5, 0), 0);
    assert.equal(proportionWidth(500, 100), 100);
  });
});
