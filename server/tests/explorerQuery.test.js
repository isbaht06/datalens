import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_REQUEST,
  isActiveRequest,
  parseExplorerQuery,
} from "../src/services/explorer/explorerQuery.js";
import { INVALID_EXPLORER_QUERY } from "../src/utils/explorerErrors.js";

// Shape checks of the Data Explorer query string (Day 8). No data is involved here.

const bad = (query, pattern) =>
  assert.throws(
    () => parseExplorerQuery(query),
    (error) =>
      error.statusCode === 400 &&
      error.code === INVALID_EXPLORER_QUERY &&
      (pattern ? pattern.test(error.message) : true),
  );
const filters = (list) => ({ filters: JSON.stringify(list) });

describe("parseExplorerQuery: defaults", () => {
  test("no parameters (or only page and limit) is the empty request", () => {
    assert.deepEqual(parseExplorerQuery({}), EMPTY_REQUEST);
    assert.deepEqual(parseExplorerQuery({ page: "2", limit: "10" }), EMPTY_REQUEST);
    assert.deepEqual(parseExplorerQuery(undefined), EMPTY_REQUEST);
    assert.equal(isActiveRequest(parseExplorerQuery({})), false);
  });

  test("empty strings count as not sent", () => {
    const result = parseExplorerQuery({ search: "", sortBy: "", filters: "", hasMissing: "" });
    assert.deepEqual(result, EMPTY_REQUEST);
  });

  test("any search, filter, sort or hasMissing makes the request active", () => {
    assert.equal(isActiveRequest(parseExplorerQuery({ search: "a" })), true);
    assert.equal(isActiveRequest(parseExplorerQuery({ sortBy: "0" })), true);
    assert.equal(isActiveRequest(parseExplorerQuery({ hasMissing: "true" })), true);
    assert.equal(isActiveRequest(parseExplorerQuery(filters([{ column: 0, op: "missing" }]))), true);
    assert.equal(isActiveRequest(parseExplorerQuery({ hasMissing: "false" })), false);
  });
});

describe("parseExplorerQuery: search", () => {
  test("is trimmed; a search of spaces is no search", () => {
    assert.equal(parseExplorerQuery({ search: "  north " }).search, "north");
    assert.equal(parseExplorerQuery({ search: "   " }).search, null);
  });

  test("100 characters are allowed, 101 are rejected", () => {
    assert.equal(parseExplorerQuery({ search: "a".repeat(100) }).search.length, 100);
    bad({ search: "a".repeat(101) }, /at most 100/);
  });

  test("a repeated search parameter is rejected", () => {
    bad({ search: ["a", "b"] }, /once/);
  });

  test("searchColumn needs a search and a plain column number", () => {
    assert.equal(parseExplorerQuery({ search: "x", searchColumn: "3" }).searchColumn, 3);
    assert.equal(parseExplorerQuery({ searchColumn: "3" }).searchColumn, null);
    bad({ search: "x", searchColumn: "-1" });
    bad({ search: "x", searchColumn: "1.5" });
    bad({ search: "x", searchColumn: "abc" });
  });
});

describe("parseExplorerQuery: sort and hasMissing", () => {
  test("sortBy defaults to ascending; desc is accepted", () => {
    assert.deepEqual(
      [parseExplorerQuery({ sortBy: "2" }).sortBy, parseExplorerQuery({ sortBy: "2" }).sortDir],
      [2, "asc"],
    );
    assert.equal(parseExplorerQuery({ sortBy: "2", sortDir: "desc" }).sortDir, "desc");
  });

  test("sortDir without sortBy is ignored; a wrong sortDir or column is rejected", () => {
    assert.equal(parseExplorerQuery({ sortDir: "desc" }).sortDir, "asc");
    bad({ sortBy: "1", sortDir: "up" }, /asc or desc/);
    bad({ sortBy: "x" });
    bad({ sortBy: "-2" });
  });

  test("hasMissing accepts only true or false", () => {
    assert.equal(parseExplorerQuery({ hasMissing: "true" }).hasMissing, true);
    assert.equal(parseExplorerQuery({ hasMissing: "false" }).hasMissing, false);
    bad({ hasMissing: "yes" }, /true or false/);
  });
});

