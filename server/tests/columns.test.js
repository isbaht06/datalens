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

  test("rejects a row made only of numbers (the file has no header row)", () => {
    assert.equal(isHeaderRowUsable(["1", "2.5", " -3 ", 4, "1e3"]), false);
  });

  test("accepts a mix of text with numbers or blanks", () => {
    assert.equal(isHeaderRowUsable([1990, "Sales"]), true);
    assert.equal(isHeaderRowUsable(["", "Sales", ""]), true);
  });
});
