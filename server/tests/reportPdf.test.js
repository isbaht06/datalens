import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { niceScale } from "../src/services/reports/chartPainter.js";
import { generatePdf } from "../src/services/reports/generatePdf.js";
import { containsUnsupportedText, formatDateTime, formatNumber, formatPercent, pdfText } from "../src/services/reports/reportFormat.js";
import { countPdfPages, extractPdfText } from "./helpers/pdfText.js";
import { ALL_CHART_REQUESTS, reportInput } from "./helpers/reportFixtures.js";

// The real PDF: jsPDF output of a real analysis. The text is read back out of the file.

const ALL = ["overview", "statistics", "quality", "patterns", "outliers", "charts", "aiSummary"];
const AI = { answer: "Revenue is highest in the South region.", groundedFacts: ["Revenue South = 10100 (patterns)"], limitations: null, model: "m-1" };

describe("generatePdf", () => {
  test("makes a real PDF with the dataset's actual numbers, every section and every chart type", () => {
    const input = reportInput("sales_small.csv", { sections: ALL, chartRequests: ALL_CHART_REQUESTS, aiSummary: AI });
    const { buffer, pageCount, sections } = generatePdf(input);

    assert.equal(buffer.subarray(0, 5).toString(), "%PDF-");
    assert.match(buffer.subarray(-8).toString(), /%%EOF/);
    assert.deepEqual(sections, ALL);
    assert.equal(countPdfPages(buffer), pageCount);
    assert.ok(pageCount >= 3, `expected a multi-page report, got ${pageCount}`);

    const text = extractPdfText(buffer);
    for (const wanted of [
      "Test report", "sales_small.csv", "12 rows x 5 columns", "Overview", "Statistics", "Data Quality", "Patterns & Trends", "Outliers", "Charts", "AI Summary",
      "4.75", "1.76455", "2,758.33", "North (4, 33%)", "2024-04-12", "0.6946", "Sum of Revenue by Region", "10,100", "Number of records by Product", "Laptop  -  5 (41.7%)",
      "Sum of Revenue by month", "Distribution of Units", "Revenue vs Units", "Pearson r = 0.694624", "AI-GENERATED SUMMARY - NOT A CALCULATED RESULT", AI.answer, "Page 1 of",
    ]) {
      assert.ok(text.includes(wanted), `the PDF text should contain "${wanted}"`);
    }
  });

  test("only the selected sections appear", () => {
    const { buffer } = generatePdf(reportInput("sales_small.csv", { sections: ["outliers"] }));
    const text = extractPdfText(buffer);
    assert.ok(text.includes("Outliers") && text.includes("Lower fence"));
    for (const unwanted of ["Data Quality", "Patterns & Trends", "Numeric columns", "AI Summary", "Charts"]) assert.ok(!text.includes(unwanted), `unexpected "${unwanted}"`);
  });

  test("a different dataset gives different numbers (nothing is hard-coded)", () => {
    const text = extractPdfText(generatePdf(reportInput("outlier_scores.csv", { sections: ["outliers"] })).buffer);
    assert.ok(text.includes("above the upper fence"));
    assert.ok(text.includes("140"));
    assert.ok(!text.includes("sales_small"));
  });

  test("a long report continues on new pages with page numbers and no content lost", () => {
    const input = reportInput("sales_small.csv", { sections: ["overview"] });
    // 150 columns: the column table must flow over several pages
    input.record.columns = Array.from({ length: 150 }, (_, index) => ({ index, name: `Column number ${index + 1}`, type: "numeric" }));
    input.record.columnCount = 150;
    const { buffer, pageCount } = generatePdf(input);
    assert.ok(pageCount >= 4);
    const text = extractPdfText(buffer);
    assert.ok(text.includes("Column number 1") && text.includes("Column number 150"));
    assert.ok(text.includes(`Page ${pageCount} of ${pageCount}`));
  });

  test("text the PDF fonts cannot draw becomes '?' and the report says so", () => {
    const input = reportInput("sales_small.csv", { sections: ["overview"] });
    input.title = "Report \u0627\u062e\u062a\u0628\u0627\u0631";
    const text = extractPdfText(generatePdf(input).buffer);
    assert.ok(text.includes("Report ??????"));
    assert.ok(text.includes("cannot be drawn in this PDF"));
    assert.ok(!extractPdfText(generatePdf(reportInput("sales_small.csv", { sections: ["overview"] })).buffer).includes("cannot be drawn"));
  });

  test("all charts are drawn from real aggregates: a chart of other columns changes the PDF text", () => {
    const text = extractPdfText(
      generatePdf(reportInput("sales_small.csv", { sections: ["charts"], chartRequests: [{ type: "bar", x: 2, y: 3, aggregation: "mean" }] })).buffer,
    );
    assert.ok(text.includes("Average of Units by Product"), text);
    assert.ok(text.includes("Phone"));
  });
});

describe("niceScale", () => {
  test("covers the data with round ticks", () => {
    const scale = niceScale(1200, 4800);
    assert.ok(scale.min <= 1200 && scale.max >= 4800);
    assert.deepEqual(scale.ticks, [1000, 2000, 3000, 4000, 5000]);
    assert.deepEqual(niceScale(0, 3).ticks, [0, 1, 2, 3]);
  });
  test("a constant value still gets a range", () => {
    const scale = niceScale(5, 5);
    assert.ok(scale.min < 5 && scale.max > 5);
  });
  test("negative values and tiny ranges", () => {
    const scale = niceScale(-350, 5650);
    assert.ok(scale.min <= -350 && scale.max >= 5650 && scale.ticks.length <= 14);
    assert.ok(niceScale(0.001, 0.004).ticks.every((tick) => Number.isFinite(tick)));
  });
});

describe("report formatting", () => {
  test("numbers use the same English style everywhere", () => {
    assert.equal(formatNumber(1234567.891), "1,234,567.89");
    assert.equal(formatNumber(1.764549903980152), "1.76455");
    assert.equal(formatNumber(0), "0");
    assert.equal(formatNumber(null), "-");
    assert.equal(formatNumber(NaN), "-");
    assert.equal(formatNumber(2.5e-9), "2.500e-9");
    assert.equal(formatPercent(33.3333), "33.3%");
  });
  test("dates are UTC", () => {
    assert.equal(formatDateTime("2026-12-05T13:40:59Z"), "2026-12-05 13:40 UTC");
    assert.equal(formatDateTime("nope"), "-");
  });
  test("pdfText removes control characters, replaces unsupported characters and shortens", () => {
    assert.equal(pdfText("a\u0000b\tc"), "a b c");
    assert.equal(pdfText("caf\u00e9 \u2013 \u201Cq\u201D"), 'caf\u00e9 - "q"');
    assert.equal(pdfText("\u4e2d"), "?");
    assert.equal(pdfText("abcdefghij", 6), "abc...");
    assert.equal(pdfText(null), "");
    assert.ok(containsUnsupportedText("\u0627") && !containsUnsupportedText("caf\u00e9"));
  });
});
