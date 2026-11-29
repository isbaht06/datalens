import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  formatDays,
  formatNumber,
  formatPercent,
  groupColumns,
  missingTotals,
} from "../src/features/analysis/analysisFormat.js";

describe("analysis formatting", () => {
  test("formatNumber rounds for display and never shows NaN", () => {
    assert.equal(formatNumber(1234.5678), "1,234.57");
    assert.equal(formatNumber(4.75), "4.75");
    assert.equal(formatNumber(0), "0");
    assert.equal(formatNumber(0.00412), "0.00412");
    assert.equal(formatNumber(-3), "-3");
    for (const bad of [null, undefined, NaN, Infinity, "5"]) assert.equal(formatNumber(bad), "—");
  });

  test("formatPercent and formatDays", () => {
    assert.equal(formatPercent(33.3333), "33.3%");
    assert.equal(formatPercent(0), "0%");
    assert.equal(formatPercent(null), "—");
    assert.equal(formatDays(98), "98 days");
    assert.equal(formatDays(1), "1 day");
    assert.equal(formatDays(0), "0 days");
    assert.equal(formatDays(undefined), "—");
  });

  test("groupColumns keeps file order and filters by details.kind", () => {
    const columns = [
      { name: "a", details: { kind: "numeric" } },
      { name: "b", details: { kind: "categorical" } },
      { name: "c", details: { kind: "numeric" } },
    ];
    assert.deepEqual(groupColumns(columns, "numeric").map((c) => c.name), ["a", "c"]);
    assert.deepEqual(groupColumns(columns, "date"), []);
  });

  test("missingTotals (quality_issues: 5 missing of 40 cells)", () => {
    const columns = [{ missingCount: 0 }, { missingCount: 1 }, { missingCount: 3 }, { missingCount: 1 }];
    assert.deepEqual(missingTotals(columns, 10), { missing: 5, cells: 40, percent: 12.5 });
    assert.deepEqual(missingTotals([], 0), { missing: 0, cells: 0, percent: 0 });
  });
});
