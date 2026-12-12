import test from "node:test";
import assert from "node:assert/strict";
import { runAggregate } from "../src/services/ai/tools/aggregateTool.js";
import { parseExplorerQuery } from "../src/services/explorer/explorerQuery.js";

const dataset = {
  columns: [
    { name: "Revenue", index: 0, type: "numeric" },
    { name: "Region", index: 1, type: "categorical" },
  ],
  rows: [[10, "East"], [20, "West"], [null, "East"]],
};

test("Phase C: scalar aggregate retains missing-value counts", () => {
  assert.deepEqual(runAggregate({ aggregation: "sum", measure: "Revenue" }, dataset, {}), {
    aggregation: "sum", measure: "Revenue", groupBy: null, value: 30,
    usedRecords: 2, skippedMissing: 1,
  });
  assert.deepEqual(runAggregate({ aggregation: "count" }, dataset, {}), {
    aggregation: "count", measure: null, groupBy: null, value: 3,
    usedRecords: 3, skippedMissing: 0,
  });
});

test("Phase C: grouped aggregate forwards the original chart request and result", () => {
  let received;
  const chartBuilder = {
    build(spec, data) {
      received = { spec, data };
      return {
        aggregation: "sum", data: [{ label: "East", value: 10, count: 1 }],
        meta: { groupCount: 1, omittedGroups: 0, usedRecords: 1, skippedMissing: 2 },
      };
    },
  };
  const result = runAggregate(
    { aggregation: "sum", measure: "Revenue", groupBy: "Region", top: 2 },
    dataset, { chartBuilder },
  );
  assert.deepEqual(received.spec, {
    type: "bar", x: 1, y: 0, aggregation: "sum", bins: null,
    granularity: null, limit: 2,
  });
  assert.deepEqual(received.data, dataset);
  assert.deepEqual(result, {
    aggregation: "sum", measure: "Revenue", groupBy: "Region",
    groups: [{ label: "East", value: 10, count: 1 }], groupCount: 1,
    omittedGroups: 0, usedRecords: 1, skippedMissing: 2,
  });
});

test("Phase C: between filters preserve numeric and date normalization", () => {
  const numeric = parseExplorerQuery({ filters: JSON.stringify([{ column: 0, op: "between", min: 1, max: 10 }]) });
  assert.deepEqual(numeric.filters, [{ column: 0, op: "between", min: 1, max: 10 }]);
  const date = parseExplorerQuery({ filters: JSON.stringify([{ column: 0, op: "between", from: "2024-01-01", to: "2024-01-01" }]) });
  assert.equal(date.filters[0].to - date.filters[0].from, 86400000 - 1);
  assert.throws(() => parseExplorerQuery({ filters: JSON.stringify([{ column: 0, op: "between", min: 1, to: "2024-01-01" }]) }), /min\/max OR from\/to/);
});
