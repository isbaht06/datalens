import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { summarizeNumbers } from "../src/services/analysis/statisticsMath.js";
import { CorrelationStrategy } from "../src/services/analysis/strategies/CorrelationStrategy.js";
import { StatisticsStrategy } from "../src/services/analysis/strategies/StatisticsStrategy.js";
import { TrendStrategy } from "../src/services/analysis/strategies/TrendStrategy.js";
import { ChartBuilder } from "../src/services/charts/ChartBuilder.js";
import { ChartStrategy } from "../src/services/charts/ChartStrategy.js";
import { parseChartQuery } from "../src/services/charts/chartRequest.js";
import { createDefaultChartBuilder } from "../src/services/charts/index.js";
import { assertJsonSafe, loadFixture, makeContext } from "./helpers/loadFixture.js";

// Chart strategies (Day 7). Fixture tests use sales_small.csv / trends_demo.csv; expected numbers
// were calculated independently (Python), see sample-data/TEST_NOTES.md.

const builder = createDefaultChartBuilder();
const sales = loadFixture("sales_small.csv"); // Date, Region, Product, Units, Revenue (indexes 0-4)
const trendsDemo = loadFixture("trends_demo.csv"); // Date, Channel, Visits, Signups, Bounce (0-4)
const close = (a, b, digits = 9) => assert.ok(Math.abs(a - b) < 10 ** -digits, `${a} is not close to ${b}`);
const make = (query, context = sales) => builder.build(parseChartQuery(query), context);
const rejects = (query, context, pattern) =>
  assert.throws(() => make(query, context), (error) => error.code === "INVALID_CHART_REQUEST" && pattern.test(error.message), `expected ${JSON.stringify(query)} to be rejected with ${pattern}`);

describe("parseChartQuery", () => {
  test("accepts a full query and turns numbers into integers", () => {
    assert.deepEqual(parseChartQuery({ type: "bar", x: "1", y: "4", agg: "mean", limit: "5", bins: "10", granularity: "month" }), {
      type: "bar", x: 1, y: 4, aggregation: "mean", bins: 10, granularity: "month", limit: 5,
    });
    assert.deepEqual(parseChartQuery({ type: "histogram", x: "3" }), { type: "histogram", x: 3, y: null, aggregation: null, bins: null, granularity: null, limit: null });
  });

  test("rejects missing or unknown values with a clear message", () => {
    const bad = (query, pattern) => assert.throws(() => parseChartQuery(query), (e) => e.code === "INVALID_CHART_REQUEST" && pattern.test(e.message));
    bad({}, /Choose a chart type/);
    bad({ type: "radar", x: "1" }, /Unknown chart type "radar"/);
    bad({ type: "bar" }, /X column/);
    bad({ type: "bar", x: "-1" }, /whole number/);
    bad({ type: "bar", x: "1.5" }, /whole number/);
    bad({ type: "bar", x: "abc" }, /whole number/);
    bad({ type: "bar", x: ["1", "2"] }, /once/);
    bad({ type: "bar", x: "1", agg: "total" }, /Unknown aggregation/);
    bad({ type: "histogram", x: "1", bins: "4" }, /between 5 and 30/);
    bad({ type: "histogram", x: "1", bins: "31" }, /between 5 and 30/);
    bad({ type: "line", x: "1", granularity: "week" }, /granularity/);
  });
});

describe("ChartBuilder (Strategy context)", () => {
  test("the default builder has the five chart types; ChartStrategy is abstract", () => {
    assert.deepEqual(builder.types, ["bar", "line", "pie", "histogram", "scatter"]);
    assert.throws(() => new ChartStrategy(), /abstract/);
    class NoType extends ChartStrategy {}
    assert.throws(() => new NoType().type, /type/);
    assert.throws(() => new NoType().build(), /build/);
  });

  test("validates its strategies and routes by type", () => {
    assert.throws(() => new ChartBuilder([]), /at least one/);
    assert.throws(() => new ChartBuilder([{}]), /extend ChartStrategy/);
    class Fake extends ChartStrategy {
      get type() { return "fake"; }
      build() { return { title: "fake", data: [] }; }
    }
    assert.throws(() => new ChartBuilder([new Fake(), new Fake()]), /Two strategies/);
    assert.deepEqual(new ChartBuilder([new Fake()]).build({ type: "fake" }, {}), { chartType: "fake", title: "fake", data: [] });
    assert.throws(() => new ChartBuilder([new Fake()]).build({ type: "bar" }, {}), /Unknown chart type/);
  });
});

