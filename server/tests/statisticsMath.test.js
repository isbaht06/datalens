import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  quantileSorted,
  sampleStdDev,
  summarizeNumbers,
} from "../src/services/analysis/statisticsMath.js";

// Expected values are hand-calculated (sample-data/TEST_NOTES.md), not copied from the code.
const close = (actual, expected, digits = 4) =>
  assert.ok(
    Math.abs(actual - expected) < 10 ** -digits,
    `${actual} is not close to ${expected}`,
  );

describe("statisticsMath", () => {
  test("quantile by linear interpolation (outlier_scores: Q1 53.5, median 55, Q3 57.5)", () => {
    const sorted = [50, 52, 53, 54, 55, 55, 56, 57, 58, 60, 140];
    assert.equal(quantileSorted(sorted, 0.25), 53.5);
    assert.equal(quantileSorted(sorted, 0.5), 55);
    assert.equal(quantileSorted(sorted, 0.75), 57.5);
  });

  test("summarizes Units from sales_small: sum 57, mean 4.75, median 4.5, sample SD 1.7645", () => {
    const s = summarizeNumbers([3, 5, 4, 6, 2, 7, 5, 3, 4, 6, 8, 4]);
    assert.equal(s.count, 12);
    assert.equal(s.sum, 57);
    assert.equal(s.min, 2);
    assert.equal(s.max, 8);
    assert.equal(s.mean, 4.75);
    assert.equal(s.median, 4.5);
    assert.equal(s.q1, 3.75); // position 2.75 between 3 and 4
    assert.equal(s.q3, 6); // position 8.25 between 6 and 6
    assert.equal(s.iqr, 2.25);
    close(s.stdDev, 1.7645);
  });

  test("summarizes Revenue from sales_small: mean 2758.33, median 2650, SD 1103.27", () => {
    const s = summarizeNumbers([2400, 2500, 1600, 3000, 1600, 2800, 4000, 1200, 2000, 4800, 4000, 3200]);
    assert.equal(s.sum, 33100);
    close(s.mean, 2758.3333);
    assert.equal(s.median, 2650);
    assert.equal(s.q1, 1900);
    assert.equal(s.q3, 3400);
    close(s.stdDev, 1103.27, 2);
  });

  test("one value: SD is null, not NaN; quartiles equal the value", () => {
    const s = summarizeNumbers([7]);
    assert.equal(s.stdDev, null);
    assert.equal(s.median, 7);
    assert.equal(s.q1, 7);
    assert.equal(s.iqr, 0);
  });

  test("constant values: SD is 0 and IQR is 0", () => {
    const s = summarizeNumbers([5, 5, 5]);
    assert.equal(s.stdDev, 0);
    assert.equal(s.iqr, 0);
  });

  test("an empty list gives null; the input array is not reordered", () => {
    assert.equal(summarizeNumbers([]), null);
    const input = [3, 1, 2];
    summarizeNumbers(input);
    assert.deepEqual(input, [3, 1, 2]);
    assert.equal(sampleStdDev([1], 1), null);
  });

  test("negative numbers and decimals", () => {
    const s = summarizeNumbers([-2, -1, 0, 1.5]);
    assert.equal(s.min, -2);
    assert.equal(s.max, 1.5);
    assert.equal(s.sum, -1.5);
    assert.equal(s.median, -0.5);
  });
});
