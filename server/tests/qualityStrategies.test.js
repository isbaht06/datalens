import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { getParserCreator } from "../src/services/parsing/parserSelector.js";
import { inferColumnTypes } from "../src/services/profiling/inferColumnTypes.js";
import { DuplicateRowsStrategy } from "../src/services/analysis/strategies/DuplicateRowsStrategy.js";
import { MissingValuesStrategy } from "../src/services/analysis/strategies/MissingValuesStrategy.js";
import { OutlierIqrStrategy } from "../src/services/analysis/strategies/OutlierIqrStrategy.js";

// Day 6 strategies. Fixture tests use the real sample-data files, the real CSV parser and the
// real type inference; expected values are hand-calculated (sample-data/TEST_NOTES.md).

const LIMITS = { maxRows: 100000, maxColumns: 200 };
const close = (a, b, digits = 6) => assert.ok(Math.abs(a - b) < 10 ** -digits, `${a} is not close to ${b}`);

function load(fileName) {
  const buffer = fs.readFileSync(new URL(`../../sample-data/${fileName}`, import.meta.url));
  const parsed = getParserCreator(".csv").parseFile({ buffer }, LIMITS);
  return { columns: inferColumnTypes(parsed.columns, parsed.rows), rows: parsed.rows };
}
const col = (index, name, type) => ({ index, name, type });

describe("MissingValuesStrategy", () => {
  const run = (context) => new MissingValuesStrategy().analyze(context);

  test("quality_issues.csv: City 1, Age 3, Spend 1 = 5 of 40 cells (12.5%)", () => {
    const r = run(load("quality_issues.csv"));
    assert.equal(r.totalCells, 40);
    assert.equal(r.missingCells, 5);
    close(r.missingPercent, 12.5);
    assert.deepEqual(r.columns.map((c) => [c.name, c.missingCount]), [["Customer", 0], ["City", 1], ["Age", 3], ["Spend", 1]]);
    close(r.columns[2].missingPercent, 30);
    assert.equal(r.rowsWithMissing, 5); // data rows 2, 3, 4, 7, 8
    assert.equal(r.completeRows, 5);
    assert.deepEqual(r.worstRows.map((w) => w.rowNumber), [2, 3, 4, 7, 8]);
    assert.ok(r.worstRows.every((w) => w.missingCount === 1));
  });

  test("sales_small.csv has no missing cells", () => {
    const r = run(load("sales_small.csv"));
    assert.equal(r.missingCells, 0);
    assert.equal(r.rowsWithMissing, 0);
    assert.deepEqual(r.worstRows, []);
  });

  test("placeholders NA, N/A, NULL, NaN and blanks are missing; 0 and None are not", () => {
    const rows = [["NA", "x"], ["n/a", "x"], [" null ", "x"], [NaN, "x"], ["", "x"], [null, "x"], [0, "x"], ["None", "x"], ["-", "x"]];
    const r = run({ columns: [col(0, "A", "categorical"), col(1, "B", "categorical")], rows });
    assert.equal(r.columns[0].missingCount, 6);
    assert.equal(r.columns[1].missingCount, 0);
    assert.equal(r.rowsWithMissing, 6);
  });

  test("the worst rows are ordered by missing count, then row number, and capped at 10", () => {
    const rows = Array.from({ length: 12 }, () => ["", ""]);
    rows[4] = ["", "x"]; // one missing only
    rows[7] = ["a", "b"]; // none
    const r = run({ columns: [col(0, "A", null), col(1, "B", null)], rows });
    assert.equal(r.worstRows.length, 10);
    assert.deepEqual(r.worstRows[0], { rowNumber: 1, missingCount: 2 });
    assert.ok(!r.worstRows.some((w) => w.rowNumber === 8));
  });

  test("no columns or rows does not divide by zero", () => {
    const r = run({ columns: [], rows: [] });
    assert.equal(r.missingPercent, 0);
    assert.equal(r.completeRows, 0);
  });
});

