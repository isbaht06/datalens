import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildColumns,
  isHeaderRowUsable,
} from "../src/services/parsing/columns.js";

describe("buildColumns", () => {
  test("keeps normal headers unchanged", () => {
    const columns = buildColumns(["Name", "Age"]);
    assert.deepEqual(columns, [
      {
        index: 0,
        name: "Name",
        originalName: "Name",
        renamed: false,
        reason: null,
      },
      {
        index: 1,
        name: "Age",
        originalName: "Age",
        renamed: false,
        reason: null,
      },
    ]);
  });

  test("gives blank headers a working name and keeps the original text", () => {
    const columns = buildColumns(["A", "", null, "  "]);
    assert.deepEqual(
      columns.map((c) => c.name),
      ["A", "Column 2", "Column 3", "Column 4"],
    );
    assert.deepEqual(
      columns.map((c) => c.originalName),
      ["A", "", "", "  "],
    );
    assert.deepEqual(
      columns.map((c) => c.reason),
      [null, "blank", "blank", "blank"],
    );
    assert.deepEqual(
      columns.map((c) => c.renamed),
      [false, true, true, true],
    );
  });

  test("renames duplicate headers with a numeric suffix and keeps the original text", () => {
    const columns = buildColumns(["Sales", "Sales", "Sales"]);
    assert.deepEqual(
      columns.map((c) => c.name),
      ["Sales", "Sales_2", "Sales_3"],
    );
    assert.deepEqual(
      columns.map((c) => c.originalName),
      ["Sales", "Sales", "Sales"],
    );
    assert.deepEqual(
      columns.map((c) => c.reason),
      [null, "duplicate", "duplicate"],
    );
  });

  test("trims surrounding spaces in the name but keeps the original text unchanged", () => {
    const [column] = buildColumns(["  Region  "]);
    assert.equal(column.name, "Region");
    assert.equal(column.originalName, "  Region  ");
    assert.equal(column.renamed, false);
  });

  test("keeps names unique even when a generated name collides with a real header", () => {
    const columns = buildColumns(["Column 2", "", "Column 2"]);
    assert.deepEqual(
      columns.map((c) => c.name),
      ["Column 2", "Column 2_2", "Column 2_3"],
    );
    assert.deepEqual(
      columns.map((c) => c.reason),
      [null, "blank", "duplicate"],
    );
  });

  test("converts non-text header cells (such as numbers from Excel) to text", () => {
    const columns = buildColumns([2023, "Sales", true]);
    assert.deepEqual(
      columns.map((c) => c.name),
      ["2023", "Sales", "true"],
    );
    assert.deepEqual(
      columns.map((c) => c.originalName),
      ["2023", "Sales", "true"],
    );
  });
});

describe("isHeaderRowUsable", () => {
  test("accepts a row of text headers", () => {
    assert.equal(isHeaderRowUsable(["Name", "Age"]), true);
  });

  test("rejects a row of blanks", () => {
    assert.equal(isHeaderRowUsable(["", "  ", null]), false);
  });

  test("rejects an empty row", () => {
    assert.equal(isHeaderRowUsable([]), false);
  });

  test("accepts year-like numeric headers (as text or numbers)", () => {
    assert.equal(isHeaderRowUsable(["2023", "2024", "2025"]), true);
    assert.equal(isHeaderRowUsable([2023, 2024, 2025]), true);
  });

  test("accepts month-number headers 1 to 12", () => {
    const months = Array.from({ length: 12 }, (_, i) => i + 1);
    assert.equal(isHeaderRowUsable(months), true);
    assert.equal(isHeaderRowUsable(months.map(String)), true);
  });

  test("accepts numeric labels mixed with blanks or text", () => {
    assert.equal(isHeaderRowUsable([2023, "", 2025]), true);
    assert.equal(isHeaderRowUsable([1990, "Sales"]), true);
    assert.equal(isHeaderRowUsable(["", "Sales", ""]), true);
  });

  test("rejects numeric rows with decimals, negatives, signs or scientific notation (they look like data)", () => {
    assert.equal(isHeaderRowUsable(["1", "2.5", "3"]), false);
    assert.equal(isHeaderRowUsable(["-1", "2"]), false);
    assert.equal(isHeaderRowUsable(["+5", "6"]), false);
    assert.equal(isHeaderRowUsable(["1e3", "2"]), false);
    assert.equal(isHeaderRowUsable([1.5, 2]), false);
    assert.equal(isHeaderRowUsable([-1, 2]), false);
  });

  test("rejects numeric rows with long numbers such as IDs", () => {
    assert.equal(isHeaderRowUsable(["10001", "10002"]), false);
    assert.equal(isHeaderRowUsable([12345, 67890]), false);
    assert.equal(isHeaderRowUsable([10000]), false);
  });

  test("rejects numeric rows with repeated values", () => {
    assert.equal(isHeaderRowUsable(["5", "5", "7"]), false);
    assert.equal(isHeaderRowUsable([7, 7]), false);
  });
});
