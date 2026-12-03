import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  MIN_PAIRS,
  correlationStrength,
  describeTrend,
  linearRegression,
  pearson,
} from "../src/services/analysis/patternMath.js";

const close = (a, b, digits = 9) => assert.ok(Math.abs(a - b) < 10 ** -digits, `${a} is not close to ${b}`);

describe("pearson", () => {
  test("perfect positive and negative relationships give +1 and -1", () => {
    const up = pearson([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
    const down = pearson([1, 2, 3, 4, 5], [10, 8, 6, 4, 2]);
    assert.equal(up.status, "ok");
    close(up.r, 1);
    close(down.r, -1);
  });

  test("matches an independent calculation (Python): sales Units vs Revenue r = 0.6946242048812822", () => {
    const units = [3, 5, 4, 6, 2, 7, 5, 3, 4, 6, 8, 4];
    const revenue = [2400, 2500, 1600, 3000, 1600, 2800, 4000, 1200, 2000, 4800, 4000, 3200];
    const result = pearson(units, revenue);
    assert.equal(result.status, "ok");
    close(result.r, 0.6946242048812822);
  });

  test("fewer than 5 complete pairs is skipped, exactly 5 is calculated", () => {
    assert.equal(MIN_PAIRS, 5);
    assert.deepEqual(pearson([1, 2, 3, 4], [1, 2, 3, 5]), { status: "skipped", reason: "TOO_FEW_PAIRS" });
    assert.equal(pearson([1, 2, 3, 4, 5], [1, 3, 2, 5, 4]).status, "ok");
  });

  test("a constant column has no variance, even for decimals whose mean rounds differently", () => {
    assert.deepEqual(pearson([7, 7, 7, 7, 7], [1, 2, 3, 4, 5]), { status: "skipped", reason: "NO_VARIANCE" });
    assert.deepEqual(pearson([1, 2, 3, 4, 5], [0.1, 0.1, 0.1, 0.1, 0.1]), { status: "skipped", reason: "NO_VARIANCE" });
  });

  test("numbers too large to calculate are skipped, never NaN or Infinity", () => {
    const huge = [1e200, 2e200, 3e200, 4e200, 5e200];
    assert.deepEqual(pearson(huge, [1, 2, 3, 4, 5]), { status: "skipped", reason: "NON_FINITE" });
  });

  test("r stays inside [-1, 1] and lists of different length are a programming error", () => {
    const { r } = pearson([0.1, 0.2, 0.3, 0.4, 0.5], [0.3, 0.6, 0.9, 1.2, 1.5]);
    assert.ok(r <= 1 && r >= -1);
    assert.throws(() => pearson([1, 2], [1]), /same length/);
  });
});

describe("correlationStrength", () => {
  test("thresholds are < 0.2, < 0.4, < 0.6, < 0.8 and above, on the absolute value", () => {
    assert.equal(correlationStrength(0.19), "negligible");
    assert.equal(correlationStrength(-0.2), "weak");
    assert.equal(correlationStrength(0.39), "weak");
    assert.equal(correlationStrength(0.4), "moderate");
    assert.equal(correlationStrength(-0.6), "strong");
    assert.equal(correlationStrength(0.79), "strong");
    assert.equal(correlationStrength(-0.8), "very strong");
    assert.equal(correlationStrength(1), "very strong");
  });
});

describe("linearRegression", () => {
  test("recovers slope, intercept and R2 of an exact line", () => {
    const fit = linearRegression([0, 1, 2, 3], [1, 3, 5, 7]);
    close(fit.slope, 2);
    close(fit.intercept, 1);
    close(fit.r2, 1);
  });
  test("needs 2 points and a varying x; R2 is null for a constant y", () => {
    assert.equal(linearRegression([1], [1]), null);
    assert.equal(linearRegression([2, 2, 2], [1, 2, 3]), null);
    assert.equal(linearRegression([0, 1, 2], [4, 4, 4]).r2, null);
  });
});

describe("describeTrend", () => {
  test("rising: Visits monthly means with a missing March (hand/Python values)", () => {
    const t = describeTrend([0, 1, 3, 4, 5], [110, 140, 180, 220, 260]);
    assert.equal(t.direction, "rising");
    close(t.slope, 28.72093023255814);
    close(t.r2, 0.9798438905306437);
    assert.equal(t.firstValue, 110);
    assert.equal(t.lastValue, 260);
    assert.equal(t.change, 150);
    close(t.changePercent, 136.36363636363635);
  });

  test("a missing period widens the gap: real positions give a different slope than 0,1,2,3,4", () => {
    const withGap = describeTrend([0, 1, 3, 4, 5], [110, 140, 180, 220, 260]);
    const consecutive = describeTrend([0, 1, 2, 3, 4], [110, 140, 180, 220, 260]);
    close(consecutive.slope, 38);
    assert.notEqual(withGap.slope, consecutive.slope);
  });

  test("falling is the mirror image", () => {
    assert.equal(describeTrend([0, 1, 2, 3], [40, 30, 20, 10]).direction, "falling");
  });

  test("near-zero slope is flat even when R2 is 1 (R2 alone is not enough)", () => {
    const t = describeTrend([0, 1, 2, 3, 4], [1000, 1001, 1002, 1003, 1004]);
    close(t.r2, 1);
    assert.equal(t.direction, "flat");
    assert.ok(t.relativeChange < 0.05);
  });

  test("identical values are flat with no R2", () => {
    const t = describeTrend([0, 1, 2, 3], [5, 5, 5, 5]);
    assert.equal(t.direction, "flat");
    assert.equal(t.r2, null);
    assert.equal(t.slope, 0);
  });

  test("large movement without a straight line is unclear", () => {
    const t = describeTrend([0, 1, 2, 3, 4], [10, 90, 20, 80, 50]);
    assert.equal(t.direction, "unclear");
    assert.ok(t.r2 < 0.5);
  });

  test("changePercent is null when the first value is 0 (no division by zero)", () => {
    assert.equal(describeTrend([0, 1, 2, 3], [0, 10, 20, 30]).changePercent, null);
  });
});