describe("DuplicateRowsStrategy", () => {
  const run = (context) => new DuplicateRowsStrategy().analyze(context);

  test("quality_issues.csv: 2 duplicates, data rows 5 and 8; first occurrences are not counted", () => {
    const r = run(load("quality_issues.csv"));
    assert.equal(r.duplicateCount, 2);
    assert.equal(r.uniqueRowCount, 8);
    assert.equal(r.repeatedRowGroups, 2);
    close(r.duplicatePercent, 20);
    assert.deepEqual(r.examples.map((e) => [e.rowNumber, e.duplicateOfRow]), [[5, 1], [8, 2]]);
    assert.deepEqual(r.examples[0].values, ["Ayesha", "Lahore", "28", "120"]);
    assert.deepEqual(r.examples[1].values, ["Bilal", "Karachi", null, "95"]); // null = missing
    assert.deepEqual(r.columnNames, ["Customer", "City", "Age", "Spend"]);
  });

  test("datasets without duplicates report 0", () => {
    for (const file of ["sales_small.csv", "text_only.csv", "outlier_scores.csv"]) {
      const r = run(load(file));
      assert.equal(r.duplicateCount, 0, file);
      assert.deepEqual(r.examples, [], file);
    }
  });

  test("a row repeated three times counts two duplicates, both pointing at the first row", () => {
    const rows = [["a", "1"], ["b", "2"], ["a", "1"], ["a", "1"]];
    const r = run({ columns: [col(0, "X", "categorical"), col(1, "Y", "numeric")], rows });
    assert.equal(r.duplicateCount, 2);
    assert.equal(r.repeatedRowGroups, 1);
    assert.deepEqual(r.examples.map((e) => [e.rowNumber, e.duplicateOfRow]), [[3, 1], [4, 1]]);
  });

  test("comparison rule: trimmed text, all missing forms equal, case-sensitive, 5 equals '5'", () => {
    const columns = [col(0, "A", "categorical"), col(1, "B", "categorical")];
    assert.equal(run({ columns, rows: [["x", ""], ["x", "NA"], ["x", null], ["x", " N/A "]] }).duplicateCount, 3);
    assert.equal(run({ columns, rows: [["a", "1"], ["A", "1"]] }).duplicateCount, 0);
    assert.equal(run({ columns, rows: [[" a ", "1"], ["a", 1]] }).duplicateCount, 1);
  });

  test("values that only look alike are not merged: column boundaries matter", () => {
    const columns = [col(0, "A", "categorical"), col(1, "B", "categorical")];
    assert.equal(run({ columns, rows: [["ab", "c"], ["a", "bc"]] }).duplicateCount, 0);
  });

  test("examples are capped at 10, long cells are shortened, the count stays exact", () => {
    const rows = Array.from({ length: 15 }, () => ["x".repeat(100)]);
    const r = run({ columns: [col(0, "A", "categorical")], rows });
    assert.equal(r.duplicateCount, 14);
    assert.equal(r.examples.length, 10);
    assert.equal(r.examples[0].values[0].length, 61); // 60 characters plus an ellipsis
  });
});

