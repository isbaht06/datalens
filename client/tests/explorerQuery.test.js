import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_QUERY,
  MAX_FILTERS,
  buildRowsParams,
  canAddFilter,
  describeCell,
  describeFilter,
  draftToFilter,
  emptyDraft,
  hasActiveQuery,
  isNarrowed,
  nextSort,
  opsForType,
  removeFilter,
  truncate,
  upsertFilter,
  validateDraft,
} from "../src/features/explorer/explorerQuery.js";

const draft = (type, patch) => ({ ...emptyDraft({ index: 2, type }), ...patch });

describe("buildRowsParams", () => {
  test("the default query sends only paging", () => {
    assert.deepEqual(buildRowsParams(DEFAULT_QUERY), { page: 1, limit: 25 });
    assert.equal(hasActiveQuery(DEFAULT_QUERY), false);
  });

  test("sends search, sort, filters and hasMissing only when set", () => {
    const query = {
      ...DEFAULT_QUERY,
      search: "  north ",
      searchColumn: 1,
      sortBy: 3,
      sortDir: "desc",
      filters: [{ column: 2, op: "between", min: 30 }],
      hasMissing: true,
      page: 4,
      limit: 50,
    };
    assert.deepEqual(buildRowsParams(query), {
      page: 4,
      limit: 50,
      search: "north",
      searchColumn: 1,
      sortBy: 3,
      sortDir: "desc",
      filters: '[{"column":2,"op":"between","min":30}]',
      hasMissing: "true",
    });
  });

  test("searchColumn is not sent without a search; a blank search is no search", () => {
    const params = buildRowsParams({ ...DEFAULT_QUERY, search: "   ", searchColumn: 2 });
    assert.deepEqual(params, { page: 1, limit: 25 });
  });

  test("sorting alone is active but does not narrow", () => {
    const sorted = { ...DEFAULT_QUERY, sortBy: 0 };
    assert.equal(hasActiveQuery(sorted), true);
    assert.equal(isNarrowed(sorted), false);
    assert.equal(isNarrowed({ ...DEFAULT_QUERY, hasMissing: true }), true);
  });
});

describe("nextSort", () => {
  test("cycles ascending, descending, original order; a new column starts ascending", () => {
    let query = { ...DEFAULT_QUERY };
    query = { ...query, ...nextSort(query, 1) };
    assert.deepEqual([query.sortBy, query.sortDir], [1, "asc"]);
    query = { ...query, ...nextSort(query, 1) };
    assert.deepEqual([query.sortBy, query.sortDir], [1, "desc"]);
    query = { ...query, ...nextSort(query, 1) };
    assert.deepEqual([query.sortBy, query.sortDir], [null, "asc"]);
    query = { ...query, ...nextSort({ ...query, sortBy: 1, sortDir: "desc" }, 2) };
    assert.deepEqual([query.sortBy, query.sortDir], [2, "asc"]);
  });
});

describe("filter operators and drafts", () => {
  test("operators follow the column type, like the server", () => {
    const ids = (type) => opsForType(type).map((op) => op.id);
    assert.deepEqual(ids("numeric"), ["between", "missing", "present"]);
    assert.deepEqual(ids("date"), ["between", "missing", "present"]);
    assert.deepEqual(ids("boolean"), ["equals", "missing", "present"]);
    assert.deepEqual(ids("categorical"), ["equals", "contains", "missing", "present"]);
    assert.deepEqual(ids("identifier"), ["equals", "contains", "missing", "present"]);
    assert.deepEqual(ids(null), ["missing", "present"]);
  });

  test("numeric drafts: one bound is enough; text, reversed and empty are rejected", () => {
    assert.equal(validateDraft(draft("numeric", { min: "30" }), "numeric"), null);
    assert.equal(validateDraft(draft("numeric", { min: "1", max: "1" }), "numeric"), null);
    assert.match(validateDraft(draft("numeric", {}), "numeric"), /minimum, a maximum/);
    assert.match(validateDraft(draft("numeric", { min: "abc" }), "numeric"), /plain numbers/);
    assert.match(validateDraft(draft("numeric", { min: "1,000" }), "numeric"), /plain numbers/);
    assert.match(validateDraft(draft("numeric", { min: "9", max: "3" }), "numeric"), /cannot be larger/);
    assert.deepEqual(draftToFilter(draft("numeric", { min: "30", max: "" }), "numeric"), { column: 2, op: "between", min: 30 });
  });

  test("date drafts need ISO dates in order", () => {
    const base = { op: "between" };
    assert.equal(validateDraft(draft("date", { ...base, from: "2024-01-01" }), "date"), null);
    assert.match(validateDraft(draft("date", base), "date"), /start date/);
    assert.match(validateDraft(draft("date", { ...base, from: "01/02/2024" }), "date"), /2024-03-15/);
    assert.match(validateDraft(draft("date", { ...base, from: "2024-03-02", to: "2024-03-01" }), "date"), /cannot be after/);
    assert.deepEqual(
      draftToFilter(draft("date", { ...base, from: "2024-02-01", to: "2024-02-29" }), "date"),
      { column: 2, op: "between", from: "2024-02-01", to: "2024-02-29" },
    );
  });

  test("text and boolean drafts", () => {
    assert.equal(validateDraft(draft("categorical", { op: "contains", value: "kara" }), "categorical"), null);
    assert.match(validateDraft(draft("categorical", { op: "equals", value: "  " }), "categorical"), /Enter a value/);
    assert.match(validateDraft(draft("categorical", { op: "contains", value: "x".repeat(201) }), "categorical"), /at most 200/);
    assert.deepEqual(draftToFilter(draft("categorical", { op: "equals", value: " Lahore " }), "categorical"), { column: 2, op: "equals", value: "Lahore" });
    assert.deepEqual(draftToFilter(draft("boolean", {}), "boolean"), { column: 2, op: "equals", value: true });
    assert.deepEqual(draftToFilter(draft("boolean", { value: "false" }), "boolean"), { column: 2, op: "equals", value: false });
    assert.match(validateDraft(draft("boolean", { value: "" }), "boolean"), /true or false/);
  });

  test("an operator that does not suit the type is rejected; missing/present need no value", () => {
    assert.match(validateDraft(draft("numeric", { op: "contains", value: "1" }), "numeric"), /does not suit/);
    assert.equal(validateDraft(draft("numeric", { op: "missing" }), "numeric"), null);
    assert.deepEqual(draftToFilter(draft("numeric", { op: "present" }), "numeric"), { column: 2, op: "present" });
  });
});

