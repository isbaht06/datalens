import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createToolbox } from "../src/services/ai/tools/index.js";
import {
  assertJsonSafe,
  loadFixture,
  makeContext,
} from "./helpers/loadFixture.js";

// Hand-calculated expectations for sales_small.csv (see sample-data/TEST_NOTES.md):
//   Revenue by Region: North 9800, South 10100, East 9600, West 3600 (total 33100)
//   Units: sum 57, mean 4.75, min 2, max 8. Region = North: 4 rows. Revenue 3000-4000: 4 rows.
//   February 2024 (dates 2024-02-02, 02-09, 02-16): 3 rows.
const toolbox = createToolbox();
const sales = loadFixture("sales_small.csv");
const run = (name, args, dataset = sales) => toolbox.run(name, args, dataset);

describe("AI tool name validation", () => {
  test("rejects unregistered JavaScript built-in names", () => {
    const invalidNames = [
      "constructor",
      "toString",
      "hasOwnProperty",
      "__proto__",
    ];

    for (const name of invalidNames) {
      const outcome = run(name, {});

      assert.equal(outcome.ok, false, `${name} must be rejected`);
      assert.match(outcome.error, /Unknown tool/);
    }
  });
});

describe("aggregate tool", () => {
  test("overall values equal the hand-calculated ones", () => {
    const cases = [
      ["sum", "Units", 57],
      ["mean", "Units", 4.75],
      ["min", "Units", 2],
      ["max", "Units", 8],
      ["median", "Revenue", 2650],
      ["sum", "Revenue", 33100],
    ];
    for (const [aggregation, measure, value] of cases) {
      const outcome = run("aggregate", { aggregation, measure });
      assert.equal(outcome.ok, true);
      assert.equal(outcome.result.value, value, `${aggregation} ${measure}`);
      assert.equal(outcome.result.usedRecords, 12);
    }
    assert.equal(run("aggregate", { aggregation: "count" }).result.value, 12);
  });

  test("grouped sums reuse the bar-chart strategy: highest first, counts included", () => {
    const { ok, result } = run("aggregate", {
      aggregation: "sum",
      measure: "Revenue",
      groupBy: "Region",
    });
    assert.equal(ok, true);
    assert.deepEqual(result.groups, [
      { label: "South", value: 10100, count: 3 },
      { label: "North", value: 9800, count: 4 },
      { label: "East", value: 9600, count: 3 },
      { label: "West", value: 3600, count: 2 },
    ]);
    assert.equal(result.groupCount, 4);
    assert.equal(result.omittedGroups, 0);
  });

  test("count per group and the top limit (omitted groups are reported)", () => {
    const counted = run("aggregate", {
      aggregation: "count",
      groupBy: "Region",
    }).result;
    assert.deepEqual(
      counted.groups.map((g) => [g.label, g.value]),
      [
        ["North", 4],
        ["East", 3],
        ["South", 3],
        ["West", 2],
      ],
    );
    const top = run("aggregate", {
      aggregation: "sum",
      measure: "Revenue",
      groupBy: "Region",
      top: 2,
    }).result;
    assert.equal(top.groups.length, 2);
    assert.equal(top.omittedGroups, 2);
  });

  test("column names are found case-insensitively; missing cells are skipped and counted", () => {
    const data = makeContext(
      ["Name", "Score"],
      ["categorical", "numeric"],
      [
        ["a", "10"],
        ["b", ""],
        ["c", "NA"],
        ["d", "20"],
      ],
    );
    const { result } = run(
      "aggregate",
      { aggregation: "mean", measure: "score" },
      data,
    );
    assert.equal(result.value, 15);
    assert.equal(result.usedRecords, 2);
    assert.equal(result.skippedMissing, 2);
  });

  test("mistakes come back as messages for Gemini, never as exceptions", () => {
    const bad = [
      [{ aggregation: "average", measure: "Units" }, /must be one of/],
      [{ aggregation: "sum" }, /needs a numeric/],
      [{ aggregation: "count", measure: "Units" }, /does not use a measure/],
      [{ aggregation: "sum", measure: "Region" }, /not a numeric column/],
      [
        { aggregation: "sum", measure: "Nope" },
        /no measure column named "Nope"/,
      ],
      [
        { aggregation: "sum", measure: "Units", groupBy: "Units" },
        /category|group/i,
      ],
    ];
    for (const [args, pattern] of bad) {
      const outcome = run("aggregate", args);
      assert.equal(outcome.ok, false, JSON.stringify(args));
      assert.match(outcome.error, pattern);
    }
    assert.equal(run("nope", {}).ok, false);
  });

  test("an identifier column is never a measure", () => {
    const data = makeContext(
      ["Phone", "Qty"],
      ["identifier", "numeric"],
      [
        ["0300", "1"],
        ["0301", "2"],
      ],
    );
    assert.equal(
      run("aggregate", { aggregation: "sum", measure: "Phone" }, data).ok,
      false,
    );
  });

  test("results are JSON-safe", () => {
    assertJsonSafe(
      run("aggregate", {
        aggregation: "mean",
        measure: "Units",
        groupBy: "Product",
      }).result,
    );
  });
});

