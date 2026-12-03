import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createDefaultEngine } from "../src/services/analysis/index.js";
import { CategoryPatternStrategy } from "../src/services/analysis/strategies/CategoryPatternStrategy.js";
import { CorrelationStrategy } from "../src/services/analysis/strategies/CorrelationStrategy.js";
import { StatisticsStrategy } from "../src/services/analysis/strategies/StatisticsStrategy.js";
import { TrendStrategy } from "../src/services/analysis/strategies/TrendStrategy.js";
import { assertJsonSafe, loadFixture, makeContext } from "./helpers/loadFixture.js";

// Day 7 analysis strategies. Fixture tests use the real sample-data files, the real parser and
// the real type inference. Expected numbers were calculated independently (Python) and are
// listed in sample-data/TEST_NOTES.md.

const close = (a, b, digits = 9) => assert.ok(Math.abs(a - b) < 10 ** -digits, `${a} is not close to ${b}`);
const correlations = (context) => new CorrelationStrategy().analyze(context);
const trends = (context) => new TrendStrategy().analyze(context);
const patterns = (context) => new CategoryPatternStrategy().analyze(context);

describe("CorrelationStrategy", () => {
  test("trends_demo.csv: Visits/Signups r = 0.9986234811288692, the two Bounce pairs are negligible", () => {
    const r = correlations(loadFixture("trends_demo.csv"));
    assert.equal(r.method, "pearson");
    assert.deepEqual(r.columns.map((c) => c.name), ["Visits", "Signups", "Bounce"]);
    assert.equal(r.analyzedCount, 3);
    assert.equal(r.skippedCount, 0);
    // strongest |r| first
    assert.deepEqual(r.pairs.map((p) => [p.aName, p.bName, p.n]), [["Visits", "Signups", 10], ["Visits", "Bounce", 10], ["Signups", "Bounce", 10]]);
    close(r.pairs[0].r, 0.9986234811288692);
    assert.equal(r.pairs[0].strength, "very strong");
    assert.equal(r.pairs[0].direction, "positive");
    close(r.pairs[1].r, -0.1491303569410289);
    close(r.pairs[2].r, -0.1487044791289829);
    assert.equal(r.pairs[1].strength, "negligible");
    assert.equal(r.pairs[1].direction, "negative");
    assertJsonSafe(r);
  });

  test("sales_small.csv: Units vs Revenue r = 0.6946242048812822 (strong), identifiers/date/text excluded", () => {
    const r = correlations(loadFixture("sales_small.csv"));
    assert.equal(r.pairs.length, 1);
    close(r.pairs[0].r, 0.6946242048812822);
    assert.equal(r.pairs[0].strength, "strong");
    assert.equal(r.pairs[0].n, 12);
  });

  test("text-only data has no numeric columns: no pairs, no error", () => {
    const r = correlations(loadFixture("text_only.csv"));
    assert.deepEqual(r.pairs, []);
    assert.equal(r.measureCount, 0);
  });

  test("only complete pairs are used; a pair with fewer than 5 is skipped with its reason", () => {
    const context = makeContext(["a", "b"], ["numeric", "numeric"], [
      [1, 2], [2, 4], [3, ""], [4, 8], [5, "NA"], [6, 12], ["x", 1], [7, 14],
    ]);
    // complete pairs: (1,2) (2,4) (4,8) (6,12) (7,14) = 5; "x" is not a number
    const r = correlations(context);
    assert.equal(r.pairs[0].n, 5);
    close(r.pairs[0].r, 1);
    const fewer = correlations(makeContext(["a", "b"], ["numeric", "numeric"], [[1, 2], [2, 4], [3, 5], [4, ""]]));
    assert.deepEqual(fewer.pairs.map((p) => [p.status, p.reason, p.n]), [["skipped", "TOO_FEW_PAIRS", 3]]);
  });

  test("a constant column is skipped with NO_VARIANCE; other pairs are unaffected", () => {
    const rows = [[1, 5, 1], [2, 5, 3], [3, 5, 2], [4, 5, 5], [5, 5, 4]];
    const r = correlations(makeContext(["a", "flat", "c"], ["numeric", "numeric", "numeric"], rows));
    const byNames = Object.fromEntries(r.pairs.map((p) => [`${p.aName}-${p.bName}`, p]));
    assert.equal(byNames["a-flat"].reason, "NO_VARIANCE");
    assert.equal(byNames["flat-c"].reason, "NO_VARIANCE");
    assert.equal(byNames["a-c"].status, "analyzed");
    assert.equal(r.analyzedCount, 1);
    assert.equal(r.skippedCount, 2);
    assertJsonSafe(r);
  });

  test("identifier columns are never correlated; at most 20 columns are used", () => {
    const withId = makeContext(["id", "a", "b"], ["identifier", "numeric", "numeric"], [[1, 1, 2], [2, 2, 4], [3, 3, 5], [4, 4, 9], [5, 5, 9]]);
    assert.deepEqual(correlations(withId).columns.map((c) => c.name), ["a", "b"]);
    const names = Array.from({ length: 22 }, (_, i) => `n${i}`);
    const rows = Array.from({ length: 6 }, (_, r) => names.map((_, c) => r * (c + 1) + (c % 3)));
    const wide = correlations(makeContext(names, names.map(() => "numeric"), rows));
    assert.equal(wide.columns.length, 20);
    assert.deepEqual(wide.skippedColumns.map((c) => [c.name, c.reason]), [["n20", "COLUMN_LIMIT"], ["n21", "COLUMN_LIMIT"]]);
    assert.equal(wide.pairs.length, 190);
  });

  test("overflowing numbers give a skipped pair, never NaN or Infinity", () => {
    const rows = [1, 2, 3, 4, 5].map((i) => [i * 1e200, i]);
    const r = correlations(makeContext(["big", "small"], ["numeric", "numeric"], rows));
    assert.deepEqual(r.pairs.map((p) => [p.status, p.reason]), [["skipped", "NON_FINITE"]]);
    assertJsonSafe(r);
  });
});

