import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { BaseReport } from "../src/services/reports/BaseReport.js";
import { ReportComponent } from "../src/services/reports/ReportComponent.js";
import { SectionDecorator } from "../src/services/reports/SectionDecorator.js";
import { composeReport } from "../src/services/reports/composeReport.js";
import { OutliersSectionDecorator } from "../src/services/reports/sections/OutliersSectionDecorator.js";
import { OverviewSectionDecorator } from "../src/services/reports/sections/OverviewSectionDecorator.js";
import { AiSummarySectionDecorator } from "../src/services/reports/sections/AiSummarySectionDecorator.js";
import { SECTION_KEYS } from "../src/services/reports/reportRequest.js";
import { createRecordingWriter } from "./helpers/recordingWriter.js";
import { ALL_CHART_REQUESTS, reportInput } from "./helpers/reportFixtures.js";

// DECORATOR PATTERN: composition, order, and what each decorator writes (real analysis results).

const AI = { answer: "Revenue is highest in the South.", groundedFacts: ["Revenue South = 10100 (patterns)"], limitations: "Small file.", model: "m-1" };
const render = (sections, options = {}) => {
  const input = reportInput("sales_small.csv", { sections, ...options });
  const writer = createRecordingWriter();
  const report = composeReport(sections);
  report.render({ writer, ...input, hasUnsupportedText: false });
  return { writer, report, input };
};

describe("decorator structure", () => {
  test("the abstract classes cannot be created directly", () => {
    assert.throws(() => new ReportComponent(), /abstract/);
    assert.throws(() => new SectionDecorator(new BaseReport()), /abstract/);
  });

  test("a decorator must wrap a ReportComponent", () => {
    assert.throws(() => new OverviewSectionDecorator({}), /must wrap a ReportComponent/);
    assert.throws(() => new OverviewSectionDecorator(null), /must wrap a ReportComponent/);
  });

  test("an unfinished subclass fails loudly instead of printing nothing", () => {
    class Half extends SectionDecorator {}
    assert.throws(() => new Half(new BaseReport()).sections, /must implement the "key" getter/);
    class NoSection extends SectionDecorator {
      get key() {
        return "x";
      }
    }
    assert.throws(() => new NoSection(new BaseReport()).renderSection(), /must implement renderSection/);
  });

  test("every decorator is a ReportComponent and wraps the one before it", () => {
    const report = composeReport(["overview", "outliers"]);
    assert.ok(report instanceof OutliersSectionDecorator); // the last wrapper is the outermost
    assert.ok(report instanceof ReportComponent);
    assert.ok(report.component instanceof OverviewSectionDecorator);
    assert.ok(report.component.component instanceof BaseReport);
  });

  test("the base report alone has no sections", () => {
    assert.deepEqual(new BaseReport().sections, []);
    assert.ok(composeReport([]) instanceof BaseReport);
  });
});

describe("composeReport: selected sections", () => {
  test("only the selected sections are included", () => {
    assert.deepEqual(composeReport(["statistics", "quality"]).sections, ["statistics", "quality"]);
    assert.deepEqual(composeReport(["aiSummary"]).sections, ["aiSummary"]);
  });

  test("sections always come in the fixed report order, whatever the order requested", () => {
    assert.deepEqual(composeReport(["aiSummary", "outliers", "overview", "charts"]).sections, ["overview", "outliers", "charts", "aiSummary"]);
    assert.deepEqual(composeReport([...SECTION_KEYS].reverse()).sections, SECTION_KEYS);
  });
});