describe("parseExplorerQuery: filters", () => {
  test("numeric between accepts numbers and plain number text, one bound is enough", () => {
    const [filter] = parseExplorerQuery(filters([{ column: 2, op: "between", min: "30", max: 50 }])).filters;
    assert.deepEqual(filter, { column: 2, op: "between", min: 30, max: 50 });
    const [open] = parseExplorerQuery(filters([{ column: 2, op: "between", min: 40 }])).filters;
    assert.deepEqual(open, { column: 2, op: "between", min: 40, max: null });
  });

  test("numeric between rejects non-numbers, min > max and no bounds", () => {
    bad(filters([{ column: 2, op: "between", min: "abc" }]), /must be a number/);
    bad(filters([{ column: 2, op: "between", min: "1,000" }]), /must be a number/);
    bad(filters([{ column: 2, op: "between", min: 9, max: 3 }]), /minimum/);
    bad(filters([{ column: 2, op: "between" }]), /at least one bound/);
    bad(filters([{ column: 2, op: "between", min: "", max: "" }]), /at least one bound/);
  });

  test("date between: a date-only end bound covers the whole day", () => {
    const [filter] = parseExplorerQuery(
      filters([{ column: 0, op: "between", from: "2024-02-01", to: "2024-02-29" }]),
    ).filters;
    assert.equal(filter.from, Date.UTC(2024, 1, 1));
    assert.equal(filter.to, Date.UTC(2024, 1, 29) + 86400000 - 1);
  });

  test("date between rejects invalid dates, reversed ranges and mixed bounds", () => {
    bad(filters([{ column: 0, op: "between", from: "2024-13-01" }]), /valid date/);
    bad(filters([{ column: 0, op: "between", from: "15/03/2024" }]), /valid date/);
    bad(filters([{ column: 0, op: "between", from: "2024-03-02", to: "2024-03-01" }]), /start date/);
    bad(filters([{ column: 0, op: "between", min: 1, from: "2024-01-01" }]), /not both/);
  });

  test("equals keeps text trimmed and booleans as booleans; contains needs text", () => {
    const parsed = parseExplorerQuery(
      filters([
        { column: 1, op: "equals", value: " North " },
        { column: 2, op: "equals", value: true },
        { column: 3, op: "contains", value: "ab" },
      ]),
    ).filters;
    assert.deepEqual(parsed, [
      { column: 1, op: "equals", value: "North" },
      { column: 2, op: "equals", value: true },
      { column: 3, op: "contains", value: "ab" },
    ]);
    bad(filters([{ column: 1, op: "equals", value: "   " }]), /empty/);
    bad(filters([{ column: 1, op: "contains" }]), /text/);
    bad(filters([{ column: 1, op: "contains", value: "x".repeat(201) }]), /200/);
  });

  test("missing and present take no extra fields", () => {
    assert.deepEqual(parseExplorerQuery(filters([{ column: 4, op: "missing" }])).filters, [
      { column: 4, op: "missing" },
    ]);
    bad(filters([{ column: 4, op: "present", value: "x" }]), /does not use/);
  });

  test("rejects unknown operators, bad columns, duplicates, too many and malformed JSON", () => {
    bad(filters([{ column: 0, op: "regex", value: "a" }]), /Unknown filter operator/);
    bad(filters([{ column: -1, op: "missing" }]), /column number/);
    bad(filters([{ column: 1.5, op: "missing" }]), /column number/);
    bad(filters([{ op: "missing" }]), /column number/);
    bad(filters([{ column: 0, op: "missing" }, { column: 0, op: "present" }]), /one filter per column/);
    bad(
      filters(Array.from({ length: 11 }, (_, column) => ({ column, op: "missing" }))),
      /at most 10/,
    );
    bad({ filters: "{not json" }, /valid JSON/);
    bad({ filters: '{"column":0}' }, /must be a list/);
    bad({ filters: '["x"]' }, /must be an object/);
    bad({ filters: `[${"1,".repeat(1500)}1]` }, /too long/);
  });

  test("ten filters on ten columns are accepted", () => {
    const list = Array.from({ length: 10 }, (_, column) => ({ column, op: "present" }));
    assert.equal(parseExplorerQuery(filters(list)).filters.length, 10);
  });
});
