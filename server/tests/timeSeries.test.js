import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_POPULATED_PERIODS,
  buildTimeSeries,
  chooseGranularity,
  periodIndex,
  periodLabel,
  resolveGranularity,
} from "../src/services/analysis/timeSeries.js";

const dateColumn = { index: 0, name: "Date", type: "date" };
const valueColumn = { index: 1, name: "Amount", type: "numeric" };

describe("granularity and period labels", () => {
  test("auto rule: <= 62 days day, <= 1100 days month, else year", () => {
    assert.equal(chooseGranularity(0), "day");
    assert.equal(chooseGranularity(62), "day");
    assert.equal(chooseGranularity(63), "month");
    assert.equal(chooseGranularity(1100), "month");
    assert.equal(chooseGranularity(1101), "year");
  });

  test("labels are 2024-01-05, 2024-01 and 2024, bucketed in UTC", () => {
    const ms = Date.UTC(2024, 0, 31, 23, 59, 59);
    assert.equal(periodLabel(periodIndex(ms, "day"), "day"), "2024-01-31");
    assert.equal(periodLabel(periodIndex(ms, "month"), "month"), "2024-01");
    assert.equal(periodLabel(periodIndex(ms, "year"), "year"), "2024");
    assert.equal(periodLabel(periodIndex(Date.UTC(2023, 11, 31), "month") + 1, "month"), "2024-01");
  });

  test("resolveGranularity reads the span of all valid dates; manual choice wins; no dates gives null", () => {
    const rows = [["2024-01-05"], ["2024-04-12"], [""], ["not a date"]];
    assert.deepEqual(resolveGranularity(rows, dateColumn), { granularity: "month", mode: "auto", validDates: 2 });
    assert.deepEqual(resolveGranularity(rows, dateColumn, "day"), { granularity: "day", mode: "manual", validDates: 2 });
    assert.equal(resolveGranularity([[""], ["x"]], dateColumn), null);
  });
});

describe("buildTimeSeries", () => {
  const rows = [
    ["2024-01-10", 10],
    ["2024-01-20", 30],
    ["2024-03-05", 100],
    ["2024-03-06", "NA"], // missing measure: skipped, not zero
    ["", 5], // missing date: skipped
  ];

  test("an empty month is a gap (null), never zero; the sum and mean are of real values only", () => {
    const sums = buildTimeSeries({ rows, dateColumn, valueColumn, aggregation: "sum", granularity: "month" });
    assert.deepEqual(sums.points.map((p) => [p.period, p.value, p.count, p.offset]), [
      ["2024-01", 40, 2, 0],
      ["2024-02", null, 0, 1],
      ["2024-03", 100, 1, 2],
    ]);
    assert.equal(sums.emptyPeriods, 1);
    assert.equal(sums.populatedCount, 2);
    assert.equal(sums.usedRecords, 3);
    assert.equal(sums.skippedRecords, 2);
    const means = buildTimeSeries({ rows, dateColumn, valueColumn, aggregation: "mean", granularity: "month" });
    assert.equal(means.points[0].value, 20);
  });

  test("counting records needs no value column and counts rows with a valid date", () => {
    const counts = buildTimeSeries({ rows, dateColumn, valueColumn: null, aggregation: "count", granularity: "month" });
    assert.deepEqual(counts.points.map((p) => p.value), [2, null, 2]);
  });

  test("more than 500 periods with data is refused (tooManyPeriods) instead of building a huge result", () => {
    const many = Array.from({ length: MAX_POPULATED_PERIODS + 1 }, (_, i) => [new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10), 1]);
    const result = buildTimeSeries({ rows: many, dateColumn, valueColumn, aggregation: "sum", granularity: "day" });
    assert.equal(result.tooManyPeriods, true);
    assert.deepEqual(result.points, []);
  });

  test("when the calendar range is huge, only periods with data are listed", () => {
    const wide = [["1000-01-01", 1], ["2000-01-01", 2], ["2024-01-01", 3]];
    const result = buildTimeSeries({ rows: wide, dateColumn, valueColumn, aggregation: "sum", granularity: "year" });
    assert.equal(result.listsEmptyPeriods, false);
    assert.equal(result.points.length, 3);
    assert.equal(result.emptyPeriods, 1022); // 1,025 calendar years minus 3 with data
  });
});