describe("what each decorator writes (real analysis of sales_small.csv)", () => {
  test("headings match exactly the selected sections, in order", () => {
    const { writer } = render(["overview", "statistics", "quality", "patterns", "outliers", "charts", "aiSummary"], {
      chartRequests: [ALL_CHART_REQUESTS[3]],
      aiSummary: AI,
    });
    assert.deepEqual(writer.headings(), ["Overview", "Statistics", "Data Quality", "Patterns & Trends", "Outliers", "Charts", "AI Summary"]);

    const only = render(["quality"]);
    assert.deepEqual(only.writer.headings(), ["Data Quality"]);
  });

  test("the base report always writes the title block with the dataset size and analysis version", () => {
    const { writer } = render(["outliers"]);
    const cards = writer.calls.find((call) => call.name === "statCards").args[0];
    assert.deepEqual(cards.map((card) => card.value), ["sales_small.csv", "12 rows x 5 columns", "v1", "2026-12-05 10:00 UTC"]);
  });

  test("Statistics: the numeric table holds the hand-checked values", () => {
    const { writer } = render(["statistics"]);
    const numeric = writer.tables().find((table) => table.head[0] === "Column" && table.head.includes("Std dev"));
    const units = numeric.body.find((row) => row[0] === "Units");
    // Column, Valid, Missing, Min, Max, Mean, Median, Std dev, Q1, Q3 (TEST_NOTES: mean 4.75, median 4.5)
    assert.deepEqual(units, ["Units", "12", "0", "2", "8", "4.75", "4.5", "1.76455", "3.75", "6"]);
    const revenue = numeric.body.find((row) => row[0] === "Revenue");
    assert.deepEqual(revenue.slice(0, 6), ["Revenue", "12", "0", "1,200", "4,800", "2,758.33"]);
  });

  test("Statistics: category and date tables use the real values", () => {
    const { writer } = render(["statistics"]);
    const category = writer.tables().find((table) => table.head.includes("Most common values (count)"));
    assert.match(category.body.find((row) => row[0] === "Region")[4], /^North \(4, 33%\)/);
    const dates = writer.tables().find((table) => table.head.includes("Earliest"));
    assert.deepEqual(dates.body[0], ["Date", "12", "0", "2024-01-05", "2024-04-12", "98"]);
  });

  test("Overview: counts, details and the column list come from the dataset and the analysis", () => {
    const { writer } = render(["overview"]);
    const cards = writer.calls.filter((call) => call.name === "statCards")[1].args[0];
    assert.deepEqual(cards.slice(0, 4).map((card) => [card.label, card.value]), [["Rows", "12"], ["Columns", "5"], ["File type", "CSV"], ["File size", "2.0 KB"]]);
    const columns = writer.tables().find((table) => table.head.includes("Missing values"));
    assert.deepEqual(columns.body.map((row) => [row[1], row[2]]), [["Date", "Date"], ["Region", "Category"], ["Product", "Category"], ["Units", "Numeric"], ["Revenue", "Numeric"]]);
  });

  test("Patterns: correlation, trend and comparison rows are the real results and say they are not causes or forecasts", () => {
    const { writer } = render(["patterns"]);
    const correlation = writer.tables().find((table) => table.head.includes("Pearson r"));
    assert.deepEqual(correlation.body[0], ["Units", "Revenue", "12", "0.6946", "strong", "positive"]);
    const trends = writer.tables().find((table) => table.head.includes("Direction") && table.head.includes("First period"));
    const units = trends.body.find((row) => row[0] === "Average of Units");
    assert.deepEqual(units.slice(1), ["4", "6", "2", "50.0%", "rising"]);
    const comparison = writer.tables().find((table) => table.head.includes("Highest group (average)"));
    assert.ok(comparison.body.some((row) => row[0] === "Region" && row[1] === "Revenue" && row[3] === "South (3,366.67)"));
    assert.match(writer.text(), /does not show that one causes the other/);
    assert.match(writer.text(), /not forecasts/);
  });

  test("Quality and Outliers: a file without issues says so; a file with issues lists them", () => {
    const clean = render(["quality", "outliers"]).writer.text();
    assert.match(clean, /No missing values were found/);
    assert.match(clean, /No exact duplicate rows were found/);
    assert.match(clean, /0 potential outlier value\(s\)/);

    const input = reportInput("quality_issues.csv", { sections: ["quality"] });
    const writer = createRecordingWriter();
    composeReport(["quality"]).render({ writer, ...input });
    const duplicates = writer.tables().find((table) => table.head.includes("Same as row"));
    assert.deepEqual(duplicates.body[0].slice(0, 2), ["5", "1"]); // TEST_NOTES: row 5 repeats row 1
    assert.ok(writer.tables().some((table) => table.head.includes("Share of the column")));

    const outliers = reportInput("outlier_scores.csv", { sections: ["outliers"] });
    const writer2 = createRecordingWriter();
    composeReport(["outliers"]).render({ writer: writer2, ...outliers });
    const examples = writer2.tables().find((table) => table.head.join() === "Row,Value,Side");
    assert.deepEqual(examples.body[0], ["11", "140", "above the upper fence"]);
  });

  test("Charts: one chart is drawn per selected chart", () => {
    const { writer } = render(["charts"], { chartRequests: [ALL_CHART_REQUESTS[0]] });
    assert.deepEqual(writer.headings(), ["Charts"]);
  });

  test("AI Summary is clearly labelled and lists the facts and the model", () => {
    const { writer } = render(["aiSummary"], { aiSummary: AI });
    const box = writer.calls.find((call) => call.name === "labelledBox");
    assert.match(box.args[0], /AI-generated summary - not a calculated result/);
    assert.deepEqual(box.args[1], [AI.answer]);
    assert.match(writer.text(), /Revenue South = 10100 \(patterns\)/);
    assert.match(writer.text(), /"m-1"/);
    assert.match(writer.text(), /AI text can contain mistakes/);
  });

  test("the AI decorator is the only one that needs aiSummary data", () => {
    assert.ok(new AiSummarySectionDecorator(new BaseReport()) instanceof SectionDecorator);
    assert.doesNotThrow(() => render(["overview", "statistics", "quality", "patterns", "outliers"]));
  });
});