describe("filter list rules", () => {
  test("one filter per column: adding replaces; removing drops", () => {
    const first = { column: 1, op: "equals", value: "A" };
    const other = { column: 2, op: "missing" };
    let list = upsertFilter([], first);
    list = upsertFilter(list, other);
    list = upsertFilter(list, { column: 1, op: "equals", value: "B" });
    assert.deepEqual(list.map((f) => f.column).sort(), [1, 2]);
    assert.equal(list.find((f) => f.column === 1).value, "B");
    assert.deepEqual(removeFilter(list, 1), [other]);
  });

  test("at most ten filters; an existing column can still be edited at the limit", () => {
    const full = Array.from({ length: MAX_FILTERS }, (_, column) => ({ column, op: "missing" }));
    assert.equal(canAddFilter(full, 99), false);
    assert.equal(canAddFilter(full, 3), true);
    assert.equal(canAddFilter(full.slice(1), 99), true);
  });

  test("describeFilter reads like a sentence", () => {
    assert.equal(describeFilter({ column: 2, op: "between", min: 30, max: 50 }, "Age"), "Age: 30 to 50");
    assert.equal(describeFilter({ column: 2, op: "between", min: 40 }, "Age"), "Age ≥ 40");
    assert.equal(describeFilter({ column: 2, op: "between", max: 28 }, "Age"), "Age ≤ 28");
    assert.equal(describeFilter({ column: 0, op: "between", from: "2024-02-01" }, "Date"), "Date: from 2024-02-01");
    assert.equal(describeFilter({ column: 0, op: "between", to: "2024-02-29" }, "Date"), "Date: up to 2024-02-29");
    assert.equal(describeFilter({ column: 1, op: "equals", value: "Lahore" }, "City"), "City = Lahore");
    assert.equal(describeFilter({ column: 1, op: "contains", value: "kar" }, "City"), 'City contains "kar"');
    assert.equal(describeFilter({ column: 1, op: "missing" }, "City"), "City is missing");
    assert.equal(describeFilter({ column: 7, op: "present" }), "Column 7 has a value");
  });
});

describe("cell display", () => {
  test("blank cells show a dash; placeholders show the stored text; values are untouched", () => {
    assert.deepEqual(describeCell("", true), { kind: "blank", text: "—", full: "" });
    assert.equal(describeCell("   ", true).kind, "blank");
    assert.equal(describeCell(null, true).kind, "blank");
    assert.deepEqual(describeCell("NA", true), { kind: "placeholder", text: "NA", full: "NA" });
    assert.deepEqual(describeCell(0, false), { kind: "value", text: "0", full: "0" });
    assert.deepEqual(describeCell(false, false), { kind: "value", text: "false", full: "false" });
  });

  test("truncate shortens only long text", () => {
    assert.equal(truncate("short"), "short");
    assert.equal(truncate("x".repeat(80), 10), `${"x".repeat(9)}…`);
  });
});
