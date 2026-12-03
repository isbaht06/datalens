import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  aggregationsFor, buildChartParams, changeType, changeX, changeY, chartableColumns, defaultSelection,
  firstSupportedType, optionsFor, requestKey, unsupportedReason, validateSelection,
} from "../src/features/charts/chartRules.js";

// Columns of sales_small.csv as the Analysis page receives them (index, name, type).
const SALES = [
  { index: 0, name: "Date", type: "date" },
  { index: 1, name: "Region", type: "categorical" },
  { index: 2, name: "Product", type: "categorical" },
  { index: 3, name: "Units", type: "numeric" },
  { index: 4, name: "Revenue", type: "numeric" },
];
const TEXT_ONLY = [{ index: 0, name: "Name", type: "categorical" }, { index: 1, name: "Note", type: "categorical" }];
const WITH_ID = [{ index: 0, name: "id", type: "identifier" }, { index: 1, name: "Empty", type: null }, ...SALES.map((c) => ({ ...c, index: c.index + 2 }))];

describe("which columns a chart can use", () => {
  test("identifiers and all-missing columns are never offered", () => {
    assert.deepEqual(chartableColumns(WITH_ID).map((c) => c.name), ["Date", "Region", "Product", "Units", "Revenue"]);
  });

  test("each chart type accepts only the column types the server accepts", () => {
    const names = (type) => optionsFor(type, SALES).xOptions.map((c) => c.name);
    assert.deepEqual(names("bar"), ["Region", "Product"]);
    assert.deepEqual(names("pie"), ["Region", "Product"]);
    assert.deepEqual(names("line"), ["Date"]);
    assert.deepEqual(names("histogram"), ["Units", "Revenue"]);
    assert.deepEqual(names("scatter"), ["Units", "Revenue"]);
    assert.deepEqual(optionsFor("histogram", SALES).yOptions, []);
    assert.equal(optionsFor("scatter", SALES).yMode, "required");
    assert.equal(optionsFor("bar", SALES).yMode, "optional");
  });

  test("unsupported types explain why (text-only data, no date, one numeric column)", () => {
    assert.equal(unsupportedReason("bar", SALES), null);
    assert.match(unsupportedReason("histogram", TEXT_ONLY), /numeric column/);
    assert.match(unsupportedReason("line", TEXT_ONLY), /date column/);
    assert.match(unsupportedReason("scatter", TEXT_ONLY), /two numeric columns/);
    assert.match(unsupportedReason("scatter", [...TEXT_ONLY, { index: 2, name: "N", type: "numeric" }]), /only one/);
    assert.equal(unsupportedReason("bar", [{ index: 0, name: "N", type: "numeric" }]) !== null, true);
  });

  test("aggregations depend on whether a Y column is chosen", () => {
    assert.deepEqual(aggregationsFor("bar", false), ["count"]);
    assert.deepEqual(aggregationsFor("bar", true), ["sum", "mean", "median", "min", "max"]);
    assert.deepEqual(aggregationsFor("line", true), ["sum", "mean", "median", "min", "max"]);
    assert.deepEqual(aggregationsFor("pie", true), ["sum"]); // shares of a total must add up
    assert.deepEqual(aggregationsFor("histogram", false), []);
    assert.deepEqual(aggregationsFor("scatter", true), []);
  });
});