describe("OutlierIqrStrategy", () => {
  const run = (context) => new OutlierIqrStrategy().analyze(context);

  test("outlier_scores.csv: Q1 53.5, Q3 57.5, IQR 4, fences 47.5 and 63.5, one outlier 140 (row 11)", () => {
    const r = run(load("outlier_scores.csv"));
    assert.equal(r.method, "IQR");
    assert.equal(r.multiplier, 1.5);
    assert.equal(r.columns.length, 1); // Employee (text) is not checked
    const s = r.columns[0];
    assert.equal(s.name, "Score");
    assert.equal(s.status, "analyzed");
    assert.equal(s.q1, 53.5);
    assert.equal(s.q3, 57.5);
    assert.equal(s.iqr, 4);
    assert.equal(s.lowerFence, 47.5);
    assert.equal(s.upperFence, 63.5);
    assert.equal(s.outlierCount, 1);
    assert.equal(s.highCount, 1);
    assert.equal(s.lowCount, 0);
    assert.deepEqual(s.examples, [{ rowNumber: 11, value: 140, side: "high" }]);
    assert.equal(r.totalOutliers, 1);
    assert.equal(r.columnsWithOutliers, 1);
  });

  test("sales_small.csv: Units and Revenue have fences but no outliers", () => {
    const r = run(load("sales_small.csv"));
    const units = r.columns.find((c) => c.name === "Units");
    assert.equal(units.lowerFence, 0.375); // 3.75 - 1.5 * 2.25
    assert.equal(units.upperFence, 9.375); // 6 + 1.5 * 2.25
    const revenue = r.columns.find((c) => c.name === "Revenue");
    assert.equal(revenue.lowerFence, -350); // 1900 - 1.5 * 1500 = 1900 - 2250
    assert.equal(revenue.upperFence, 5650); // 3400 + 1.5 * 1500
    assert.equal(r.totalOutliers, 0);
    assert.equal(r.analyzedCount, 2);
  });

  test("quality_issues.csv: missing cells are ignored; Age fences 14.25 and 52.25, Spend 12.5 and 232.5", () => {
    const r = run(load("quality_issues.csv"));
    const age = r.columns.find((c) => c.name === "Age");
    assert.equal(age.validCount, 7);
    assert.equal(age.lowerFence, 14.25);
    assert.equal(age.upperFence, 52.25);
    const spend = r.columns.find((c) => c.name === "Spend");
    assert.equal(spend.lowerFence, 12.5);
    assert.equal(spend.upperFence, 232.5);
    assert.equal(r.totalOutliers, 0);
  });

  test("constant_small.csv (3 values) is skipped: too few values", () => {
    const r = run(load("constant_small.csv"));
    assert.deepEqual(r.columns.map((c) => [c.name, c.status, c.reason]), [["Score", "skipped", "TOO_FEW_VALUES"]]);
    assert.equal(r.skippedCount, 1);
    assert.equal(r.analyzedCount, 0);
  });

  test("text_only.csv has no numeric columns: empty list, no error", () => {
    const r = run(load("text_only.csv"));
    assert.deepEqual(r.columns, []);
    assert.equal(r.totalOutliers, 0);
  });

  test("a constant column of 5+ values is skipped: no spread", () => {
    const rows = [[5], [5], [5], [5], [5]];
    const c = run({ columns: [col(0, "K", "numeric")], rows }).columns[0];
    assert.equal(c.status, "skipped");
    assert.equal(c.reason, "NO_SPREAD");
  });

  test("a low outlier is found; fences 46.5 and 56.5 (hand-calculated)", () => {
    const rows = [[1], [50], [51], [52], [53], [54]];
    const c = run({ columns: [col(0, "V", "numeric")], rows }).columns[0];
    assert.equal(c.q1, 50.25);
    assert.equal(c.q3, 52.75);
    assert.equal(c.lowerFence, 46.5);
    assert.equal(c.upperFence, 56.5);
    assert.equal(c.lowCount, 1);
    assert.deepEqual(c.examples, [{ rowNumber: 1, value: 1, side: "low" }]);
  });

  test("a value exactly ON a fence is not an outlier", () => {
    // 10,20,30,40,50: Q1 20, Q3 40, IQR 20, fences -10 and 70; 70 sits on the fence
    const rows = [[10], [20], [30], [40], [70]];
    const c = run({ columns: [col(0, "V", "numeric")], rows }).columns[0];
    assert.equal(c.q1, 20);
    assert.equal(c.q3, 40);
    assert.equal(c.upperFence, 70);
    assert.equal(c.outlierCount, 0);
  });

  test("identifier, categorical and date columns are never checked", () => {
    const columns = [col(0, "Order ID", "identifier"), col(1, "N", "numeric"), col(2, "D", "date")];
    const rows = [[1, 1, "2024-01-01"], [2, 2, "2024-01-02"], [3, 3, "2024-01-03"], [900, 4, "2024-01-04"]];
    const r = run({ columns, rows });
    assert.deepEqual(r.columns.map((c) => c.name), ["N"]);
  });

  test("examples are capped at 10, furthest first; the count stays exact", () => {
    // 40 core values 10..49 plus 12 values 1000..1011 (n = 52):
    // Q1 = 22.75 (position 12.75), Q3 = 48.25 (position 38.25), IQR 25.5, upper fence 86.5
    const rows = [...Array.from({ length: 40 }, (_, i) => [10 + i]), ...Array.from({ length: 12 }, (_, i) => [1000 + i])];
    const c = run({ columns: [col(0, "V", "numeric")], rows }).columns[0];
    assert.equal(c.q1, 22.75);
    assert.equal(c.q3, 48.25);
    assert.equal(c.upperFence, 86.5);
    assert.equal(c.outlierCount, 12);
    assert.equal(c.examples.length, 10);
    assert.equal(c.examples[0].value, 1011); // furthest first
    assert.equal(c.examples[0].rowNumber, 52);
  });

  test("results contain no NaN or Infinity", () => {
    const walk = (v) => {
      if (typeof v === "number") assert.ok(Number.isFinite(v), String(v));
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    for (const file of ["sales_small.csv", "quality_issues.csv", "outlier_scores.csv", "constant_small.csv", "text_only.csv"]) {
      const context = load(file);
      walk(new MissingValuesStrategy().analyze(context));
      walk(new DuplicateRowsStrategy().analyze(context));
      walk(new OutlierIqrStrategy().analyze(context));
    }
  });
});