describe("bar chart", () => {
  test("count by Region: North 4, East 3, South 3 (tie by label), West 2", () => {
    const c = make({ type: "bar", x: 1 });
    assert.equal(c.chartType, "bar");
    assert.equal(c.title, "Number of records by Region");
    assert.equal(c.aggregation, "count");
    assert.deepEqual(c.data.map((d) => [d.label, d.value]), [["North", 4], ["East", 3], ["South", 3], ["West", 2]]);
    assert.deepEqual([c.meta.totalRecords, c.meta.usedRecords, c.meta.skippedMissing, c.meta.groupCount, c.meta.omittedGroups], [12, 12, 0, 4, 0]);
    assertJsonSafe(c);
  });

  test("sum, mean, median, min and max of Revenue by Region (Python values)", () => {
    const sum = make({ type: "bar", x: 1, y: 4 });
    assert.equal(sum.title, "Sum of Revenue by Region");
    assert.deepEqual(sum.data.map((d) => [d.label, d.value, d.count]), [["South", 10100, 3], ["North", 9800, 4], ["East", 9600, 3], ["West", 3600, 2]]);
    const mean = make({ type: "bar", x: 1, y: 4, agg: "mean" });
    assert.deepEqual(mean.data.map((d) => d.label), ["South", "East", "North", "West"]);
    close(mean.data[0].value, 3366.6666666666665);
    assert.deepEqual(make({ type: "bar", x: 1, y: 4, agg: "median" }).data.map((d) => [d.label, d.value]), [["East", 4000], ["South", 2800], ["North", 2700], ["West", 1800]]);
    assert.deepEqual(make({ type: "bar", x: 1, y: 4, agg: "max" }).data[0], { label: "South", value: 4800, count: 3 });
    assert.deepEqual(make({ type: "bar", x: 1, y: 4, agg: "min" }).data.at(-1), { label: "North", value: 1200, count: 4 }); // North holds the overall minimum 1200
  });

  test("limit shows the top N and reports what was left out", () => {
    const c = make({ type: "bar", x: 1, y: 4, limit: 2 });
    assert.deepEqual(c.data.map((d) => d.label), ["South", "North"]);
    assert.equal(c.meta.omittedGroups, 2);
    assert.equal(c.meta.groupCount, 4);
    assert.match(c.notes[0], /top 2 of 4/);
    rejects({ type: "bar", x: 1, limit: 0 }, sales, /1 to 25/);
    rejects({ type: "bar", x: 1, limit: 26 }, sales, /1 to 25/);
  });

  test("rows with a missing category or measure are skipped and counted, never counted as zero", () => {
    const context = makeContext(["g", "v"], ["categorical", "numeric"], [["a", 1], ["a", "NA"], ["b", 5], ["", 9], ["b", "x"]]);
    const c = make({ type: "bar", x: 0, y: 1 }, context);
    assert.deepEqual(c.data.map((d) => [d.label, d.value, d.count]), [["b", 5, 1], ["a", 1, 1]]);
    assert.deepEqual([c.meta.usedRecords, c.meta.skippedMissing], [2, 3]);
  });

  test("negative values are drawn (axis rules are the client's job) and booleans are valid groups", () => {
    const context = makeContext(["flag", "v"], ["boolean", "numeric"], [[true, -5], [false, 3], [true, -1]]);
    const c = make({ type: "bar", x: 0, y: 1 }, context);
    assert.deepEqual(c.data.map((d) => [d.label, d.value]), [["false", 3], ["true", -6]]);
  });

  test("invalid combinations are rejected with a reason", () => {
    rejects({ type: "bar", x: 3 }, sales, /X for a bar chart must be a category or true\/false column, but "Units" is a numeric column/);
    rejects({ type: "bar", x: 0 }, sales, /"Date" is a date column/);
    rejects({ type: "bar", x: 1, y: 2 }, sales, /Y for a bar chart must be a numeric column/);
    rejects({ type: "bar", x: 1, agg: "sum" }, sales, /needs a numeric Y column/);
    rejects({ type: "bar", x: 1, y: 4, agg: "count" }, sales, /leave Y empty/);
    rejects({ type: "bar", x: 9 }, sales, /Column 9 does not exist/);
    const withId = makeContext(["id", "v"], ["identifier", "numeric"], [[1, 1], [2, 2]]);
    rejects({ type: "bar", x: 0 }, withId, /identifier/);
    rejects({ type: "bar", x: 1, y: 0 }, makeContext(["g", "id"], ["categorical", "identifier"], [["a", 1]]), /identifier/);
    rejects({ type: "bar", x: 0 }, makeContext(["empty"], [null], [[""], ["NA"]]), /no values/);
    rejects({ type: "bar", x: 0, y: 1 }, makeContext(["g", "v"], ["categorical", "numeric"], [["a", ""], ["", 1]]), /No row has a value in both/);
  });

  test("an overflowing group sum is dropped and counted, not returned as Infinity", () => {
    const context = makeContext(["g", "v"], ["categorical", "numeric"], [["a", 1e308], ["a", 1e308], ["b", 2]]);
    const c = make({ type: "bar", x: 0, y: 1 }, context);
    assert.deepEqual(c.data.map((d) => d.label), ["b"]);
    assert.equal(c.meta.droppedGroups, 1);
    assertJsonSafe(c);
  });
});