describe("selections", () => {
  test("every supported type has a valid default selection", () => {
    for (const type of ["bar", "line", "pie", "histogram", "scatter"]) {
      const selection = defaultSelection(type, SALES);
      assert.deepEqual(validateSelection(selection, SALES), [], type);
    }
    assert.equal(defaultSelection("line", TEXT_ONLY), null);
    assert.equal(firstSupportedType(SALES), "bar");
    assert.equal(firstSupportedType([{ index: 0, name: "d", type: "date" }]), "line");
    assert.equal(firstSupportedType([{ index: 0, name: "id", type: "identifier" }]), null);
  });

  test("scatter starts with two different numeric columns", () => {
    const s = defaultSelection("scatter", SALES);
    assert.deepEqual([s.x, s.y], [3, 4]);
  });

  test("changing the type keeps columns that are still valid and repairs the rest", () => {
    const bar = { ...defaultSelection("bar", SALES), y: 4, aggregation: "mean" };
    const scatter = changeType(bar, "scatter", SALES);
    assert.deepEqual([scatter.x, scatter.y], [3, 4]); // x switched to a numeric column, y kept
    const back = changeType({ ...scatter, x: 4, y: 3 }, "bar", SALES);
    assert.deepEqual([back.x, back.y, back.aggregation], [1, 3, "sum"]); // aggregation repaired for a Y column
    assert.equal(changeType(bar, "line", TEXT_ONLY), null);
  });

  test("switching to scatter with a kept X never leaves X and Y equal (found in the browser test)", () => {
    const histogram = { ...defaultSelection("histogram", SALES), x: 4 }; // Revenue
    const scatter = changeType(histogram, "scatter", SALES);
    assert.deepEqual([scatter.x, scatter.y], [4, 3]);
    assert.deepEqual(validateSelection(scatter, SALES), []);
    const fromBar = changeType({ ...defaultSelection("bar", SALES), y: 3 }, "scatter", SALES);
    assert.notEqual(fromBar.x, fromBar.y);
  });

  test("choosing a Y column or removing it repairs the aggregation", () => {
    const bar = defaultSelection("bar", SALES);
    assert.equal(bar.aggregation, "count");
    const withY = changeY(bar, 4);
    assert.equal(withY.aggregation, "count" === withY.aggregation ? "sum" : withY.aggregation);
    assert.equal(withY.aggregation, "sum");
    assert.equal(changeY({ ...withY, aggregation: "mean" }, 3).aggregation, "mean");
    assert.equal(changeY({ ...withY, aggregation: "mean" }, null).aggregation, "count");
    const pie = changeY(defaultSelection("pie", SALES), 4);
    assert.equal(pie.aggregation, "sum");
  });

  test("scatter keeps X and Y different when X changes", () => {
    const s = defaultSelection("scatter", SALES); // x 3, y 4
    const next = changeX(s, 4, SALES);
    assert.deepEqual([next.x, next.y], [4, 3]);
  });
});

describe("validateSelection", () => {
  const ok = (selection) => validateSelection(selection, SALES);
  test("reports problems as sentences", () => {
    assert.match(ok({ ...defaultSelection("scatter", SALES), y: null })[0], /numeric Y column/);
    assert.match(ok({ ...defaultSelection("scatter", SALES), y: 3 }).join(" "), /different columns/);
    assert.match(ok({ ...defaultSelection("bar", SALES), x: 3 })[0], /valid X column/);
    assert.match(ok({ ...defaultSelection("bar", SALES), y: 1 })[0], /must be numeric/);
    assert.match(ok({ ...defaultSelection("histogram", SALES), y: 4 })[0], /one column only/);
    assert.match(ok({ ...defaultSelection("bar", SALES), y: 4, aggregation: "count" })[0], /aggregation/);
    assert.match(ok({ ...defaultSelection("pie", SALES), y: 4, aggregation: "mean" })[0], /aggregation/);
    assert.match(ok({ ...defaultSelection("bar", SALES), limit: 99 })[0], /between 1 and 25 bars/);
    assert.match(ok({ ...defaultSelection("pie", SALES), limit: 1 })[0], /between 2 and 12 slices/);
    assert.match(ok({ ...defaultSelection("histogram", SALES), bins: 3 })[0], /between 5 and 30 bins/);
    assert.deepEqual(validateSelection(null, SALES), ["Choose a chart type."]);
  });
});

describe("request parameters", () => {
  test("only parameters that apply to the chart type are sent", () => {
    assert.deepEqual(buildChartParams(defaultSelection("bar", SALES)), { type: "bar", x: 1, agg: "count", limit: 10 });
    assert.deepEqual(buildChartParams({ ...defaultSelection("bar", SALES), y: 4, aggregation: "mean", limit: 5 }), { type: "bar", x: 1, y: 4, agg: "mean", limit: 5 });
    assert.deepEqual(buildChartParams(defaultSelection("line", SALES)), { type: "line", x: 0, agg: "count", granularity: "auto" });
    assert.deepEqual(buildChartParams(defaultSelection("histogram", SALES)), { type: "histogram", x: 3 });
    assert.deepEqual(buildChartParams({ ...defaultSelection("histogram", SALES), bins: 10 }), { type: "histogram", x: 3, bins: 10 });
    assert.deepEqual(buildChartParams(defaultSelection("scatter", SALES)), { type: "scatter", x: 3, y: 4 });
    assert.deepEqual(buildChartParams(defaultSelection("pie", SALES)), { type: "pie", x: 1, agg: "count", limit: 8 });
  });

  test("the request key is the same for the same request and different otherwise", () => {
    const a = buildChartParams(defaultSelection("bar", SALES));
    assert.equal(requestKey(a), requestKey({ limit: 10, agg: "count", x: 1, type: "bar" }));
    assert.notEqual(requestKey(a), requestKey({ ...a, x: 2 }));
  });
});
