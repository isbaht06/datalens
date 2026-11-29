import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { getParserCreator } from "../src/services/parsing/parserSelector.js";
import { inferColumnTypes } from "../src/services/profiling/inferColumnTypes.js";
import { StatisticsStrategy } from "../src/services/analysis/strategies/StatisticsStrategy.js";

// Runs the strategy on the REAL sample-data files, parsed by the real CSV parser and typed by
// the real type inference. Expected values come from sample-data/TEST_NOTES.md (hand-calculated).

const LIMITS = { maxRows: 100000, maxColumns: 200 };
const close = (actual, expected, digits = 4) =>
  assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not close to ${expected}`);

function analyzeCsv(fileName) {
  const buffer = fs.readFileSync(new URL(`../../sample-data/${fileName}`, import.meta.url));
  const parsed = getParserCreator(".csv").parseFile({ buffer }, LIMITS);
  const columns = inferColumnTypes(parsed.columns, parsed.rows);
  const result = new StatisticsStrategy().analyze({ columns, rows: parsed.rows });
  const byName = Object.fromEntries(result.columns.map((c) => [c.name, c]));
  return { result, byName };
}

describe("StatisticsStrategy on sample data", () => {
  test("sales_small.csv: numeric, categorical and date columns", () => {
    const { result, byName } = analyzeCsv("sales_small.csv");
    assert.equal(result.rowCount, 12);
    assert.equal(result.columnCount, 5);

    const units = byName.Units;
    assert.equal(units.type, "numeric");
    assert.equal(units.validCount, 12);
    assert.equal(units.missingCount, 0);
    assert.equal(units.details.mean, 4.75);
    assert.equal(units.details.median, 4.5);
    assert.equal(units.details.min, 2);
    assert.equal(units.details.max, 8);
    close(units.details.stdDev, 1.7645);

    const revenue = byName.Revenue.details;
    assert.equal(revenue.sum, 33100);
    assert.equal(revenue.median, 2650);
    close(revenue.stdDev, 1103.27, 2);

    const region = byName.Region.details;
    assert.equal(region.kind, "categorical");
    assert.equal(region.distinctCount, 4);
    assert.deepEqual(
      region.topValues.map((v) => [v.value, v.count]),
      [["North", 4], ["East", 3], ["South", 3], ["West", 2]], // ties ordered by value
    );
    close(region.topValues[0].percent, (4 / 12) * 100);
    assert.equal(region.otherCount, 0);

    const product = byName.Product.details;
    assert.deepEqual(
      product.topValues.map((v) => [v.value, v.count]),
      [["Laptop", 5], ["Phone", 4], ["Tablet", 3]],
    );

    const date = byName.Date;
    assert.equal(date.type, "date");
    assert.equal(date.details.earliest, "2024-01-05");
    assert.equal(date.details.latest, "2024-04-12");
    assert.equal(date.details.spanDays, 98); // Jan 5 to Apr 12, 2024 (leap year)
  });

  test("quality_issues.csv: missing cells are counted and excluded from statistics", () => {
    const { byName } = analyzeCsv("quality_issues.csv");
    assert.equal(byName.Customer.missingCount, 0);
    assert.equal(byName.City.missingCount, 1);
    assert.equal(byName.Age.missingCount, 3);
    assert.equal(byName.Spend.missingCount, 1);

    const age = byName.Age;
    assert.equal(age.validCount, 7);
    assert.equal(age.totalCount, 10);
    close(age.missingPercent, 30);
    close(age.details.mean, 246 / 7); // 28+35+41+28+52+33+29 = 246
    assert.equal(age.details.min, 28);
    assert.equal(age.details.max, 52);

    const spend = byName.Spend.details;
    assert.equal(spend.count, 9);
    close(spend.mean, 1105 / 9);

    const city = byName.City.details;
    assert.equal(city.distinctCount, 4);
    assert.deepEqual(city.topValues[0], { value: "Lahore", count: 4, percent: (4 / 9) * 100 });
  });

  test("outlier_scores.csv: Score statistics; Employee is a categorical id-like text column", () => {
    const { byName } = analyzeCsv("outlier_scores.csv");
    const score = byName.Score.details;
    close(score.mean, 690 / 11);
    assert.equal(score.median, 55);
    assert.equal(score.q1, 53.5);
    assert.equal(score.q3, 57.5);
    assert.equal(score.max, 140);
  });

  test("text_only.csv: no numeric or date summaries at all", () => {
    const { result, byName } = analyzeCsv("text_only.csv");
    assert.ok(result.columns.every((c) => c.details.kind === "categorical"));
    assert.deepEqual(
      byName.City.details.topValues.map((v) => [v.value, v.count]),
      [["Lahore", 3], ["Islamabad, Pakistan", 2], ["Karachi", 1], ["Multan", 1], ["Quetta", 1]],
    );
    assert.deepEqual(
      byName.Department.details.topValues.map((v) => [v.value, v.count]),
      [["Design", 3], ["Engineering", 3], ["Marketing", 2]],
    );
  });

  test("constant_small.csv: constant column has SD 0 and IQR 0", () => {
    const { byName } = analyzeCsv("constant_small.csv");
    assert.equal(byName.Score.details.stdDev, 0);
    assert.equal(byName.Score.details.iqr, 0);
    assert.equal(byName.Score.details.mean, 5);
  });

  test("no result contains NaN or Infinity, and results survive JSON", () => {
    for (const file of ["sales_small.csv", "quality_issues.csv", "outlier_scores.csv", "constant_small.csv", "text_only.csv"]) {
      const { result } = analyzeCsv(file);
      const walk = (value) => {
        if (typeof value === "number") assert.ok(Number.isFinite(value), `${file}: ${value}`);
        else if (value && typeof value === "object") Object.values(value).forEach(walk);
      };
      walk(result);
      assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
    }
  });
});

describe("StatisticsStrategy on in-memory columns", () => {
  const analyze = (columns, rows) => new StatisticsStrategy().analyze({ columns, rows });
  const col = (index, name, type) => ({ index, name, type });

  test("identifier: distinct count only, never numeric statistics", () => {
    const { columns } = analyze([col(0, "Order ID", "identifier")], [["1001"], ["1002"], ["1002"], [""]]);
    assert.deepEqual(columns[0].details, { kind: "identifier", distinctCount: 2, isUnique: false });
    assert.equal(columns[0].missingCount, 1);
    assert.equal(columns[0].details.mean, undefined);
  });

  test("boolean: true and false counts for native and text values", () => {
    const { columns } = analyze([col(0, "Active", "boolean")], [[true], ["TRUE"], ["false"], [false], [""]]);
    assert.deepEqual(columns[0].details, { kind: "boolean", trueCount: 2, falseCount: 2 });
  });

  test("date: compares real instants, so time zone offsets are respected", () => {
    const rows = [["2024-01-01T10:00:00+05:00"], ["2024-01-01T06:00:00Z"], ["2024-01-02"]];
    const { columns } = analyze([col(0, "When", "date")], rows);
    // 10:00+05:00 is 05:00Z, which is earlier than 06:00Z
    assert.equal(columns[0].details.earliest, "2024-01-01T10:00:00+05:00");
    assert.equal(columns[0].details.latest, "2024-01-02");
  });

  test("a column with every cell missing (type null) is reported as empty", () => {
    const { columns } = analyze([col(0, "Notes", null)], [[""], ["NA"], [null]]);
    assert.equal(columns[0].validCount, 0);
    assert.equal(columns[0].missingCount, 3);
    assert.equal(columns[0].missingPercent, 100);
    assert.deepEqual(columns[0].details, { kind: "empty" });
  });

  test("a single numeric value: SD is null", () => {
    const { columns } = analyze([col(0, "X", "numeric")], [[42], [""]]);
    assert.equal(columns[0].details.stdDev, null);
    assert.equal(columns[0].details.mean, 42);
  });

  test("numeric text values and native numbers are both read; categorical keeps case", () => {
    const num = analyze([col(0, "N", "numeric")], [["1.5"], [2.5], [" 3 "]]).columns[0].details;
    assert.equal(num.sum, 7);
    const cat = analyze([col(0, "C", "categorical")], [["a"], ["A"], [" a "]]).columns[0].details;
    assert.deepEqual(cat.topValues.map((v) => [v.value, v.count]), [["a", 2], ["A", 1]]);
  });

  test("more than 10 distinct categories: top 10 shown, the rest counted in otherCount", () => {
    const rows = Array.from({ length: 12 }, (_, i) => [`v${String(i).padStart(2, "0")}`]);
    const d = analyze([col(0, "C", "categorical")], rows).columns[0].details;
    assert.equal(d.distinctCount, 12);
    assert.equal(d.topValues.length, 10);
    assert.equal(d.otherCount, 2);
  });
});