describe("pie chart", () => {
  test("sum of Revenue by Region: shares of 33,100", () => {
    const c = make({ type: "pie", x: 1, y: 4 });
    assert.equal(c.meta.total, 33100);
    assert.deepEqual(c.data.map((d) => [d.label, d.value]), [["South", 10100], ["North", 9800], ["East", 9600], ["West", 3600]]);
    close(c.data[0].percent, (10100 / 33100) * 100);
    close(c.data.reduce((total, d) => total + d.percent, 0), 100);
    assert.deepEqual(c.notes, []);
  });

  test("record counts work without a Y column", () => {
    const c = make({ type: "pie", x: 2 });
    assert.deepEqual(c.data.map((d) => [d.label, d.value]), [["Laptop", 5], ["Phone", 4], ["Tablet", 3]]);
    assert.equal(c.meta.total, 12);
  });

  test("limit folds the smaller groups into one 'Other' slice that keeps the total", () => {
    const c = make({ type: "pie", x: 1, y: 4, limit: 2 });
    assert.deepEqual(c.data.map((d) => [d.label, d.value, Boolean(d.isOther)]), [["South", 10100, false], ["North", 9800, false], ["Other", 13200, true]]);
    assert.equal(c.data[2].count, 5);
    assert.equal(c.meta.otherGroups, 2);
    close(c.data.reduce((total, d) => total + d.percent, 0), 100);
    assert.match(c.notes[0], /2 smaller groups/);
  });

  test("negative values, a zero total and non-additive aggregations are rejected safely", () => {
    const negative = makeContext(["g", "v"], ["categorical", "numeric"], [["a", 5], ["b", -2]]);
    rejects({ type: "pie", x: 0, y: 1 }, negative, /negative values/);
    const zero = makeContext(["g", "v"], ["categorical", "numeric"], [["a", 0], ["b", 0]]);
    rejects({ type: "pie", x: 0, y: 1 }, zero, /total of every group is 0/);
    rejects({ type: "pie", x: 1, y: 4, agg: "mean" }, sales, /sum only/);
    rejects({ type: "pie", x: 3 }, sales, /category/);
    rejects({ type: "pie", x: 1, limit: 1 }, sales, /2 to 12/);
  });

  test("groups with a value of exactly 0 are not drawn but are reported", () => {
    const context = makeContext(["g", "v"], ["categorical", "numeric"], [["a", 5], ["b", 0], ["c", 5]]);
    const c = make({ type: "pie", x: 0, y: 1 }, context);
    assert.deepEqual(c.data.map((d) => d.label), ["a", "c"]);
    assert.equal(c.meta.zeroGroups, 1);
    assert.match(c.notes[0], /value of 0/);
  });
});