describe("TrendStrategy", () => {
  test("trends_demo.csv: monthly periods, March is a gap (null), never zero", () => {
    const r = trends(loadFixture("trends_demo.csv"));
    assert.equal(r.status, "ok");
    assert.equal(r.isForecast, false);
    const date = r.dateColumns[0];
    assert.equal(date.name, "Date");
    assert.equal(date.granularity, "month");
    assert.equal(date.granularityMode, "auto");
    assert.equal(date.firstPeriod, "2024-01");
    assert.equal(date.lastPeriod, "2024-06");
    assert.equal(date.populatedPeriods, 5);
    assert.equal(date.emptyPeriods, 1);
    assert.deepEqual(date.series.map((s) => s.key), ["count", "mean:2", "mean:3", "mean:4"]);

    const visits = date.series[1];
    assert.deepEqual(visits.points.map((p) => [p.period, p.value]), [
      ["2024-01", 110], ["2024-02", 140], ["2024-03", null], ["2024-04", 180], ["2024-05", 220], ["2024-06", 260],
    ]);
    assert.equal(visits.points[2].count, 0);
    assert.equal(visits.trend.direction, "rising");
    close(visits.trend.slope, 28.72093023255814);
    close(visits.trend.r2, 0.9798438905306437);
    assertJsonSafe(r);
  });

  test("trends_demo.csv: record count is flat, Signups rising, Bounce flat (tiny slope, R2 0.007)", () => {
    const series = trends(loadFixture("trends_demo.csv")).dateColumns[0].series;
    assert.equal(series[0].trend.direction, "flat");
    assert.equal(series[2].trend.direction, "rising");
    close(series[2].trend.slope, 1.5116279069767442);
    assert.equal(series[3].trend.direction, "flat");
    close(series[3].trend.r2, 0.007475083056478402);
  });

  test("sales_small.csv: four months of data is enough; Revenue average rises 2166.67 -> 3600", () => {
    const date = trends(loadFixture("sales_small.csv")).dateColumns[0];
    assert.equal(date.populatedPeriods, 4);
    assert.equal(date.emptyPeriods, 0);
    const revenue = date.series.find((s) => s.label === "Average of Revenue");
    close(revenue.points[0].value, 2166.6666666666665);
    close(revenue.points[3].value, 3600);
    assert.equal(revenue.trend.direction, "rising");
    close(revenue.trend.slope, 483.33333333333337);
    close(revenue.trend.r2, 0.979958051736192);
    const units = date.series.find((s) => s.label === "Average of Units");
    assert.equal(units.trend.direction, "rising"); // 4, 5, 4.5, 6: R2 0.69, fitted change 34% of the level
    close(units.trend.slope, 0.55);
    close(units.trend.r2, 0.6914285714285714);
  });

  test("no date column: unsupported with a reason, nothing invented", () => {
    for (const file of ["text_only.csv", "outlier_scores.csv"]) {
      const r = trends(loadFixture(file));
      assert.equal(r.status, "unsupported");
      assert.equal(r.reason, "NO_DATE_COLUMN");
      assert.deepEqual(r.dateColumns, []);
    }
  });

  test("fewer than 4 periods with data is skipped as INSUFFICIENT_PERIODS", () => {
    const rows = [["2024-01-01", 1], ["2024-02-01", 2], ["2024-03-01", 3]];
    const r = trends(makeContext(["d", "v"], ["date", "numeric"], rows));
    assert.equal(r.status, "unsupported");
    assert.equal(r.dateColumns[0].reason, "INSUFFICIENT_PERIODS");
    assert.equal(r.dateColumns[0].populatedPeriods, 3);
  });

  test("a measure with too few values is skipped for that measure only", () => {
    const rows = [["2024-01-01", 1, ""], ["2024-02-01", 2, ""], ["2024-03-01", 3, 5], ["2024-04-01", 4, ""], ["2024-05-01", 5, ""]];
    const date = trends(makeContext(["d", "a", "b"], ["date", "numeric", "numeric"], rows)).dateColumns[0];
    const b = date.series.find((s) => s.key === "mean:2");
    assert.equal(b.status, "skipped");
    assert.equal(b.reason, "INSUFFICIENT_PERIODS");
    assert.equal(b.trend, null);
    assert.equal(date.series.find((s) => s.key === "mean:1").status, "analyzed");
  });

  test("at most 2 date columns and 5 measures are used; the rest are reported", () => {
    const names = ["d1", "d2", "d3", ...Array.from({ length: 7 }, (_, i) => `m${i}`)];
    const types = ["date", "date", "date", ...Array(7).fill("numeric")];
    const rows = [1, 2, 3, 4, 5].map((i) => [`2024-0${i}-01`, `2024-0${i}-02`, `2024-0${i}-03`, ...Array.from({ length: 7 }, (_, c) => i * (c + 1))]);
    const r = trends(makeContext(names, types, rows));
    assert.equal(r.dateColumns.length, 2);
    assert.deepEqual(r.skippedColumns, [{ index: 2, name: "d3", reason: "COLUMN_LIMIT" }]);
    assert.equal(r.omittedMeasures, 2);
    assert.equal(r.dateColumns[0].series.length, 6); // count + 5 measures
  });
});

