import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildColumnDetails, MAX_FILTER_VALUES } from "../src/services/explorer/columnDetails.js";
import { StatisticsStrategy } from "../src/services/analysis/strategies/StatisticsStrategy.js";
import { loadFixture, makeContext, assertJsonSafe } from "./helpers/loadFixture.js";

// Column details for the Data Explorer reuse StatisticsStrategy (Day 8).

describe("buildColumnDetails", () => {
  const quality = loadFixture("quality_issues.csv");
  const details = buildColumnDetails(quality);

  test("the numbers are exactly the Day 5 statistics (no second calculation)", () => {
    const direct = new StatisticsStrategy().analyze(quality);
    assert.deepEqual(
      details.columns.map(({ filterValues, ...rest }) => rest), // eslint-disable-line no-unused-vars
      direct.columns,
    );
    assert.equal(details.rowCount, 10);
    assertJsonSafe(details);
  });

  test("hand-counted: Age has 3 missing of 10, City has 1", () => {
    const [, city, age, spend] = details.columns;
    assert.equal(age.missingCount, 3);
    assert.equal(age.validCount, 7);
    assert.equal(city.missingCount, 1);
    assert.equal(spend.missingCount, 1);
  });

  test("categorical columns list their distinct values for the filter dropdown", () => {
    assert.deepEqual(details.columns[1].filterValues, ["Karachi", "Lahore", "Multan", "Quetta"]);
    assert.equal(details.columns[2].filterValues, null); // numeric: no dropdown
  });

  test("more than the limit of distinct values gives null (the filter uses contains)", () => {
    const rows = Array.from({ length: MAX_FILTER_VALUES + 1 }, (_, i) => [`v${i}`]);
    const many = buildColumnDetails(makeContext(["c"], ["categorical"], rows));
    assert.equal(many.columns[0].filterValues, null);
    const exact = buildColumnDetails(makeContext(["c"], ["categorical"], rows.slice(0, MAX_FILTER_VALUES)));
    assert.equal(exact.columns[0].filterValues.length, MAX_FILTER_VALUES);
  });

  test("values are trimmed and missing placeholders are left out", () => {
    const data = makeContext(["c"], ["categorical"], [[" b "], ["a"], ["NA"], [""], ["b"]]);
    assert.deepEqual(buildColumnDetails(data).columns[0].filterValues, ["a", "b"]);
  });
});