describe("line chart", () => {
  test("sum of Revenue by month: 6500, 7400, 12000, 7200", () => {
    const c = make({ type: "line", x: 0, y: 4 });
    assert.equal(c.meta.granularity, "month");
    assert.equal(c.meta.granularityMode, "auto");
    assert.deepEqual(c.data.map((d) => [d.period, d.value, d.count]), [["2024-01", 6500, 3], ["2024-02", 7400, 3], ["2024-03", 12000, 4], ["2024-04", 7200, 2]]);
    assert.equal(c.meta.emptyPeriods, 0);
    assert.equal(c.aggregation, "sum");
    assertJsonSafe(c);
  });

  test("record count per month, and an explicit day granularity lists the empty days as gaps", () => {
    assert.deepEqual(make({ type: "line", x: 0 }).data.map((d) => d.value), [3, 3, 4, 2]);
    const days = make({ type: "line", x: 0, y: 4, granularity: "day" });
    assert.equal(days.meta.granularityMode, "manual");
    assert.equal(days.data.length, 99); // 2024-01-05 .. 2024-04-12 inclusive (leap year)
    assert.equal(days.meta.periodCount, 12);
    assert.equal(days.meta.emptyPeriods, 87);
    assert.equal(days.data.filter((d) => d.value === null).length, 87);
    assert.match(days.notes[0], /gaps, not as zero/);
  });

  test("trends_demo.csv: the missing March is a null gap", () => {
    const c = make({ type: "line", x: 0, y: 2, agg: "mean" }, trendsDemo);
    assert.deepEqual(c.data.map((d) => d.value), [110, 140, null, 180, 220, 260]);
    assert.equal(c.meta.emptyPeriods, 1);
  });

  test("a line chart of 'mean' shows the same numbers as the trend analysis (consistency)", () => {
    const trend = new TrendStrategy().analyze(trendsDemo).dateColumns[0].series.find((s) => s.key === "mean:2");
    const chart = make({ type: "line", x: 0, y: 2, agg: "mean" }, trendsDemo);
    assert.deepEqual(chart.data.map((d) => [d.period, d.value]), trend.points.map((p) => [p.period, p.value]));
  });

  test("rejects non-date X, a single period, too many periods and an unusable granularity", () => {
    rejects({ type: "line", x: 1, y: 4 }, sales, /must be a date column/);
    rejects({ type: "line", x: 0, y: 1 }, sales, /Y for a line chart must be a numeric column/);
    rejects({ type: "line", x: 0, y: 4, agg: "count" }, sales, /leave Y empty/);
    rejects({ type: "line", x: 0, y: 4, granularity: "year" }, sales, /single year/);
    const daily = Array.from({ length: 600 }, (_, i) => [new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10), i]);
    rejects({ type: "line", x: 0, y: 1, granularity: "day" }, makeContext(["d", "v"], ["date", "numeric"], daily), /more than 500 periods/);
    assert.equal(make({ type: "line", x: 0, y: 1 }, makeContext(["d", "v"], ["date", "numeric"], daily)).meta.granularity, "month"); // auto picks month
  });
});

describe("histogram", () => {
  test("Revenue: Sturges gives 5 bins of width 720 with counts 3, 3, 3, 2, 1", () => {
    const c = make({ type: "histogram", x: 4 });
    assert.equal(c.meta.binCount, 5);
    assert.equal(c.meta.binMode, "auto");
    assert.equal(c.meta.binWidth, 720);
    assert.deepEqual([c.meta.min, c.meta.max], [1200, 4800]);
    assert.deepEqual(c.data.map((d) => d.count), [3, 3, 3, 2, 1]);
    assert.deepEqual([c.data[0].binStart, c.data[0].binEnd, c.data[4].binStart, c.data[4].binEnd], [1200, 1920, 4080, 4800]);
    assert.equal(c.data.reduce((total, d) => total + d.count, 0), c.meta.usedRecords); // every value counted once
  });

  test("a manual bin count is honoured; the maximum falls in the last bin; counts add up", () => {
    const c = make({ type: "histogram", x: 4, bins: 6 });
    assert.equal(c.meta.binMode, "manual");
    assert.equal(c.data.length, 6);
    assert.equal(c.data.at(-1).count, 1); // 4800 is the maximum
    assert.equal(c.data.reduce((total, d) => total + d.count, 0), 12);
  });

  test("agrees with the statistics: same min, max, mean and median", () => {
    const c = make({ type: "histogram", x: 4 });
    const stats = summarizeNumbers([2400, 2500, 1600, 3000, 1600, 2800, 4000, 1200, 2000, 4800, 4000, 3200]);
    assert.deepEqual([c.meta.min, c.meta.max, c.meta.mean, c.meta.median], [stats.min, stats.max, stats.mean, stats.median]);
    const reported = new StatisticsStrategy().analyze(sales).columns.find((col) => col.name === "Revenue").details;
    assert.deepEqual([c.meta.min, c.meta.max, c.meta.mean, c.meta.median], [reported.min, reported.max, reported.mean, reported.median]);
  });

  test("Sturges is kept between 5 and 30 bins", () => {
    const many = makeContext(["v"], ["numeric"], Array.from({ length: 5000 }, (_, i) => [i]));
    assert.equal(make({ type: "histogram", x: 0 }, many).meta.binCount, 14); // ceil(log2(5000) + 1)
    const tiny = makeContext(["v"], ["numeric"], [[1], [2]]);
    assert.equal(make({ type: "histogram", x: 0 }, tiny).meta.binCount, 5);
  });

  test("rejects a constant column, fewer than 2 values, a Y column and non-numeric X", () => {
    rejects({ type: "histogram", x: 0 }, makeContext(["v"], ["numeric"], [[5], [5], [5]]), /Every value of "v" is 5/);
    rejects({ type: "histogram", x: 0 }, makeContext(["v"], ["numeric"], [[5], [""], ["NA"]]), /at least 2 valid numbers/);
    rejects({ type: "histogram", x: 3, y: 4 }, sales, /Leave the Y column empty/);
    rejects({ type: "histogram", x: 1 }, sales, /numeric/);
  });
});