describe("CategoryPatternStrategy", () => {
  test("trends_demo.csv: Channel x Visits, Mobile 192 vs Web 172, spread 20", () => {
    const r = patterns(loadFixture("trends_demo.csv"));
    assert.deepEqual(r.categories.map((c) => [c.name, c.distinctCount]), [["Channel", 2]]);
    assert.equal(r.totalCombinations, 3);
    assert.equal(r.omittedCombinations, 0);
    const visits = r.comparisons.find((c) => c.measureName === "Visits");
    assert.equal(visits.status, "analyzed");
    assert.deepEqual([visits.highest.value, visits.highest.mean, visits.highest.count], ["Mobile", 192, 5]);
    assert.deepEqual([visits.lowest.value, visits.lowest.mean], ["Web", 172]);
    assert.equal(visits.spread, 20);
    assert.equal(visits.overallMean, 182);
    assert.equal(visits.usedRecords, 10);
    assertJsonSafe(r);
  });

  test("sales_small.csv: Region x Revenue sorted by average, highest/lowest over all groups", () => {
    const r = patterns(loadFixture("sales_small.csv"));
    assert.deepEqual(r.categories.map((c) => c.name), ["Region", "Product"]);
    assert.equal(r.totalCombinations, 4); // 2 categories x 2 measures
    const revenue = r.comparisons.find((c) => c.categoryName === "Region" && c.measureName === "Revenue");
    assert.deepEqual(revenue.groups.map((g) => [g.value, g.count, g.sum]), [["South", 3, 10100], ["East", 3, 9600], ["North", 4, 9800], ["West", 2, 3600]]);
    close(revenue.groups[0].mean, 3366.6666666666665);
    assert.equal(revenue.highest.value, "South");
    assert.equal(revenue.lowest.value, "West");
    close(revenue.spread, 3366.6666666666665 - 1800);
    const top = r.categories[0].topValues;
    assert.deepEqual(top.map((t) => [t.value, t.count]), [["North", 4], ["East", 3], ["South", 3], ["West", 2]]);
    close(top[0].percent, (4 / 12) * 100);
  });

  test("text_only.csv has no measures: frequency only, no comparisons, nothing invented", () => {
    const r = patterns(loadFixture("text_only.csv"));
    assert.deepEqual(r.comparisons, []);
    assert.equal(r.totalCombinations, 0);
  });

  test("single-value and high-cardinality columns are skipped with reasons; identifiers are never groups", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ["same", `item${i}`, i, i % 2 ? "a" : "b", i]);
    const r = patterns(makeContext(["one", "many", "id", "ab", "n"], ["categorical", "categorical", "identifier", "categorical", "numeric"], rows));
    assert.deepEqual(r.skippedColumns.map((c) => [c.name, c.reason]), [["one", "SINGLE_VALUE"], ["many", "HIGH_CARDINALITY"], ["id", "IDENTIFIER"]]);
    assert.equal(r.skippedColumns[1].distinctCount, 30);
    assert.deepEqual(r.categories.map((c) => c.name), ["ab"]);
  });

  test("combinations are taken in column order, capped at 20, and the rest are counted", () => {
    const cats = ["c1", "c2", "c3"];
    const nums = Array.from({ length: 8 }, (_, i) => `n${i}`);
    const rows = Array.from({ length: 6 }, (_, r) => [r % 2 ? "x" : "y", r % 3 ? "p" : "q", r % 2 ? "m" : "n", ...nums.map((_, c) => r + c)]);
    const r = patterns(makeContext([...cats, ...nums], [...cats.map(() => "categorical"), ...nums.map(() => "numeric")], rows));
    assert.equal(r.totalCombinations, 24);
    assert.equal(r.omittedCombinations, 4);
    assert.equal(r.comparisons.length, 20);
    assert.deepEqual([r.comparisons[0].categoryName, r.comparisons[0].measureName], ["c1", "n0"]);
    assert.deepEqual([r.comparisons[19].categoryName, r.comparisons[19].measureName], ["c3", "n3"]);
  });

  test("a comparison needs two groups with values, and ignores missing cells", () => {
    const r = patterns(makeContext(["g", "v"], ["categorical", "numeric"], [["a", 1], ["b", ""], ["a", 3], ["b", "NA"]]));
    assert.equal(r.comparisons[0].status, "skipped");
    assert.equal(r.comparisons[0].reason, "NOT_ENOUGH_GROUPS");
    assert.equal(r.comparisons[0].usedRecords, 2);
  });

  test("categories are case-sensitive after trimming, like the statistics", () => {
    const rows = [["North", 1], [" North ", 2], ["north", 3], ["South", 4]];
    const r = patterns(makeContext(["g", "v"], ["categorical", "numeric"], rows));
    assert.deepEqual(r.categories[0].topValues.map((t) => [t.value, t.count]), [["North", 2], ["South", 1], ["north", 1]]); // ties by label, code-point order (deterministic)
  });
});

describe("Day 7 strategies inside the engine", () => {
  test("rows are never modified and the Day 5/6 results are identical to running them alone", () => {
    const context = loadFixture("trends_demo.csv");
    const before = JSON.stringify(context.rows);
    const results = createDefaultEngine().run(context);
    assert.equal(JSON.stringify(context.rows), before);
    assert.deepEqual(results.statistics, new StatisticsStrategy().analyze(context));
    assert.deepEqual(Object.keys(results), ["statistics", "missing", "duplicates", "outliers", "correlations", "trends", "patterns"]);
    assertJsonSafe(results);
  });

  test("the whole engine handles a tiny dataset and an all-text dataset without errors", () => {
    for (const file of ["constant_small.csv", "text_only.csv", "quality_issues.csv", "outlier_scores.csv"]) {
      assertJsonSafe(createDefaultEngine().run(loadFixture(file)), file);
    }
  });
});
