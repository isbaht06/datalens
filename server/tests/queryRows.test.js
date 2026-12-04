import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { queryRows, describeRequest } from "../src/services/explorer/queryRows.js";
import { EMPTY_REQUEST, parseExplorerQuery } from "../src/services/explorer/explorerQuery.js";
import { INVALID_EXPLORER_QUERY } from "../src/utils/explorerErrors.js";
import { loadFixture, makeContext, assertJsonSafe } from "./helpers/loadFixture.js";

// Search, filter, sort and paging over the FULL row list (Day 8). Expected values for
// quality_issues.csv and sales_small.csv were counted by hand (see sample-data/TEST_NOTES.md).

const ALL = { page: 1, limit: 200 };
const filterQuery = (list, extra = {}) =>
  parseExplorerQuery({ filters: JSON.stringify(list), ...extra });
const run = (dataset, query, paging = ALL) => queryRows(dataset, parseExplorerQuery(query), paging);
const numbers = (result) => result.items.map((item) => item.rowNumber);

const quality = loadFixture("quality_issues.csv"); // Customer, City, Age, Spend (10 rows)
const sales = loadFixture("sales_small.csv"); // Date, Region, Product, Units, Revenue (12 rows)

describe("queryRows: no request", () => {
  test("returns every row in file order with original numbers and missing indexes", () => {
    const result = queryRows(quality, EMPTY_REQUEST, ALL);
    assert.equal(result.totalMatching, 10);
    assert.deepEqual(numbers(result), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(result.items[1].values, ["Bilal", "Karachi", "", "95"]);
    assert.deepEqual(result.items[1].missing, [2]); // Age is blank on row 2
    assert.deepEqual(result.items[2].missing, [1]); // City is blank on row 3
    assert.deepEqual(result.items[0].missing, []);
    assertJsonSafe(result);
  });
});

describe("queryRows: search (whole dataset, case-insensitive)", () => {
  test("finds rows on any page, not only the first", () => {
    const first = run(quality, { search: "lahore" }, { page: 1, limit: 2 });
    assert.equal(first.totalMatching, 4);
    assert.deepEqual(numbers(first), [1, 4]);
    const second = run(quality, { search: "LAHORE" }, { page: 2, limit: 2 });
    assert.deepEqual(numbers(second), [5, 9]);
  });

  test("searchColumn limits the search to one column", () => {
    assert.deepEqual(numbers(run(quality, { search: "ayesha", searchColumn: "0" })), [1, 5]);
    // Customers containing "bil": rows 2 and 8 only.
    assert.deepEqual(numbers(run(quality, { search: "bil", searchColumn: "0" })), [2, 8]);
    // "bil" never appears in City.
    assert.equal(run(quality, { search: "bil", searchColumn: "1" }).totalMatching, 0);
  });

  test("matches numbers by their text and never matches blank cells", () => {
    assert.deepEqual(numbers(run(quality, { search: "120" })), [1, 5]);
    assert.equal(run(quality, { search: "zzz" }).totalMatching, 0);
  });

  test("placeholder text such as NA is searchable (it is what the user sees)", () => {
    const data = makeContext(["a", "b"], ["categorical", "numeric"], [["x", "NA"], ["y", "5"]]);
    assert.deepEqual(numbers(run(data, { search: "na" })), [1]);
  });

  test("XLSX-style native numbers and booleans are searched by their text", () => {
    const data = makeContext(["n", "ok"], ["numeric", "boolean"], [[1000, true], [20, false]]);
    assert.deepEqual(numbers(run(data, { search: "1000" })), [1]);
    assert.deepEqual(numbers(run(data, { search: "true" })), [1]);
  });
});

describe("queryRows: filters", () => {
  test("numeric between is inclusive and skips missing cells", () => {
    const between = (min, max) =>
      queryRows(quality, filterQuery([{ column: 2, op: "between", min, max }]), ALL);
    assert.deepEqual(numbers(between(30, 50)), [3, 4, 9]);
    assert.deepEqual(numbers(between(40, undefined)), [4, 6]);
    assert.deepEqual(numbers(between(undefined, 28)), [1, 5]); // 28 is included
    assert.deepEqual(numbers(between(28, 28)), [1, 5]);
  });

  test("missing and present use the shared missing rule", () => {
    assert.deepEqual(numbers(queryRows(quality, filterQuery([{ column: 2, op: "missing" }]), ALL)), [2, 7, 8]);
    assert.equal(queryRows(quality, filterQuery([{ column: 2, op: "present" }]), ALL).totalMatching, 7);
    const data = makeContext(["a"], ["categorical"], [["NA"], ["N/A"], ["null"], ["NaN"], ["ok"], [" "]]);
    assert.deepEqual(numbers(queryRows(data, filterQuery([{ column: 0, op: "missing" }]), ALL)), [1, 2, 3, 4, 6]);
  });

  test("categorical equals is exact and case-sensitive; contains ignores case", () => {
    assert.deepEqual(numbers(queryRows(quality, filterQuery([{ column: 1, op: "equals", value: "Lahore" }]), ALL)), [1, 4, 5, 9]);
    assert.equal(queryRows(quality, filterQuery([{ column: 1, op: "equals", value: "lahore" }]), ALL).totalMatching, 0);
    assert.deepEqual(numbers(queryRows(quality, filterQuery([{ column: 1, op: "contains", value: "KARA" }]), ALL)), [2, 7, 8]);
  });

  test("date between uses whole days in UTC", () => {
    const inFebruary = filterQuery([{ column: 0, op: "between", from: "2024-02-01", to: "2024-02-29" }]);
    assert.deepEqual(numbers(queryRows(sales, inFebruary, ALL)), [4, 5, 6]);
    const upTo = filterQuery([{ column: 0, op: "between", to: "2024-01-19" }]); // end day included
    assert.deepEqual(numbers(queryRows(sales, upTo, ALL)), [1, 2, 3]);
  });

  test("boolean equals works with native booleans and true/false text", () => {
    const data = makeContext(["ok"], ["boolean"], [[true], ["false"], ["TRUE"], [""], [false]]);
    assert.deepEqual(numbers(queryRows(data, filterQuery([{ column: 0, op: "equals", value: true }]), ALL)), [1, 3]);
    assert.deepEqual(numbers(queryRows(data, filterQuery([{ column: 0, op: "equals", value: false }]), ALL)), [2, 5]);
  });

  test("filters combine with AND, together with search and hasMissing", () => {
    const query = filterQuery([
      { column: 1, op: "equals", value: "Lahore" },
      { column: 3, op: "between", min: 100, max: 200 },
    ]);
    assert.deepEqual(numbers(queryRows(quality, query, ALL)), [1, 5, 9]);
    assert.deepEqual(numbers(run(quality, { hasMissing: "true" })), [2, 3, 4, 7, 8]);
    const combined = filterQuery([{ column: 1, op: "equals", value: "Karachi" }], { hasMissing: "true", search: "bilal" });
    assert.deepEqual(numbers(queryRows(quality, combined, ALL)), [2, 8]);
  });

  test("a filter that does not suit the column type is INVALID_EXPLORER_QUERY", () => {
    const wrong = (list, pattern) =>
      assert.throws(
        () => queryRows(quality, filterQuery(list), ALL),
        (error) => error.statusCode === 400 && error.code === INVALID_EXPLORER_QUERY && pattern.test(error.message),
      );
    wrong([{ column: 2, op: "contains", value: "2" }], /numeric column/); // numbers: between only
    wrong([{ column: 1, op: "between", min: 1 }], /categorical column/);
    wrong([{ column: 2, op: "between", from: "2024-01-01" }], /min and max/);
    wrong([{ column: 9, op: "missing" }], /does not exist/);
    assert.throws(() => queryRows(sales, filterQuery([{ column: 0, op: "between", min: 1 }]), ALL), /from and to/);
    assert.throws(() => queryRows(quality, filterQuery([{ column: 1, op: "equals", value: true }]), ALL), /text value/);
    const flags = makeContext(["ok"], ["boolean"], [[true]]);
    assert.throws(() => queryRows(flags, filterQuery([{ column: 0, op: "equals", value: "yes" }]), ALL), /true or false/);
  });

  test("an all-missing column (type null) accepts only missing and present", () => {
    const data = makeContext(["empty"], [null], [[""], ["NA"]]);
    assert.equal(queryRows(data, filterQuery([{ column: 0, op: "missing" }]), ALL).totalMatching, 2);
    assert.throws(() => queryRows(data, filterQuery([{ column: 0, op: "equals", value: "x" }]), ALL), /empty column/);
  });

  test("identifier columns are filtered as text, never as numbers", () => {
    const data = makeContext(["zip"], ["identifier"], [["00123"], ["45600"], ["00999"]]);
    assert.deepEqual(numbers(queryRows(data, filterQuery([{ column: 0, op: "contains", value: "00" }]), ALL)), [1, 2, 3]);
    assert.deepEqual(numbers(queryRows(data, filterQuery([{ column: 0, op: "equals", value: "00123" }]), ALL)), [1]);
    assert.throws(() => queryRows(data, filterQuery([{ column: 0, op: "between", min: 1 }]), ALL), /identifier column/);
  });
});

describe("queryRows: sorting", () => {
  const sorted = (dataset, sortBy, sortDir) => numbers(run(dataset, { sortBy: String(sortBy), sortDir }));

  test("numeric: ascending and descending, missing last in both, ties by row number", () => {
    assert.deepEqual(sorted(quality, 2, "asc"), [1, 5, 10, 9, 3, 4, 6, 2, 7, 8]);
    assert.deepEqual(sorted(quality, 2, "desc"), [6, 4, 3, 9, 10, 1, 5, 2, 7, 8]);
    assert.deepEqual(sorted(quality, 3, "desc"), [3, 9, 7, 1, 5, 2, 8, 6, 10, 4]);
    assert.deepEqual(sorted(quality, 3, "asc"), [10, 6, 2, 8, 1, 5, 7, 9, 3, 4]);
  });

  test("numbers sort as numbers, not as text (9 before 10)", () => {
    const data = makeContext(["n"], ["numeric"], [["10"], ["9"], ["100"]]);
    assert.deepEqual(sorted(data, 0, "asc"), [2, 1, 3]);
  });

  test("text: case-insensitive, then code-point order; missing last", () => {
    assert.deepEqual(sorted(quality, 1, "asc"), [2, 7, 8, 1, 4, 5, 9, 10, 6, 3]);
    const data = makeContext(["t"], ["categorical"], [["b"], ["B"], ["a"], ["A"], [""]]);
    assert.deepEqual(sorted(data, 0, "asc"), [4, 3, 2, 1, 5]); // A a B b (code point breaks the tie)
    assert.deepEqual(sorted(data, 0, "desc"), [1, 2, 3, 4, 5]);
  });

  test("dates sort by time, booleans false before true", () => {
    assert.deepEqual(sorted(sales, 0, "desc"), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    const flags = makeContext(["ok"], ["boolean"], [[true], [false], [""], ["true"]]);
    assert.deepEqual(sorted(flags, 0, "asc"), [2, 1, 4, 3]);
  });

  test("a sort on a missing column is rejected", () => {
    assert.throws(() => run(quality, { sortBy: "9" }), /does not exist/);
  });
});

describe("queryRows: paging after filter and sort", () => {
  test("pages are cut AFTER filtering and sorting, with original row numbers", () => {
    const query = filterQuery([{ column: 1, op: "equals", value: "Lahore" }], { sortBy: "3", sortDir: "desc" });
    const first = queryRows(quality, query, { page: 1, limit: 2 });
    assert.equal(first.totalMatching, 4);
    assert.deepEqual(numbers(first), [9, 1]); // 175, 120 (row 4 has no Spend: last)
    const second = queryRows(quality, query, { page: 2, limit: 2 });
    assert.deepEqual(numbers(second), [5, 4]);
    assert.deepEqual(second.items[0].values, ["Ayesha", "Lahore", "28", "120"]);
  });

  test("a page past the end is empty but keeps the matching total", () => {
    const result = run(quality, { search: "lahore" }, { page: 9, limit: 2 });
    assert.deepEqual(result.items, []);
    assert.equal(result.totalMatching, 4);
  });

  test("sales: revenue descending", () => {
    assert.deepEqual(numbers(run(sales, { sortBy: "4", sortDir: "desc" })), [10, 7, 11, 12, 4, 6, 2, 1, 9, 3, 5, 8]);
  });
});

describe("queryRows: invariants", () => {
  test("rows are returned unchanged and not copied or reordered in the source", () => {
    const before = JSON.stringify(quality.rows);
    run(quality, { sortBy: "2", sortDir: "desc", search: "a" });
    assert.equal(JSON.stringify(quality.rows), before);
  });

  test("describeRequest echoes the applied request", () => {
    const query = parseExplorerQuery({ search: "x", sortBy: "1", sortDir: "desc", hasMissing: "true" });
    assert.deepEqual(describeRequest(query), {
      search: "x", searchColumn: null, filters: [], sortBy: 1, sortDir: "desc", hasMissing: true,
    });
  });
});