describe("count_rows tool", () => {
  test("counts equal the hand-calculated ones and use original row numbers", () => {
    const north = run("count_rows", {
      filters: [{ column: "Region", op: "equals", value: "North" }],
    }).result;
    assert.equal(north.matchingRows, 4);
    assert.equal(north.totalRows, 12);
    assert.deepEqual(north.firstMatchingRowNumbers, [1, 4, 8, 12]);
    assert.equal(
      run("count_rows", {
        filters: [{ column: "Revenue", op: "between", min: 3000, max: 4000 }],
      }).result.matchingRows,
      4,
    );
    assert.equal(
      run("count_rows", {
        filters: [
          {
            column: "Date",
            op: "between",
            from: "2024-02-01",
            to: "2024-02-29",
          },
        ],
      }).result.matchingRows,
      3,
    );
  });

  test("filters combine with AND; search and no conditions work; empty fields are ignored", () => {
    const both = run("count_rows", {
      filters: [
        { column: "Region", op: "equals", value: "North", min: null },
        { column: "Units", op: "between", min: 4 },
      ],
    }).result;
    assert.equal(both.matchingRows, 2); // North with Units >= 4: rows 8 (3) no, 12 (4) yes, 1 (3) no, 4 (6) yes
    assert.equal(
      run("count_rows", { search: "laptop" }).result.matchingRows,
      5,
    );
    assert.equal(
      run("count_rows", { search: "laptop", searchColumn: "Region" }).result
        .matchingRows,
      0,
    );
    assert.equal(run("count_rows", {}).result.matchingRows, 12);
  });

  test("missing cells and true/false words", () => {
    const quality = loadFixture("quality_issues.csv");
    assert.equal(
      run(
        "count_rows",
        { filters: [{ column: "Age", op: "missing" }] },
        quality,
      ).result.matchingRows,
      3,
    );
    assert.equal(
      run("count_rows", { hasMissing: true }, quality).result.matchingRows,
      5,
    );
    const flags = makeContext(
      ["Flag"],
      ["boolean"],
      [["true"], ["false"], ["TRUE"], [""]],
    );
    assert.equal(
      run(
        "count_rows",
        { filters: [{ column: "Flag", op: "equals", value: "true" }] },
        flags,
      ).result.matchingRows,
      2,
    );
  });

  test("an operator that does not suit the column type is a message, not a crash", () => {
    const outcome = run("count_rows", {
      filters: [{ column: "Units", op: "contains", value: "5" }],
    });
    assert.equal(outcome.ok, false);
    assert.match(outcome.error, /numeric/);
    assert.equal(
      run("count_rows", { filters: [{ column: "Nope", op: "missing" }] }).ok,
      false,
    );
    assert.equal(run("count_rows", { filters: "x" }).ok, false);
    assert.equal(
      run("count_rows", {
        filters: [{ column: "Units", op: "between", min: 9, max: 1 }],
      }).ok,
      false,
    );
  });
});
