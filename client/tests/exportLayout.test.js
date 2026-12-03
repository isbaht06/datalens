import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { exportSize, layoutLegend, wrapText } from "../src/features/charts/exportLayout.js";

const measure = (text) => text.length * 10; // 10 px per character, so layouts are predictable

describe("PNG export layout", () => {
  test("wrapText keeps words whole and respects the width", () => {
    assert.deepEqual(wrapText("aaa bbb ccc ddd", measure, 80), ["aaa bbb", "ccc ddd"]);
    assert.deepEqual(wrapText("short", measure, 200), ["short"]);
    assert.deepEqual(wrapText("", measure, 200), []);
    assert.deepEqual(wrapText("averyveryverylongword end", measure, 50), ["averyveryverylongword", "end"]);
  });

  test("layoutLegend places entries in rows and wraps when a row is full", () => {
    const items = [{ label: "aaaa", color: "#1" }, { label: "bbbb", color: "#2" }, { label: "cccc", color: "#3" }];
    // each entry is 12 + 8 + 40 = 60 wide, 20 spacing between entries
    const wide = layoutLegend(items, measure, 1000);
    assert.equal(wide.rows.length, 1);
    assert.deepEqual(wide.rows[0].map((i) => i.x), [0, 80, 160]);
    const narrow = layoutLegend(items, measure, 150);
    assert.deepEqual(narrow.rows.map((row) => row.map((i) => i.label)), [["aaaa", "bbbb"], ["cccc"]]);
    assert.deepEqual(layoutLegend([], measure, 100).rows, []);
  });

  test("an entry wider than the row still gets its own row", () => {
    const rows = layoutLegend([{ label: "x".repeat(50), color: "#1" }, { label: "y", color: "#2" }], measure, 100).rows;
    assert.equal(rows.length, 2);
  });

  test("exportSize adds header, legend and padding around the chart", () => {
    const size = exportSize({ chartWidth: 600, chartHeight: 380, titleLines: 1, subtitleLines: 1, legendRows: 2 });
    assert.equal(size.width, 648);
    assert.equal(size.headerHeight, 26 + 20 + 12);
    assert.equal(size.legendHeight, 2 * 20 + 16);
    assert.ok(size.height > 380 + size.headerHeight + size.legendHeight);
    assert.equal(exportSize({ chartWidth: 600, chartHeight: 380, titleLines: 1, subtitleLines: 0, legendRows: 0 }).legendHeight, 0);
  });
});