describe("scatter chart", () => {
  test("Units vs Revenue: 12 points and r = 0.6946242048812822, the same as the Correlation tab", () => {
    const c = make({ type: "scatter", x: 3, y: 4 });
    assert.equal(c.data.length, 12);
    assert.deepEqual(c.data[0], { x: 3, y: 2400, rowNumber: 1 });
    assert.equal(c.meta.sampled, false);
    assert.equal(c.meta.correlation.status, "analyzed");
    close(c.meta.correlation.r, 0.6946242048812822);
    const tab = new CorrelationStrategy().analyze(sales).pairs[0];
    assert.equal(c.meta.correlation.r, tab.r);
    assert.equal(c.meta.correlation.n, tab.n);
  });

  test("only complete pairs are plotted, with their real row numbers", () => {
    const context = makeContext(["a", "b"], ["numeric", "numeric"], [[1, 2], [2, ""], [3, 6], ["x", 1], [4, 8]]);
    const c = make({ type: "scatter", x: 0, y: 1 }, context);
    assert.deepEqual(c.data.map((d) => d.rowNumber), [1, 3, 5]);
    assert.deepEqual(c.meta.correlation, { status: "skipped", reason: "TOO_FEW_PAIRS", n: 3, minPairs: 5 });
    assert.equal(c.meta.skippedMissing, 2);
  });

  test("more than 1,000 points are thinned deterministically; r still uses every pair", () => {
    const rows = Array.from({ length: 2500 }, (_, i) => [i, 2 * i + (i % 7)]);
    const context = makeContext(["a", "b"], ["numeric", "numeric"], rows);
    const first = make({ type: "scatter", x: 0, y: 1 }, context);
    assert.equal(first.meta.sampled, true);
    assert.equal(first.meta.sampleStep, 3);
    assert.equal(first.data.length, 834);
    assert.equal(first.meta.pairCount, 2500);
    assert.equal(first.meta.correlation.n, 2500);
    assert.deepEqual(make({ type: "scatter", x: 0, y: 1 }, context), first); // deterministic
    assert.match(first.notes[0], /834 of 2500/);
  });

  test("rejects a missing Y, the same column twice and non-numeric columns", () => {
    rejects({ type: "scatter", x: 3 }, sales, /needs a numeric Y/);
    rejects({ type: "scatter", x: 3, y: 3 }, sales, /two different columns/);
    rejects({ type: "scatter", x: 3, y: 1 }, sales, /Y for a scatter chart must be a numeric column/);
    rejects({ type: "scatter", x: 0, y: 1 }, makeContext(["a", "b"], ["numeric", "numeric"], [[1, ""], ["", 2]]), /Fewer than 2 rows/);
  });
});

describe("every chart", () => {
  test("never changes the rows and always returns JSON-safe results", () => {
    const before = JSON.stringify(sales.rows);
    const queries = [
      { type: "bar", x: 1, y: 4 }, { type: "pie", x: 2 }, { type: "line", x: 0, y: 3, agg: "mean" },
      { type: "histogram", x: 3 }, { type: "scatter", x: 3, y: 4 },
    ];
    for (const query of queries) {
      const chart = make(query);
      assertJsonSafe(chart, query.type);
      assert.equal(chart.chartType, query.type);
      assert.ok(chart.title && chart.series.length >= 1 && Array.isArray(chart.data) && Array.isArray(chart.notes));
    }
    assert.equal(JSON.stringify(sales.rows), before);
  });

  test("text-only data still allows category charts and rejects numeric ones with a reason", () => {
    const text = loadFixture("text_only.csv");
    const firstCategory = text.columns.find((c) => c.type === "categorical");
    assert.equal(make({ type: "bar", x: firstCategory.index }, text).chartType, "bar");
    rejects({ type: "histogram", x: firstCategory.index }, text, /numeric/);
  });
});
