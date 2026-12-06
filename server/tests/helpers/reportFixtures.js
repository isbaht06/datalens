import { loadFixture } from "./loadFixture.js";
import { createDefaultEngine } from "../../src/services/analysis/index.js";
import { createDefaultChartBuilder } from "../../src/services/charts/index.js";

// Real analysis results and charts of a real sample file, made with the real engine and the real
// chart builder (no hand-typed numbers), for the report tests.
export function reportInput(fileName = "sales_small.csv", { sections, chartRequests = [], aiSummary = null } = {}) {
  const { columns, rows } = loadFixture(fileName);
  const results = createDefaultEngine().run({ columns, rows });
  const builder = createDefaultChartBuilder();
  const charts = chartRequests.map((request) =>
    builder.build({ y: null, aggregation: null, bins: null, granularity: null, limit: null, ...request }, { columns, rows }),
  );
  return {
    title: "Test report",
    sections: sections ?? ["overview", "statistics", "quality", "patterns", "outliers"],
    record: {
      originalName: fileName,
      fileType: "csv",
      sheetName: null,
      rowCount: rows.length,
      columnCount: columns.length,
      sizeBytes: 2048,
      createdAt: new Date("2026-12-01T10:00:00Z"),
      columns,
    },
    analysis: { version: 1, computedAt: new Date("2026-12-02T10:00:00Z"), results },
    generatedAt: new Date("2026-12-05T10:00:00Z"),
    charts,
    aiSummary,
  };
}

// One chart of every type for sales_small.csv (columns: Date, Region, Product, Units, Revenue).
export const ALL_CHART_REQUESTS = [
  { type: "bar", x: 1, y: 4, aggregation: "sum" },
  { type: "pie", x: 2 },
  { type: "line", x: 0, y: 4, aggregation: "sum" },
  { type: "histogram", x: 3 },
  { type: "scatter", x: 3, y: 4 },
];
